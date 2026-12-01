import { buildApp } from "./app.js";
import { createCheckGrpcClient } from "./grpc/check-client.js";
import { createOutboxRelay } from "./outbox/relay.js";
import { createStore } from "./store/create-store.js";

const port = Number(process.env.PORT ?? 3000);
const checkerGrpcUrl = process.env.CHECKER_GRPC_URL ?? "127.0.0.1:50051";
const rabbitmqUrl = process.env.RABBITMQ_URL;

const store = await createStore();
const checker = createCheckGrpcClient(checkerGrpcUrl);
const app = buildApp({ store, checker });

const relay = rabbitmqUrl
  ? createOutboxRelay(store, rabbitmqUrl, app.log)
  : undefined;

app.addHook("onClose", async () => {
  await relay?.stop();
});

try {
  if (relay) {
    await relay.start();
  }
  await app.listen({ host: "0.0.0.0", port });
  app.log.info(
    { checkerGrpcUrl, outboxRelay: Boolean(relay) },
    "monitor service started",
  );
} catch (error) {
  app.log.error(error);
  await relay?.stop();
  await store.close();
  checker.close();
  process.exitCode = 1;
}
