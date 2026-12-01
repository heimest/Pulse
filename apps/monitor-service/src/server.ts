import { connectMessaging, publishJson } from "@pulse/messaging";
import { createOutboxRelay } from "@pulse/outbox";
import { buildApp } from "./app.js";
import { createCheckGrpcClient } from "./grpc/check-client.js";
import { createResultsConsumer } from "./messaging/results-consumer.js";
import { createStore } from "./store/create-store.js";
import type { Pool } from "pg";

const port = Number(process.env.PORT ?? 3000);
const checkerGrpcUrl = process.env.CHECKER_GRPC_URL ?? "127.0.0.1:50051";
const rabbitmqUrl = process.env.RABBITMQ_URL;
const kafkaBrokers = process.env.KAFKA_BROKERS;

const { store, outbox, closeOutbox } = await createStore();
const checker = createCheckGrpcClient(checkerGrpcUrl);
const app = buildApp({ store, checker });

const pool = "pool" in store ? (store.pool as Pool) : undefined;
let messagingClose: (() => Promise<void>) | undefined;
let relayStop: (() => void) | undefined;
const resultsConsumer = rabbitmqUrl
  ? createResultsConsumer(store, rabbitmqUrl, app.log, pool)
  : undefined;

app.get("/metrics/eda", async () => {
  const stats = await outbox.stats();
  return {
    service: "monitor-service",
    outbox: stats,
    mode: rabbitmqUrl ? "rabbitmq" : "sync-only",
    kafkaDualPublish: Boolean(kafkaBrokers),
  };
});

app.addHook("onClose", async () => {
  await resultsConsumer?.stop();
  relayStop?.();
  await messagingClose?.();
  await closeOutbox();
});

try {
  if (rabbitmqUrl) {
    const messaging = await connectMessaging(rabbitmqUrl, { prefetch: 10 });
    messagingClose = () => messaging.close();

    const kafkaPublisher = kafkaBrokers
      ? await createKafkaDualPublisher(kafkaBrokers, app.log)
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

    await resultsConsumer?.start();
  }

  await app.listen({ host: "0.0.0.0", port });
  app.log.info(
    {
      checkerGrpcUrl,
      outboxRelay: Boolean(rabbitmqUrl),
      resultsConsumer: Boolean(resultsConsumer),
      kafkaDualPublish: Boolean(kafkaBrokers),
    },
    "monitor service started",
  );
} catch (error) {
  app.log.error(error);
  await resultsConsumer?.stop();
  relayStop?.();
  await messagingClose?.();
  await closeOutbox();
  await store.close();
  checker.close();
  process.exitCode = 1;
}

async function createKafkaDualPublisher(
  brokers: string,
  log: {
    info: (obj: unknown, msg?: string) => void;
    error: (obj: unknown, msg?: string) => void;
  },
) {
  const { createKafkaEventPublisher } =
    await import("./messaging/kafka-publisher.js");
  return createKafkaEventPublisher(brokers, log);
}
