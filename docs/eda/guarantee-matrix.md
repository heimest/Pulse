# Delivery guarantee and failure matrix

RabbitMQ + outbox gives **at-least-once publication attempts** and
**at-least-once delivery attempts**. One business effect requires the consumer
local commit + idempotence. There is **no end-to-end exactly-once** setting.

## Boundary map

| Boundary              | Mechanism                           | Guarantee                                    | Remaining risk                                                |
| --------------------- | ----------------------------------- | -------------------------------------------- | ------------------------------------------------------------- |
| Monitor DB commit     | Postgres TX + outbox row            | Business row and intent atomic               | Process crash after commit before relay                       |
| Outbox relay → broker | Publisher confirms                  | Producer observes broker accept              | Crash after confirm before `published_at` → duplicate publish |
| Broker store          | Durable queue + persistent messages | Survives broker restart (as configured)      | Disk / quorum policy outside Compose demo                     |
| Consumer delivery     | Manual ack after local commit       | Unacked messages redeliver                   | Handler must be idempotent                                    |
| Transient failure     | Delayed retry queue (5s TTL)        | Bounded retries via `x-attempt`              | Hot loops avoided by delay                                    |
| Permanent failure     | Diagnostic DLQ publish              | Operator inspect / repair / replay / discard | Replay must keep idempotence                                  |

## Failure cases

| Case                   | Observable evidence                                     | Recovery owner                           |
| ---------------------- | ------------------------------------------------------- | ---------------------------------------- |
| RabbitMQ down          | Relay `last_error`, outbox age grows                    | Platform / restart broker; relay retries |
| Malformed JSON         | DLQ `x-death-reason=invalid_json`                       | Producer fix + discard or republish      |
| Duplicate delivery     | Same `eventId`; `processed_events` or `source_event_id` | Consumer no-op ack                       |
| Consumer DB failure    | Retry headers / delayed requeue                         | Consumer / DB; then ack                  |
| Ack crash after commit | Redelivery; idempotent store prevents second effect     | Consumer                                 |
| Poison message         | DLQ after retry exhaustion                              | Operator runbook                         |

## Idempotence keys

| Consumer               | Key                                                               | Durable store                              |
| ---------------------- | ----------------------------------------------------------------- | ------------------------------------------ |
| Checker work           | `eventId`                                                         | `processed_events` when `DATABASE_URL` set |
| Monitor results        | `eventId` + `check_results.source_event_id`                       | Postgres                                   |
| Composition projection | `eventId` (process-local set; rebuild from retained log / replay) | In-memory + Kafka replay path              |
