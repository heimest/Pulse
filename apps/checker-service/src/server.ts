import { connectMessaging, publishJson } from "@pulse/messaging";
import {
  createMemoryOutboxStore,
  createOutboxRelay,
  createPostgresOutboxStore,
} from "@pulse/outbox";
import { buildApp, type CheckerDependencies } from "./app.js";
import { createEventWorker } from "./event-worker.js";
import { startCheckGrpcServer } from "./grpc/server.js";
import { createHttpChecker } from "./http-checker.js";
import { createMonitorClient } from "./monitor-client.js";
import { createCheckRunner } from "./runner.js";

const port = Number(process.env.PORT ?? 3001);
const grpcPort = Number(process.env.GRPC_PORT ?? 50051);
const pollIntervalMs = Number(process.env.CHECK_INTERVAL_MS ?? 30_000);
const monitorServiceUrl =
  process.env.MONITOR_SERVICE_URL ?? "http://127.0.0.1:3000";
const rabbitmqUrl = process.env.RABBITMQ_URL;
const databaseUrl = process.env.DATABASE_URL;
const kafkaBrokers = process.env.KAFKA_BROKERS;
const redisUrl = process.env.REDIS_URL;

const httpChecker = createHttpChecker();
const readiness = { grpc: false };
const deps: CheckerDependencies = {
  ready: () => readiness.grpc,
};
const app = buildApp(deps);

const outbox = databaseUrl
  ? await createPostgresOutboxStore(databaseUrl, "checker-service")
  : createMemoryOutboxStore();
const pool =
  databaseUrl && "pool" in outbox
    ? (outbox as { pool: import("pg").Pool }).pool
    : undefined;

const eventWorker = rabbitmqUrl
  ? createEventWorker(
      rabbitmqUrl,
      httpChecker,
      app.log,
      pollIntervalMs,
      outbox,
      pool,
      redisUrl,
    )
  : undefined;

if (!eventWorker) {
  deps.runner = createCheckRunner(
    createMonitorClient(monitorServiceUrl),
    httpChecker,
    app.log,
  );
  deps.runner.start(pollIntervalMs);
}

const grpcServer = startCheckGrpcServer(
  httpChecker,
  `0.0.0.0:${grpcPort}`,
  app.log,
  {
    onReady() {
      readiness.grpc = true;
    },
  },
);

let messagingClose: (() => Promise<void>) | undefined;
let relayStop: (() => void) | undefined;

app.get("/metrics/eda", async () => {
  const stats = await outbox.stats();
  return {
    service: "checker-service",
    outbox: stats,
    mode: eventWorker ? "rabbitmq" : "poll",
    kafkaDualPublish: Boolean(kafkaBrokers),
    redis: Boolean(redisUrl),
  };
});

app.addHook("onClose", async () => {
  deps.runner?.stop();
  await eventWorker?.stop();
  relayStop?.();
  await messagingClose?.();
  if ("close" in outbox) {
    await (outbox as { close(): Promise<void> }).close();
  }
  grpcServer.tryShutdown(() => undefined);
});

try {
  if (eventWorker && rabbitmqUrl) {
    const messaging = await connectMessaging(rabbitmqUrl, { prefetch: 10 });
    messagingClose = () => messaging.close();

    const kafkaPublisher = kafkaBrokers
      ? await (
          await import("@pulse/kafka-bridge")
        ).createKafkaEventPublisher(kafkaBrokers, app.log, "pulse-checker")
      : undefined;

    const relay = createOutboxRelay(
      outbox,
      {
        async publish(routingKey, payload, headers) {
          await publishJson(messaging.channel, routingKey, payload, headers);
          await kafkaPublisher?.publish(routingKey, payload, headers);
        },
      },
      app.log,
    );
    relay.start();
    relayStop = () => {
      relay.stop();
      void kafkaPublisher?.close();
    };

    await eventWorker.start();
    deps.runner = eventWorker.runner;
  }

  await app.listen({ host: "0.0.0.0", port });
  app.log.info(
    {
      monitorServiceUrl,
      pollIntervalMs,
      grpcPort,
      mode: eventWorker ? "rabbitmq" : "poll",
      kafkaDualPublish: Boolean(kafkaBrokers),
      redis: Boolean(redisUrl),
    },
    "checker service started",
  );
} catch (error) {
  app.log.error(error);
  deps.runner?.stop();
  await eventWorker?.stop();
  relayStop?.();
  await messagingClose?.();
  if ("close" in outbox) {
    await (outbox as { close(): Promise<void> }).close();
  }
  grpcServer.forceShutdown();
  process.exitCode = 1;
}
