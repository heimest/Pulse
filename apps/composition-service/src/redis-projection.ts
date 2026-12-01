import {
  createRedisProjectionStore,
  type PulseRedisClient,
  type RedisProjectionStore,
} from "@pulse/redis";
import type { Check, Monitor } from "./monitor-api.js";
import {
  createLocalProjection,
  type LocalProjection,
  type ProjectionFreshness,
} from "./projection.js";

export interface MirroredProjection extends LocalProjection {
  redisStore: RedisProjectionStore;
  hydrateFromRedis(): Promise<void>;
}

/**
 * Keeps the in-process CQRS view for sync GraphQL reads and mirrors every
 * apply into Redis (Hash/Set/List/String) for hydrate and multi-replica share.
 */
export function createMirroredProjection(
  client: PulseRedisClient,
): MirroredProjection {
  const local = createLocalProjection();
  const redisStore = createRedisProjectionStore(client);

  return {
    redisStore,
    applyMonitorCreated(monitor) {
      local.applyMonitorCreated(monitor);
      void redisStore.applyMonitorCreated(monitor);
    },
    applyMonitorDeleted(monitorId) {
      local.applyMonitorDeleted(monitorId);
      void redisStore.applyMonitorDeleted(monitorId);
    },
    applyCheckCompleted(check) {
      local.applyCheckCompleted(check);
      void redisStore.applyCheckCompleted(check);
    },
    listMonitors: () => local.listMonitors(),
    getMonitor: (id) => local.getMonitor(id),
    listChecks: (monitorId, limit) => local.listChecks(monitorId, limit),
    freshness: (): ProjectionFreshness => local.freshness(),
    stats: () => local.stats(),
    async hydrateFromRedis() {
      const snapshot = await redisStore.hydrate();
      // Seed memory only — avoid re-mirroring the same Redis snapshot.
      for (const monitor of snapshot.monitors) {
        local.applyMonitorCreated(monitor as Monitor);
      }
      for (const checks of snapshot.checksByMonitor.values()) {
        for (const check of [...checks].reverse()) {
          local.applyCheckCompleted(check as Check);
        }
      }
    },
  };
}
