# Optional Kafka retained-log path

Kafka is **outside** the one-day RabbitMQ core. Pulse can dual-publish the same
integration envelopes when `KAFKA_BROKERS` is set.

## Topic design

| Setting    | Value                                      |
| ---------- | ------------------------------------------ |
| Topic      | `pulse.events`                             |
| Partitions | 3                                          |
| Key        | `monitorId` (ordering per monitor)         |
| Retention  | 7 days (`retention.ms`)                    |
| Producer   | Monitor / Checker outbox relays (optional) |

Consumer groups (design):

- `pulse-checker` — optional rebuild / audit (RabbitMQ remains live work path)
- `pulse-composition-replay` — rebuild Composition projection from retained log

## Ordering

Two monitors with different keys may be processed in parallel across partitions.
Checks for one `monitorId` share a key and preserve per-monitor order in the
partition.

## Offset commit timing

Commit offsets **after** the local projection / DB transaction succeeds. A crash
before commit re-reads records; idempotence on `eventId` keeps one effect.

## Replay / projection rebuild

1. Stop or fence the live projection consumer.
2. Reset the consumer group to earliest (or a snapshot offset).
3. Rebuild local state idempotently from retained records.
4. Validate counts / sample monitors.
5. Cut traffic back to the live consumer.

## RabbitMQ versus Kafka

| Concern             | RabbitMQ (Pulse primary)                          | Kafka (optional)                |
| ------------------- | ------------------------------------------------- | ------------------------------- |
| Work distribution   | Competing consumers on a queue                    | Consumer groups + partitions    |
| Retention after ack | Message gone from queue                           | Retained for replay window      |
| Fan-out             | Exchange bindings per queue                       | Multiple groups read same topic |
| Ordering            | Per-queue; avoid multi-active reorder assumptions | Per partition / key             |
| Ops fit             | Task queues, DLQ workflows                        | Rebuildable projections, audit  |

**Decision:** keep RabbitMQ for live Checker/Monitor work queues; enable Kafka
dual-publish when retained replay or cross-team audit is required.
