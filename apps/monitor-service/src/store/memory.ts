import { randomUUID } from "node:crypto";
import {
  monitorCreatedOutbox,
  monitorDeletedOutbox,
} from "../outbox/events.js";
import type { OutboxMessage } from "../outbox/types.js";
import type {
  CheckResult,
  CreateCheckInput,
  CreateMonitorInput,
  Monitor,
  MonitorStore,
} from "../domain/types.js";

const DEFAULT_INTERVAL_SECONDS = 30;
const DEFAULT_CHECK_LIMIT = 50;

export function createMemoryStore(): MonitorStore {
  const monitors = new Map<string, Monitor>();
  const checks = new Map<string, CheckResult[]>();
  const outbox: Array<OutboxMessage & { publishedAt: string | null }> = [];

  return {
    async listMonitors() {
      return [...monitors.values()].sort((a, b) =>
        a.createdAt.localeCompare(b.createdAt),
      );
    },

    async getMonitor(id) {
      return monitors.get(id) ?? null;
    },

    async createMonitor(input: CreateMonitorInput, meta) {
      const monitor: Monitor = {
        id: randomUUID(),
        name: input.name,
        url: input.url,
        intervalSeconds: input.intervalSeconds ?? DEFAULT_INTERVAL_SECONDS,
        createdAt: new Date().toISOString(),
      };
      monitors.set(monitor.id, monitor);
      checks.set(monitor.id, []);
      const message = monitorCreatedOutbox(monitor, meta?.correlationId);
      outbox.push({ ...message, publishedAt: null });
      return monitor;
    },

    async deleteMonitor(id, meta) {
      const removed = monitors.delete(id);
      checks.delete(id);
      if (removed) {
        const message = monitorDeletedOutbox(id, meta?.correlationId);
        outbox.push({ ...message, publishedAt: null });
      }
      return removed;
    },

    async listChecks(monitorId, limit = DEFAULT_CHECK_LIMIT) {
      if (!monitors.has(monitorId)) {
        return [];
      }
      return (checks.get(monitorId) ?? []).slice(0, limit);
    },

    async addCheck(monitorId, input: CreateCheckInput) {
      if (!monitors.has(monitorId)) {
        return null;
      }
      const check: CheckResult = {
        id: randomUUID(),
        monitorId,
        status: input.status,
        httpStatusCode: input.httpStatusCode ?? null,
        responseTimeMs: input.responseTimeMs ?? null,
        checkedAt: new Date().toISOString(),
        errorMessage: input.errorMessage ?? null,
      };
      const existing = checks.get(monitorId) ?? [];
      checks.set(monitorId, [check, ...existing]);
      return check;
    },

    async enqueueOutbox(message) {
      outbox.push({ ...message, publishedAt: null });
    },

    async listUnpublishedOutbox(limit) {
      return outbox
        .filter((entry) => entry.publishedAt === null)
        .slice(0, limit)
        .map((entry) => ({
          id: entry.id,
          aggregateType: entry.aggregateType,
          aggregateId: entry.aggregateId,
          eventType: entry.eventType,
          routingKey: entry.routingKey,
          payload: entry.payload,
          createdAt: entry.createdAt,
        }));
    },

    async markOutboxPublished(ids) {
      const idSet = new Set(ids);
      const publishedAt = new Date().toISOString();
      for (const entry of outbox) {
        if (idSet.has(entry.id) && entry.publishedAt === null) {
          entry.publishedAt = publishedAt;
        }
      }
    },

    async ready() {
      return true;
    },

    async close() {
      monitors.clear();
      checks.clear();
      outbox.length = 0;
    },
  };
}
