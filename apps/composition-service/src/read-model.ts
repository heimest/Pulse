import type { Check, Monitor, MonitorApi } from "./monitor-api.js";
import type { LocalProjection } from "./projection.js";

/**
 * Prefer the local projection when it has received events; otherwise fall back
 * to synchronous Monitor REST reads (partial / empty projection windows).
 */
export function createReadModel(
  api: MonitorApi,
  projection: LocalProjection,
): MonitorApi {
  return {
    async listMonitors(): Promise<Monitor[]> {
      if (projection.freshness() === "ready") {
        return projection.listMonitors();
      }
      return api.listMonitors();
    },
    async getMonitor(id: string): Promise<Monitor | null> {
      if (projection.freshness() === "ready") {
        return projection.getMonitor(id);
      }
      const local = projection.getMonitor(id);
      if (local) {
        return local;
      }
      return api.getMonitor(id);
    },
    async listChecks(monitorId: string, limit = 5): Promise<Check[]> {
      if (projection.freshness() !== "empty") {
        const local = projection.listChecks(monitorId, limit);
        if (local.length > 0 || projection.getMonitor(monitorId)) {
          return local;
        }
      }
      return api.listChecks(monitorId, limit);
    },
  };
}
