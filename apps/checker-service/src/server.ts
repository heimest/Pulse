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

const httpChecker = createHttpChecker();
const deps: CheckerDependencies = {};
const app = buildApp(deps);

const eventWorker = rabbitmqUrl
  ? createEventWorker(rabbitmqUrl, httpChecker, app.log, pollIntervalMs)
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
);

app.addHook("onClose", async () => {
  deps.runner?.stop();
  await eventWorker?.stop();
  grpcServer.tryShutdown(() => undefined);
});

try {
  if (eventWorker) {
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
    },
    "checker service started",
  );
} catch (error) {
  app.log.error(error);
  deps.runner?.stop();
  await eventWorker?.stop();
  grpcServer.forceShutdown();
  process.exitCode = 1;
}
