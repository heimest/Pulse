import type { Check, Monitor } from "./monitor-api.js";

export type ProjectionFreshness = "empty" | "partial" | "ready";

export interface LocalProjection {
  applyMonitorCreated(monitor: Monitor): void;
  applyMonitorDeleted(monitorId: string): void;
  applyCheckCompleted(check: Check): void;
  listMonitors(): Monitor[];
  getMonitor(id: string): Monitor | null;
  listChecks(monitorId: string, limit?: number): Check[];
  freshness(): ProjectionFreshness;
  stats(): { monitors: number; checks: number };
}

/**
 * Consumer-owned read model for Composition (CQRS light).
 * Authoritative writes remain in Monitor; this view optimizes GraphQL reads.
 */
export function createLocalProjection(): LocalProjection {
  const monitors = new Map<string, Monitor>();
  const checks = new Map<string, Check[]>();
  let seenLifecycleEvent = false;

  return {
    applyMonitorCreated(monitor) {
      seenLifecycleEvent = true;
      monitors.set(monitor.id, monitor);
      if (!checks.has(monitor.id)) {
        checks.set(monitor.id, []);
      }
    },
    applyMonitorDeleted(monitorId) {
      seenLifecycleEvent = true;
      monitors.delete(monitorId);
      checks.delete(monitorId);
    },
    applyCheckCompleted(check) {
      seenLifecycleEvent = true;
      const existing = checks.get(check.monitorId) ?? [];
      const withoutDup = existing.filter((entry) => entry.id !== check.id);
      checks.set(check.monitorId, [check, ...withoutDup].slice(0, 50));
    },
    listMonitors() {
      return [...monitors.values()].sort((a, b) =>
        a.createdAt.localeCompare(b.createdAt),
      );
    },
    getMonitor(id) {
      return monitors.get(id) ?? null;
    },
    listChecks(monitorId, limit = 5) {
      return (checks.get(monitorId) ?? []).slice(0, limit);
    },
    freshness() {
      if (!seenLifecycleEvent) {
        return "empty";
      }
      if (monitors.size === 0) {
        return "partial";
      }
      return "ready";
    },
    stats() {
      let checkCount = 0;
      for (const values of checks.values()) {
        checkCount += values.length;
      }
      return { monitors: monitors.size, checks: checkCount };
    },
  };
}
