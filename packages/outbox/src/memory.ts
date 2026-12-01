import type { OutboxMessage, OutboxStore } from "./types.js";

export function createMemoryOutboxStore(): OutboxStore {
  const rows: Array<OutboxMessage & { publishedAt: string | null }> = [];

  return {
    async enqueue(message) {
      rows.push({
        ...message,
        attempts: 0,
        lastError: null,
        publishedAt: null,
      });
    },

    async claimUnpublished(limit) {
      return rows
        .filter((row) => row.publishedAt === null)
        .slice(0, limit)
        .map((row) => {
          row.attempts += 1;
          return {
            id: row.id,
            aggregateType: row.aggregateType,
            aggregateId: row.aggregateId,
            eventType: row.eventType,
            eventVersion: row.eventVersion,
            routingKey: row.routingKey,
            payload: row.payload,
            createdAt: row.createdAt,
            attempts: row.attempts,
            lastError: row.lastError,
          };
        });
    },

    async markPublished(ids) {
      const idSet = new Set(ids);
      const publishedAt = new Date().toISOString();
      for (const row of rows) {
        if (idSet.has(row.id) && row.publishedAt === null) {
          row.publishedAt = publishedAt;
          row.lastError = null;
        }
      }
    },

    async markFailed(id, error) {
      const row = rows.find((entry) => entry.id === id);
      if (row && row.publishedAt === null) {
        row.lastError = error;
      }
    },

    async stats() {
      const pending = rows.filter((row) => row.publishedAt === null);
      return {
        unpublished: pending.length,
        oldestCreatedAt: pending[0]?.createdAt ?? null,
      };
    },
  };
}
