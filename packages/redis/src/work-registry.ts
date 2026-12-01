import { RedisKeys } from "./keys.js";
import type { MemoryKv } from "./memory-kv.js";
import type { PulseRedisClient } from "./client.js";

export interface RedisMonitorRecord {
  id: string;
  name: string;
  url: string;
  intervalSeconds: number;
}

/**
 * Shared Checker work set:
 * - Set of monitor ids (membership)
 * - Hash per monitor (object fields)
 * - Sorted set of last-check timestamps (coordination / ranking by time)
 *
 * Not an event bus — RabbitMQ remains the transport.
 */
export interface RedisWorkRegistry {
  upsert(monitor: RedisMonitorRecord): Promise<void>;
  remove(monitorId: string): Promise<void>;
  get(monitorId: string): Promise<RedisMonitorRecord | undefined>;
  list(): Promise<RedisMonitorRecord[]>;
  markChecked(monitorId: string, checkedAtMs?: number): Promise<void>;
  dueMonitorIds(beforeMs: number): Promise<string[]>;
}

type Kv =
  | Pick<
      PulseRedisClient,
      | "hSet"
      | "hGetAll"
      | "del"
      | "sAdd"
      | "sRem"
      | "sMembers"
      | "zAdd"
      | "zRangeWithScores"
      | "zRem"
    >
  | MemoryKv;

function parseMonitor(
  id: string,
  fields: Record<string, string>,
): RedisMonitorRecord | undefined {
  const name = fields.name;
  const url = fields.url;
  const intervalSeconds = Number(fields.intervalSeconds);
  if (!name || !url || !Number.isFinite(intervalSeconds)) {
    return undefined;
  }
  return { id, name, url, intervalSeconds };
}

export function createRedisWorkRegistry(client: Kv): RedisWorkRegistry {
  return {
    async upsert(monitor) {
      await client.hSet(RedisKeys.checkerMonitor(monitor.id), {
        name: monitor.name,
        url: monitor.url,
        intervalSeconds: String(monitor.intervalSeconds),
      });
      await client.sAdd(RedisKeys.checkerMonitorIds(), monitor.id);
    },
    async remove(monitorId) {
      await client.del(RedisKeys.checkerMonitor(monitorId));
      await client.sRem(RedisKeys.checkerMonitorIds(), monitorId);
      await client.zRem(RedisKeys.checkerLastCheck(), monitorId);
    },
    async get(monitorId) {
      const fields = await client.hGetAll(RedisKeys.checkerMonitor(monitorId));
      if (!fields || Object.keys(fields).length === 0) {
        return undefined;
      }
      return parseMonitor(monitorId, fields);
    },
    async list() {
      const ids = await client.sMembers(RedisKeys.checkerMonitorIds());
      const monitors: RedisMonitorRecord[] = [];
      for (const id of ids) {
        const monitor = await this.get(id);
        if (monitor) {
          monitors.push(monitor);
        }
      }
      return monitors;
    },
    async markChecked(monitorId, checkedAtMs = Date.now()) {
      await client.zAdd(RedisKeys.checkerLastCheck(), {
        score: checkedAtMs,
        value: monitorId,
      });
    },
    async dueMonitorIds(beforeMs) {
      const entries = await client.zRangeWithScores(
        RedisKeys.checkerLastCheck(),
        0,
        -1,
      );
      return entries
        .filter((entry) => entry.score <= beforeMs)
        .map((entry) => entry.value);
    },
  };
}
