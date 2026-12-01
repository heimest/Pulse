import { RedisKeys } from "./keys.js";
import type { MemoryKv } from "./memory-kv.js";
import type { PulseRedisClient } from "./client.js";

/**
 * Sorted set of recent response times (score = latency ms).
 * Course mapping: ZADD / ZRANGE WITHSCORES for ranking access patterns.
 */
export interface LatencyLeaderboard {
  record(monitorId: string, responseTimeMs: number): Promise<void>;
  topSlowest(
    limit?: number,
  ): Promise<{ monitorId: string; latencyMs: number }[]>;
  remove(monitorId: string): Promise<void>;
}

type Kv =
  Pick<PulseRedisClient, "zAdd" | "zRangeWithScores" | "zRem"> | MemoryKv;

export function createLatencyLeaderboard(client: Kv): LatencyLeaderboard {
  return {
    async record(monitorId, responseTimeMs) {
      await client.zAdd(RedisKeys.latencyLeaderboard(), {
        score: responseTimeMs,
        value: monitorId,
      });
    },
    async topSlowest(limit = 10) {
      const entries = await client.zRangeWithScores(
        RedisKeys.latencyLeaderboard(),
        0,
        Math.max(0, limit - 1),
        { REV: true },
      );
      return entries.map((entry) => ({
        monitorId: entry.value,
        latencyMs: entry.score,
      }));
    },
    async remove(monitorId) {
      await client.zRem(RedisKeys.latencyLeaderboard(), monitorId);
    },
  };
}
