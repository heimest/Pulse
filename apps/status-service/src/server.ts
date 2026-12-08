import { buildApp } from "./app.js";
import { createStatusConsumer } from "./consumer.js";

const port = Number(process.env.PORT ?? 3003);
const rabbitmqUrl = process.env.RABBITMQ_URL;
const { app, projection } = buildApp({ rabbitmqEnabled: Boolean(rabbitmqUrl) });
const consumer = rabbitmqUrl
  ? createStatusConsumer(projection, rabbitmqUrl, app.log)
  : undefined;

app.addHook("onClose", async () => {
  await consumer?.stop();
});

try {
  if (consumer) {
    await consumer.start();
  }
  await app.listen({ host: "0.0.0.0", port });
  app.log.info(
    { mode: consumer ? "rabbitmq" : "idle" },
    "status service started",
  );
} catch (error) {
  app.log.error(error);
  await consumer?.stop();
  process.exitCode = 1;
}
