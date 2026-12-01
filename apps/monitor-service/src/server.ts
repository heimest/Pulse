import { buildApp } from "./app.js";
import { createCheckGrpcClient } from "./grpc/check-client.js";
import { createResultsConsumer } from "./messaging/results-consumer.js";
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
const resultsConsumer = rabbitmqUrl
  ? createResultsConsumer(store, rabbitmqUrl, app.log)
  : undefined;

app.addHook("onClose", async () => {
  await resultsConsumer?.stop();
  await relay?.stop();
});

try {
  if (relay) {
    await relay.start();
  }
  if (resultsConsumer) {
    await resultsConsumer.start();
  }
  await app.listen({ host: "0.0.0.0", port });
  app.log.info(
    {
      checkerGrpcUrl,
      outboxRelay: Boolean(relay),
      resultsConsumer: Boolean(resultsConsumer),
    },
    "monitor service started",
  );
} catch (error) {
  app.log.error(error);
  await resultsConsumer?.stop();
  await relay?.stop();
  await store.close();
  checker.close();
  process.exitCode = 1;
}
