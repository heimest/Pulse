import pg from "pg";
import type { OutboxMessage, OutboxStore } from "./types.js";

const { Pool } = pg;

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS outbox_events (
  id UUID PRIMARY KEY,
  producer TEXT NOT NULL DEFAULT 'legacy',
  aggregate_type TEXT NOT NULL,
  aggregate_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  event_version INTEGER NOT NULL DEFAULT 1,
  routing_key TEXT NOT NULL,
  payload JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL,
  published_at TIMESTAMPTZ,
  attempts INTEGER NOT NULL DEFAULT 0,
  last_error TEXT
);

ALTER TABLE outbox_events ADD COLUMN IF NOT EXISTS producer TEXT NOT NULL DEFAULT 'legacy';
ALTER TABLE outbox_events ADD COLUMN IF NOT EXISTS event_version INTEGER NOT NULL DEFAULT 1;
ALTER TABLE outbox_events ADD COLUMN IF NOT EXISTS attempts INTEGER NOT NULL DEFAULT 0;
ALTER TABLE outbox_events ADD COLUMN IF NOT EXISTS last_error TEXT;

CREATE INDEX IF NOT EXISTS outbox_events_unpublished_idx
  ON outbox_events (producer, created_at ASC)
  WHERE published_at IS NULL;
`;

function mapOutbox(row: pg.QueryResultRow): OutboxMessage {
  return {
    id: row.id,
    aggregateType: row.aggregate_type,
    aggregateId: row.aggregate_id,
    eventType: row.event_type,
    eventVersion: row.event_version ?? 1,
    routingKey: row.routing_key,
    payload: row.payload,
    createdAt: new Date(row.created_at).toISOString(),
    attempts: row.attempts ?? 0,
    lastError: row.last_error ?? null,
  };
}

export type PgQueryClient = {
  query: pg.Pool["query"];
};

export async function ensureOutboxSchema(client: PgQueryClient): Promise<void> {
  await client.query(SCHEMA_SQL);
}

export async function insertOutboxRow(
  client: PgQueryClient,
  producer: string,
  message: Omit<OutboxMessage, "attempts" | "lastError">,
): Promise<void> {
  await client.query(
    `INSERT INTO outbox_events
       (id, producer, aggregate_type, aggregate_id, event_type, event_version,
        routing_key, payload, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9)`,
    [
      message.id,
      producer,
      message.aggregateType,
      message.aggregateId,
      message.eventType,
      message.eventVersion,
      message.routingKey,
      JSON.stringify(message.payload),
      message.createdAt,
    ],
  );
}

export async function createPostgresOutboxStore(
  connectionString: string,
  producer: string,
): Promise<OutboxStore & { pool: pg.Pool; close(): Promise<void> }> {
  const pool = new Pool({ connectionString });
  await ensureOutboxSchema(pool);

  return {
    pool,
    async enqueue(message) {
      await insertOutboxRow(pool, producer, message);
    },

    async claimUnpublished(limit) {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const result = await client.query(
          `SELECT id, aggregate_type, aggregate_id, event_type, event_version,
                  routing_key, payload, created_at, attempts, last_error
           FROM outbox_events
           WHERE producer = $1 AND published_at IS NULL
           ORDER BY created_at ASC
           LIMIT $2
           FOR UPDATE SKIP LOCKED`,
          [producer, limit],
        );
        const ids = result.rows.map((row) => row.id as string);
        if (ids.length > 0) {
          await client.query(
            `UPDATE outbox_events
             SET attempts = attempts + 1
             WHERE id = ANY($1::uuid[])`,
            [ids],
          );
        }
        await client.query("COMMIT");
        return result.rows.map((row) =>
          mapOutbox({ ...row, attempts: Number(row.attempts) + 1 }),
        );
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      } finally {
        client.release();
      }
    },

    async markPublished(ids) {
      if (ids.length === 0) {
        return;
      }
      await pool.query(
        `UPDATE outbox_events
         SET published_at = NOW(), last_error = NULL
         WHERE id = ANY($1::uuid[])
           AND published_at IS NULL`,
        [ids],
      );
    },

    async markFailed(id, error) {
      await pool.query(
        `UPDATE outbox_events
         SET last_error = $2
         WHERE id = $1 AND published_at IS NULL`,
        [id, error.slice(0, 2000)],
      );
    },

    async stats() {
      const result = await pool.query(
        `SELECT COUNT(*)::int AS unpublished,
                MIN(created_at) AS oldest
         FROM outbox_events
         WHERE producer = $1 AND published_at IS NULL`,
        [producer],
      );
      const row = result.rows[0];
      return {
        unpublished: row?.unpublished ?? 0,
        oldestCreatedAt: row?.oldest
          ? new Date(row.oldest).toISOString()
          : null,
      };
    },

    async close() {
      await pool.end();
    },
  };
}
