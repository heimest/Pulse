# Pulse coupling matrix

## Before the event-driven path

| Interaction                               | Temporal | Destination | Contract     | Data                           | Notes                                            |
| ----------------------------------------- | -------- | ----------- | ------------ | ------------------------------ | ------------------------------------------------ |
| UI / Composition → Monitor REST           | Yes      | Yes         | REST JSON    | Read model via API             | Legitimate sync for queries                      |
| Checker → Monitor `GET /monitors` (poll)  | Yes      | Yes         | REST JSON    | Relies on Monitor availability | Relaxed when RabbitMQ is on                      |
| Checker → Monitor `POST .../checks`       | Yes      | Yes         | REST JSON    | Writes into Monitor store      | Replaced by `CheckCompleted` when RabbitMQ is on |
| Monitor → Checker gRPC (saga / on-demand) | Yes      | Yes         | Protobuf     | None shared                    | Keep for immediate check                         |
| Monitor Postgres ownership                | No       | No          | SQL internal | Monitor owns monitors/checks   | Remains authoritative write model                |

## After (target in this branch)

| Interaction                            | Style            | Notes                                                  |
| -------------------------------------- | ---------------- | ------------------------------------------------------ |
| Monitor lifecycle → Checker            | Async events     | Outbox → `pulse.events` → `pulse.checker.work`         |
| Checker results → Monitor              | Async events     | Checker outbox → `check.completed` → Monitor consumer  |
| Facts → Composition                    | Async projection | `pulse.composition.projections` local read model       |
| Facts → Status                         | Async projection | `pulse.status.board` keeps only id, name, status, time |
| Status → bus                           | Async event      | `status.changed` when that projected status flips      |
| Create / get / saga / GraphQL fallback | Sync             | Immediate answers stay HTTP/gRPC                       |
| Optional Kafka dual-publish            | Retained log     | Same envelopes when `KAFKA_BROKERS` is set             |
