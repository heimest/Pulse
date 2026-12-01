import { connectRedis, type PulseRedis } from "@pulse/redis";
import { buildApp } from "./app.js";
import { createProjectionConsumer } from "./projection-consumer.js";
import { createMirroredProjection } from "./redis-projection.js";

const port = Number(process.env.PORT ?? 3002);
const rabbitmqUrl = process.env.RABBITMQ_URL;
const redisUrl = process.env.REDIS_URL;

let redis: PulseRedis | undefined;
const projection = redisUrl
  ? await (async () => {
      redis = await connectRedis(redisUrl);
      const mirrored = createMirroredProjection(redis.client);
      await mirrored.hydrateFromRedis();
      return mirrored;
    })()
  : undefined;

const { app, projection: activeProjection } = buildApp({
  projection,
  redisEnabled: Boolean(redisUrl),
});
const consumer = rabbitmqUrl
  ? createProjectionConsumer(activeProjection, rabbitmqUrl, app.log)
  : undefined;

app.addHook("onClose", async () => {
  await consumer?.stop();
  await redis?.close();
});

try {
  if (consumer) {
    await consumer.start();
  }
  await app.listen({ host: "0.0.0.0", port });
  app.log.info(
    {
      projectionMode: consumer ? "events" : "rest-fallback",
      redisMirror: Boolean(redisUrl),
    },
    "composition service started",
  );
} catch (error) {
  app.log.error(error);
  await consumer?.stop();
  await redis?.close();
  process.exitCode = 1;
}
