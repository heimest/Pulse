/**
 * Process-local processed-event set.
 * Prefer {@link createDurableProcessedEventStore} when a database is available.
 */
export function createProcessedEventSet(maxSize = 10_000) {
  const seen = new Set<string>();

  return {
    async has(eventId: string): Promise<boolean> {
      return seen.has(eventId);
    },
    async add(eventId: string): Promise<void> {
      seen.add(eventId);
      if (seen.size > maxSize) {
        const first = seen.values().next().value;
        if (first !== undefined) {
          seen.delete(first);
        }
      }
    },
  };
}

export interface ProcessedEventStore {
  has(eventId: string): Promise<boolean>;
  add(eventId: string): Promise<void>;
}

export interface SqlExecutor {
  query(
    text: string,
    params?: unknown[],
  ): Promise<{ rowCount: number | null; rows: unknown[] }>;
}

/**
 * Durable idempotence store keyed by (consumer, eventId).
 * Survives process restarts so redelivery keeps one business effect.
 */
export async function createDurableProcessedEventStore(
  db: SqlExecutor,
  consumerName: string,
): Promise<ProcessedEventStore> {
  await db.query(`
    CREATE TABLE IF NOT EXISTS processed_events (
      consumer_name TEXT NOT NULL,
      event_id UUID NOT NULL,
      processed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (consumer_name, event_id)
    )
  `);

  return {
    async has(eventId) {
      const result = await db.query(
        `SELECT 1
         FROM processed_events
         WHERE consumer_name = $1 AND event_id = $2`,
        [consumerName, eventId],
      );
      return (result.rowCount ?? 0) > 0;
    },
    async add(eventId) {
      await db.query(
        `INSERT INTO processed_events (consumer_name, event_id)
         VALUES ($1, $2)
         ON CONFLICT DO NOTHING`,
        [consumerName, eventId],
      );
    },
  };
}
