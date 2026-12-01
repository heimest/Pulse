# EDA ops: correlation, metrics, security, and DLQ runbook

## Service objective (example)

**Objective:** 99% of accepted `MonitorCreated` facts yield a Checker local
registration within 10 seconds over 30 days.

**Signals:** Monitor outbox `created_at` → Checker log `monitor registered from
event` (same `eventId` / `correlationId`). Broker uptime alone is not enough.

## Correlation

HTTP entry points carry or generate `x-correlation-id`. Monitor writes it into
the outbox envelope. Relays copy it into RabbitMQ (and optional Kafka) headers.
Checker / Composition logs keep `eventId`, `correlationId`, and `monitorId`.

Useful fields: request correlation id, event id, event type/version, aggregate
id, consumer name, attempt count.

## Metrics endpoints

- `GET /metrics/eda` on Monitor — unpublished outbox count + oldest age
- `GET /metrics/eda` on Checker — checker outbox backlog
- `GET /metrics/eda` on Composition — projection freshness and sizes

Also watch RabbitMQ queue depth, retries (`x-attempt`), and DLQ counts
(`http://localhost:15672`, guest/guest locally).

```bash
docker compose exec rabbitmq rabbitmqctl list_queues name messages consumers
```

```sql
SELECT producer, COUNT(*) AS unpublished, MIN(created_at) AS oldest
FROM outbox_events
WHERE published_at IS NULL
GROUP BY producer;
```

## Alerts (suggested)

| Signal           | Alert idea                             |
| ---------------- | -------------------------------------- |
| Outbox age       | oldest unpublished > 30s               |
| Work queue depth | sustained growth                       |
| Retry rate       | rising `x-attempt`                     |
| DLQ count        | any new message                        |
| Checker mode     | unexpected `poll` when broker expected |

## Broker permission matrix

| Identity                | Publish                            | Consume                         | Configure / DLQ inspect |
| ----------------------- | ---------------------------------- | ------------------------------- | ----------------------- |
| `monitor-publisher`     | `pulse.events`                     | `pulse.monitor.results`         | no                      |
| `checker-worker`        | `pulse.events` (`check.completed`) | `pulse.checker.work` (+ retry)  | no                      |
| `composition-projector` | none                               | `pulse.composition.projections` | no                      |
| `platform-operator`     | replay only via change control     | DLQ read                        | yes (audit)             |

Do not reuse Compose `guest` outside local demos. Prefer TLS and per-service
users/vhosts in shared environments.

## Sensitive payloads

Events carry monitor URLs and names. Treat DLQ, management UI, and logs as
copies of business data: least privilege, retention limits, and no secrets in
envelopes. Mask URLs with credentials if ever present (Pulse rejects credential
leakage by accepting only http(s) monitor URLs without embedding secrets).

## DLQ runbook

Queues: `pulse.checker.work.dlq`, `pulse.monitor.results.dlq`,
`pulse.composition.projections.dlq`.

1. **Detect** — DLQ depth / alert
2. **Inspect** — payload, `x-death-reason`, `x-attempt`, `eventId`
3. **Decide** — repair code/data, replay, or discard
4. **Abort** — stop replay if idempotence is unproven or payload is obsolete
5. **Audit** — record operator, reason, event ids, outcome

### Replay

Prefer the normal idempotent consumer path. Keep the original `eventId` when the
consumer store is durable; use a new id only when the first attempt left an
ambiguous partial effect that cannot be reconciled.
