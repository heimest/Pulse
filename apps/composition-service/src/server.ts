import { buildApp } from "./app.js";
import { createProjectionConsumer } from "./projection-consumer.js";

const port = Number(process.env.PORT ?? 3002);
const rabbitmqUrl = process.env.RABBITMQ_URL;
const { app, projection } = buildApp();
const consumer = rabbitmqUrl
  ? createProjectionConsumer(projection, rabbitmqUrl, app.log)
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
    {
      projectionMode: consumer ? "events" : "rest-fallback",
    },
    "composition service started",
  );
} catch (error) {
  app.log.error(error);
  await consumer?.stop();
  process.exitCode = 1;
}
