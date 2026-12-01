# Architecture scorecard (Pulse EDA path)

| Quality      | Evidence in this repository                                                                                   |
| ------------ | ------------------------------------------------------------------------------------------------------------- |
| Reliability  | `guarantee-matrix.md`, delayed retry + DLQ, outbox + confirms, durable `processed_events` / `source_event_id` |
| Evolvability | Versioned JSON Schemas, `contract-evolution.md` V1/V2 matrix, routing owned by contracts                      |
| Security     | Permission matrix in `ops-runbook.md`, least-privilege note, sensitive payload guidance                       |
| Operability  | `/metrics/eda`, DLQ runbook, correlation headers, Compose management UI                                       |
| Learnability | ADR, coupling matrix, topology, outbox, Kafka comparison docs under `docs/eda/`                               |

## Highest-risk unproven claim without ops rehearsal

End-to-end latency SLO under failure injection (broker pause, poison message,
outbox relay crash). Mitigate with `scripts/eda-smoke.sh` and the failure matrix
before claiming production readiness.
