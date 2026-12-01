import {
  createRedisWorkRegistry,
  type PulseRedisClient,
  type RedisWorkRegistry,
} from "@pulse/redis";
import type { Monitor } from "./types.js";

export interface WorkRegistry {
  upsert(monitor: Monitor): Promise<void>;
  remove(monitorId: string): Promise<void>;
  get(monitorId: string): Promise<Monitor | undefined>;
  list(): Promise<Monitor[]>;
  markChecked?(monitorId: string, checkedAtMs?: number): Promise<void>;
}

export function createWorkRegistry(): WorkRegistry {
  const monitors = new Map<string, Monitor>();

  return {
    async upsert(monitor) {
      monitors.set(monitor.id, monitor);
    },
    async remove(monitorId) {
      monitors.delete(monitorId);
    },
    async get(monitorId) {
      return monitors.get(monitorId);
    },
    async list() {
      return [...monitors.values()];
    },
  };
}

export function createRedisBackedWorkRegistry(
  client: PulseRedisClient,
): WorkRegistry {
  const redis: RedisWorkRegistry = createRedisWorkRegistry(client);

  return {
    upsert: (monitor) => redis.upsert(monitor),
    remove: (monitorId) => redis.remove(monitorId),
    get: (monitorId) => redis.get(monitorId),
    list: () => redis.list(),
    markChecked: (monitorId, checkedAtMs) =>
      redis.markChecked(monitorId, checkedAtMs),
  };
}
