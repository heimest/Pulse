import { RedisKeys } from "./keys.js";
import type { MemoryKv } from "./memory-kv.js";
import type { PulseRedisClient } from "./client.js";

export interface RedisProjectionMonitor {
  id: string;
  name: string;
  url: string;
  intervalSeconds: number;
  createdAt: string;
}

export interface RedisProjectionCheck {
  id: string;
  monitorId: string;
  status: string;
  httpStatusCode: number | null;
  responseTimeMs: number | null;
  checkedAt: string;
  errorMessage: string | null;
}

/**
 * Composition read-model mirror in Redis.
 * Hash = monitor document, Set = id index, List = recent checks (ordered data,
 * not a competing-consumer queue), String = freshness flag.
 */
export interface RedisProjectionStore {
  applyMonitorCreated(monitor: RedisProjectionMonitor): Promise<void>;
  applyMonitorDeleted(monitorId: string): Promise<void>;
  applyCheckCompleted(check: RedisProjectionCheck): Promise<void>;
  listMonitors(): Promise<RedisProjectionMonitor[]>;
  getMonitor(id: string): Promise<RedisProjectionMonitor | null>;
  listChecks(
    monitorId: string,
    limit?: number,
  ): Promise<RedisProjectionCheck[]>;
  hasSeenEvents(): Promise<boolean>;
  hydrate(): Promise<{
    monitors: RedisProjectionMonitor[];
    checksByMonitor: Map<string, RedisProjectionCheck[]>;
    seen: boolean;
  }>;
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
      | "lPush"
      | "lTrim"
      | "lRange"
      | "set"
      | "get"
    >
  | MemoryKv;

function parseMonitor(
  id: string,
  fields: Record<string, string>,
): RedisProjectionMonitor | null {
  const { name, url, intervalSeconds, createdAt } = fields;
  const interval = Number(intervalSeconds);
  if (!name || !url || !createdAt || !Number.isFinite(interval)) {
    return null;
  }
  return { id, name, url, intervalSeconds: interval, createdAt };
}

export function createRedisProjectionStore(
  client: Kv,
  options?: { checksPerMonitor?: number },
): RedisProjectionStore {
  const checksPerMonitor = options?.checksPerMonitor ?? 50;

  return {
    async applyMonitorCreated(monitor) {
      await client.hSet(RedisKeys.compositionMonitor(monitor.id), {
        name: monitor.name,
        url: monitor.url,
        intervalSeconds: String(monitor.intervalSeconds),
        createdAt: monitor.createdAt,
      });
      await client.sAdd(RedisKeys.compositionMonitorIds(), monitor.id);
      await client.set(RedisKeys.compositionSeen(), "1");
    },
    async applyMonitorDeleted(monitorId) {
      await client.del(RedisKeys.compositionMonitor(monitorId));
      await client.del(RedisKeys.compositionChecks(monitorId));
      await client.sRem(RedisKeys.compositionMonitorIds(), monitorId);
      await client.set(RedisKeys.compositionSeen(), "1");
    },
    async applyCheckCompleted(check) {
      await client.lPush(
        RedisKeys.compositionChecks(check.monitorId),
        JSON.stringify(check),
      );
      await client.lTrim(
        RedisKeys.compositionChecks(check.monitorId),
        0,
        checksPerMonitor - 1,
      );
      await client.set(RedisKeys.compositionSeen(), "1");
    },
    async listMonitors() {
      const ids = await client.sMembers(RedisKeys.compositionMonitorIds());
      const monitors: RedisProjectionMonitor[] = [];
      for (const id of ids) {
        const monitor = await this.getMonitor(id);
        if (monitor) {
          monitors.push(monitor);
        }
      }
      return monitors.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    },
    async getMonitor(id) {
      const fields = await client.hGetAll(RedisKeys.compositionMonitor(id));
      if (!fields || Object.keys(fields).length === 0) {
        return null;
      }
      return parseMonitor(id, fields);
    },
    async listChecks(monitorId, limit = 5) {
      const raw = await client.lRange(
        RedisKeys.compositionChecks(monitorId),
        0,
        Math.max(0, limit - 1),
      );
      return raw
        .map((entry) => {
          try {
            return JSON.parse(entry) as RedisProjectionCheck;
          } catch {
            return null;
          }
        })
        .filter((entry): entry is RedisProjectionCheck => entry !== null);
    },
    async hasSeenEvents() {
      return (await client.get(RedisKeys.compositionSeen())) === "1";
    },
    async hydrate() {
      const monitors = await this.listMonitors();
      const checksByMonitor = new Map<string, RedisProjectionCheck[]>();
      for (const monitor of monitors) {
        checksByMonitor.set(
          monitor.id,
          await this.listChecks(monitor.id, checksPerMonitor),
        );
      }
      return {
        monitors,
        checksByMonitor,
        seen: await this.hasSeenEvents(),
      };
    },
  };
}
