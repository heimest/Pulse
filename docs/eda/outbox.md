# Transactional outbox (Monitor and Checker)

## Why

Publishing a RabbitMQ message in a second step after a local commit creates a
dual-write gap. The outbox keeps the business write (or durable intent) and the
pending integration event in **one database transaction**, then a relay publishes
with confirms.

## Schema (`outbox_events`)

| Column                         | Role                                                  |
| ------------------------------ | ----------------------------------------------------- |
| `id`                           | Stable event identity (`eventId`)                     |
| `producer`                     | Owning service (`monitor-service`, `checker-service`) |
| `aggregate_*`                  | Business subject                                      |
| `event_type` / `event_version` | Contract type and version                             |
| `routing_key`                  | RabbitMQ topic key                                    |
| `payload`                      | Versioned JSON envelope                               |
| `created_at`                   | Occurrence / insert time                              |
| `published_at`                 | Set after broker confirm                              |
| `attempts`                     | Relay publication attempts                            |
| `last_error`                   | Last relay failure text                               |

## Relay state machine

1. **Pending** — `published_at IS NULL`
2. **Claimed** — `FOR UPDATE SKIP LOCKED` + `attempts += 1`
3. **Published** — broker confirm succeeded → set `published_at`
4. **Failed attempt** — confirm failed → set `last_error`, leave unpublished for retry

Concurrent relays are safe because claim locking skips rows already locked.

## Polling versus CDC

| Polling relay (Pulse)                  | CDC of outbox                       |
| -------------------------------------- | ----------------------------------- |
| Simple ownership inside the service    | Lower idle load, connector recovery |
| Easy local debugging                   | Extra platform dependency           |
| Application manages schedule + locking | Platform manages checkpoints        |

Pulse keeps a **polling relay**. CDC remains a valid evolution when ops wants
connector-managed lag without changing the outbox _contract_ consumers read.

## Duplicate window

A crash after broker confirm and before `published_at` can republish the same
`eventId`. Consumers stay idempotent on `eventId` / `source_event_id`.

## Producers in Pulse

- Monitor: `MonitorCreated` / `MonitorDeleted` in the same TX as the monitor row
- Checker: `CheckCompleted` inserted into the outbox after a successful local check
  intent, then relayed (no direct dual-write publish)
