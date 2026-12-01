import { RedisKeys } from "./keys.js";
import type { MemoryKv } from "./memory-kv.js";
import type { PulseRedisClient } from "./client.js";

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  limit: number;
  retryAfterSeconds: number;
}

export interface FixedWindowRateLimiter {
  /**
   * String structure: INCR + EXPIRE on first hit (fixed window).
   * Course mapping: counters with TTL, not a message queue.
   */
  take(subject: string): Promise<RateLimitResult>;
}

type Kv = Pick<PulseRedisClient, "incr" | "expire" | "ttl"> | MemoryKv;

export function createFixedWindowRateLimiter(
  client: Kv,
  options: { bucket: string; limit: number; windowSeconds: number },
): FixedWindowRateLimiter {
  const { bucket, limit, windowSeconds } = options;

  return {
    async take(subject) {
      const key = RedisKeys.rateLimit(bucket, subject);
      const count = await client.incr(key);
      if (count === 1) {
        await client.expire(key, windowSeconds);
      }
      const ttl = await client.ttl(key);
      const retryAfterSeconds = ttl > 0 ? ttl : windowSeconds;
      return {
        allowed: count <= limit,
        remaining: Math.max(0, limit - count),
        limit,
        retryAfterSeconds,
      };
    },
  };
}
