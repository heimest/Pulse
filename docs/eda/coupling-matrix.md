# Pulse coupling matrix (before event-driven path)

| Interaction                               | Temporal | Destination | Contract     | Data                           | Notes                             |
| ----------------------------------------- | -------- | ----------- | ------------ | ------------------------------ | --------------------------------- |
| UI / Composition → Monitor REST           | Yes      | Yes         | REST JSON    | Read model via API             | Legitimate sync for queries       |
| Checker → Monitor `GET /monitors` (poll)  | Yes      | Yes         | REST JSON    | Relies on Monitor availability | Primary EDA target to relax       |
| Checker → Monitor `POST .../checks`       | Yes      | Yes         | REST JSON    | Writes into Monitor store      | Can become `CheckCompleted` event |
| Monitor → Checker gRPC (saga / on-demand) | Yes      | Yes         | Protobuf     | None shared                    | Keep for immediate check          |
| Monitor Postgres ownership                | No       | No          | SQL internal | Monitor owns monitors/checks   | Remains authoritative write model |

## Target split

**Stay synchronous**

- Create / delete / get monitors
- Saga and gRPC check-once
- GraphQL composition reads (until a local projection exists)

**Move toward events**

- Monitor lifecycle facts (`MonitorCreated`, `MonitorDeleted`)
- Check work and results (`CheckRequested`, `CheckCompleted`)
- Downstream fan-out without Checker polling Monitor
