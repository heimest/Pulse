# Transactional outbox (Monitor)

## Why

Publishing a RabbitMQ message in a second step after a Postgres commit creates a
dual-write gap: the monitor may exist while the event never leaves the process.
The outbox keeps the business write and the pending event in **one database
transaction**.

## Schema

`outbox_events` stores:

| Column         | Role                                     |
| -------------- | ---------------------------------------- |
| `id`           | Stable event identity (`eventId`)        |
| `aggregate_*`  | Business subject (`monitor`, monitor id) |
| `event_type`   | Contract type (`MonitorCreated`, …)      |
| `routing_key`  | RabbitMQ topic key                       |
| `payload`      | Versioned JSON envelope                  |
| `created_at`   | Insertion time                           |
| `published_at` | Set by the relay after a broker confirm  |

## Flow

1. `createMonitor` / `deleteMonitor` begin a transaction.
2. The monitor row change and the outbox row are written together.
3. The polling relay loads unpublished rows (`FOR UPDATE SKIP LOCKED`).
4. Each row is published with a publisher confirm, then marked published.
5. Consumers remain idempotent on `eventId` because the relay may republish
   after a crash between confirm and `published_at` update.

## Scope

Monitor lifecycle facts (`MonitorCreated`, `MonitorDeleted`) use the outbox.
Checker results return through `CheckCompleted` when `RABBITMQ_URL` is set.

See also [ops-runbook.md](./ops-runbook.md) for correlation, metrics, and DLQ
handling.
