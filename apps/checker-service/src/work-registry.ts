import type { Monitor } from "./types.js";

export interface WorkRegistry {
  upsert(monitor: Monitor): void;
  remove(monitorId: string): void;
  get(monitorId: string): Monitor | undefined;
  list(): Monitor[];
}

export function createWorkRegistry(): WorkRegistry {
  const monitors = new Map<string, Monitor>();

  return {
    upsert(monitor) {
      monitors.set(monitor.id, monitor);
    },
    remove(monitorId) {
      monitors.delete(monitorId);
    },
    get(monitorId) {
      return monitors.get(monitorId);
    },
    list() {
      return [...monitors.values()];
    },
  };
}
