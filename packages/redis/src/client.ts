import { createClient, type RedisClientType } from "redis";

export type PulseRedisClient = RedisClientType;

export interface PulseRedis {
  client: PulseRedisClient;
  close(): Promise<void>;
  ping(): Promise<string>;
}

/**
 * Connect to Redis. Callers keep RabbitMQ as the EDA bus; this client is for
 * cache, rate limits, and shared ephemeral state (NoSQL structures).
 */
export async function connectRedis(url: string): Promise<PulseRedis> {
  const client = createClient({ url }) as PulseRedisClient;
  client.on("error", (error) => {
    // Surface connection errors; apps decide whether Redis is required.
    console.error("[pulse/redis]", error);
  });
  await client.connect();

  return {
    client,
    async ping() {
      return client.ping();
    },
    async close() {
      await client.quit();
    },
  };
}
