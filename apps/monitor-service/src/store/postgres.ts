import { randomUUID } from "node:crypto";
import pg from "pg";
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
  MonitorStatus,
  MonitorStore,
} from "../domain/types.js";

const { Pool } = pg;

const DEFAULT_INTERVAL_SECONDS = 30;
const DEFAULT_CHECK_LIMIT = 50;

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS monitors (
  id UUID PRIMARY KEY,
  name TEXT NOT NULL,
  url TEXT NOT NULL,
  interval_seconds INTEGER NOT NULL,
  created_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS check_results (
  id UUID PRIMARY KEY,
  monitor_id UUID NOT NULL REFERENCES monitors(id) ON DELETE CASCADE,
  status TEXT NOT NULL,
  http_status_code INTEGER,
  response_time_ms INTEGER,
  checked_at TIMESTAMPTZ NOT NULL,
  error_message TEXT
);

CREATE INDEX IF NOT EXISTS check_results_monitor_id_checked_at_idx
  ON check_results (monitor_id, checked_at DESC);

CREATE TABLE IF NOT EXISTS outbox_events (
  id UUID PRIMARY KEY,
  aggregate_type TEXT NOT NULL,
  aggregate_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  routing_key TEXT NOT NULL,
  payload JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL,
  published_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS outbox_events_unpublished_idx
  ON outbox_events (created_at ASC)
  WHERE published_at IS NULL;
`;

function mapMonitor(row: pg.QueryResultRow): Monitor {
  return {
    id: row.id,
    name: row.name,
    url: row.url,
    intervalSeconds: row.interval_seconds,
    createdAt: new Date(row.created_at).toISOString(),
  };
}

function mapCheck(row: pg.QueryResultRow): CheckResult {
  return {
    id: row.id,
    monitorId: row.monitor_id,
    status: row.status as MonitorStatus,
    httpStatusCode: row.http_status_code,
    responseTimeMs: row.response_time_ms,
    checkedAt: new Date(row.checked_at).toISOString(),
    errorMessage: row.error_message,
  };
}

function mapOutbox(row: pg.QueryResultRow): OutboxMessage {
  return {
    id: row.id,
    aggregateType: row.aggregate_type,
    aggregateId: row.aggregate_id,
    eventType: row.event_type,
    routingKey: row.routing_key,
    payload: row.payload,
    createdAt: new Date(row.created_at).toISOString(),
  };
}

async function insertOutbox(
  client: pg.PoolClient,
  message: OutboxMessage,
): Promise<void> {
  await client.query(
    `INSERT INTO outbox_events
       (id, aggregate_type, aggregate_id, event_type, routing_key, payload, created_at)
     VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7)`,
    [
      message.id,
      message.aggregateType,
      message.aggregateId,
      message.eventType,
      message.routingKey,
      JSON.stringify(message.payload),
      message.createdAt,
    ],
  );
}

export async function createPostgresStore(
  connectionString: string,
): Promise<MonitorStore> {
  const pool = new Pool({ connectionString });
  await pool.query(SCHEMA_SQL);

  async function getMonitor(id: string): Promise<Monitor | null> {
    const result = await pool.query(
      `SELECT id, name, url, interval_seconds, created_at
       FROM monitors
       WHERE id = $1`,
      [id],
    );
    return result.rows[0] ? mapMonitor(result.rows[0]) : null;
  }

  return {
    async listMonitors() {
      const result = await pool.query(
        `SELECT id, name, url, interval_seconds, created_at
         FROM monitors
         ORDER BY created_at ASC`,
      );
      return result.rows.map(mapMonitor);
    },

    getMonitor,

    async createMonitor(input: CreateMonitorInput, meta) {
      const monitor: Monitor = {
        id: randomUUID(),
        name: input.name,
        url: input.url,
        intervalSeconds: input.intervalSeconds ?? DEFAULT_INTERVAL_SECONDS,
        createdAt: new Date().toISOString(),
      };
      const outbox = monitorCreatedOutbox(monitor, meta?.correlationId);
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        await client.query(
          `INSERT INTO monitors (id, name, url, interval_seconds, created_at)
           VALUES ($1, $2, $3, $4, $5)`,
          [
            monitor.id,
            monitor.name,
            monitor.url,
            monitor.intervalSeconds,
            monitor.createdAt,
          ],
        );
        await insertOutbox(client, outbox);
        await client.query("COMMIT");
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      } finally {
        client.release();
      }
      return monitor;
    },

    async deleteMonitor(id, meta) {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const result = await client.query(
          `DELETE FROM monitors WHERE id = $1`,
          [id],
        );
        const deleted = (result.rowCount ?? 0) > 0;
        if (deleted) {
          await insertOutbox(
            client,
            monitorDeletedOutbox(id, meta?.correlationId),
          );
        }
        await client.query("COMMIT");
        return deleted;
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      } finally {
        client.release();
      }
    },

    async listChecks(monitorId, limit = DEFAULT_CHECK_LIMIT) {
      const result = await pool.query(
        `SELECT id, monitor_id, status, http_status_code, response_time_ms,
                checked_at, error_message
         FROM check_results
         WHERE monitor_id = $1
         ORDER BY checked_at DESC
         LIMIT $2`,
        [monitorId, limit],
      );
      return result.rows.map(mapCheck);
    },

    async addCheck(monitorId, input: CreateCheckInput) {
      const monitor = await getMonitor(monitorId);
      if (!monitor) {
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
      await pool.query(
        `INSERT INTO check_results
           (id, monitor_id, status, http_status_code, response_time_ms,
            checked_at, error_message)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
          check.id,
          check.monitorId,
          check.status,
          check.httpStatusCode,
          check.responseTimeMs,
          check.checkedAt,
          check.errorMessage,
        ],
      );
      return check;
    },

    async enqueueOutbox(message) {
      const client = await pool.connect();
      try {
        await insertOutbox(client, message);
      } finally {
        client.release();
      }
    },

    async listUnpublishedOutbox(limit) {
      const result = await pool.query(
        `SELECT id, aggregate_type, aggregate_id, event_type, routing_key,
                payload, created_at
         FROM outbox_events
         WHERE published_at IS NULL
         ORDER BY created_at ASC
         LIMIT $1`,
        [limit],
      );
      return result.rows.map(mapOutbox);
    },

    async markOutboxPublished(ids) {
      if (ids.length === 0) {
        return;
      }
      await pool.query(
        `UPDATE outbox_events
         SET published_at = NOW()
         WHERE id = ANY($1::uuid[])
           AND published_at IS NULL`,
        [ids],
      );
    },

    async ready() {
      await pool.query("SELECT 1");
      return true;
    },

    async close() {
      await pool.end();
    },
  };
}
