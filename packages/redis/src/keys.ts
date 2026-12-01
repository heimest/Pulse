/**
 * Namespaced Redis keys for Pulse.
 * Pattern from the NoSQL course: namespace + ownership + lifetime intent.
 */
export const PULSE_REDIS_PREFIX = "pulse:v1";

export function redisKey(...parts: string[]): string {
  return [PULSE_REDIS_PREFIX, ...parts].join(":");
}

export const RedisKeys = {
  rateLimit(bucket: string, subject: string): string {
    return redisKey("ratelimit", bucket, subject);
  },
  checkerMonitorIds(): string {
    return redisKey("checker", "monitors");
  },
  checkerMonitor(id: string): string {
    return redisKey("checker", "monitor", id);
  },
  checkerLastCheck(): string {
    return redisKey("checker", "last-check");
  },
  compositionMonitorIds(): string {
    return redisKey("composition", "monitors");
  },
  compositionMonitor(id: string): string {
    return redisKey("composition", "monitor", id);
  },
  compositionChecks(monitorId: string): string {
    return redisKey("composition", "checks", monitorId);
  },
  compositionSeen(): string {
    return redisKey("composition", "meta", "seen");
  },
  latencyLeaderboard(): string {
    return redisKey("stats", "latency-ms");
  },
} as const;
