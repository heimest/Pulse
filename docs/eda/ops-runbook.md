# EDA ops: correlation, metrics, and DLQ runbook

## Correlation

HTTP entry points should carry `x-correlation-id` (or generate one). Monitor
writes that value into the outbox envelope as `correlationId`. The outbox relay
copies it into RabbitMQ message headers so Checker logs and `CheckCompleted`
events can keep the same trail.

Look for:

- HTTP access logs on Monitor / Composition
- Outbox relay logs (`eventId`, `aggregateId`)
- Checker worker logs (`monitorId`, `eventId`)
- Stored check rows linked by `monitorId` and timestamp

## Metrics to watch

| Signal                        | Healthy signal                      | Alert idea                    |
| ----------------------------- | ----------------------------------- | ----------------------------- |
| Outbox unpublished age        | Rows published within a few seconds | Age > 30s or backlog growing  |
| `pulse.checker.work` depth    | Near zero outside check bursts      | Sustained depth growth        |
| `pulse.monitor.results` depth | Near zero                           | Sustained depth growth        |
| `x-attempt` retries           | Occasional transient retries only   | Rising retry rate             |
| DLQ message count             | Empty                               | Any new DLQ message           |
| Checker mode                  | `rabbitmq` when broker configured   | Unexpected fallback to `poll` |

Compose management UI: `http://localhost:15672` (guest/guest locally).

Useful RabbitMQ checks:

```bash
docker compose exec rabbitmq rabbitmqctl list_queues name messages consumers
docker compose exec rabbitmq rabbitmqctl list_queues name messages_ready messages_unacknowledged
```

Outbox backlog (Postgres):

```sql
SELECT COUNT(*) AS unpublished,
       MIN(created_at) AS oldest
FROM outbox_events
WHERE published_at IS NULL;
```

## DLQ runbook

Queues:

- `pulse.checker.work.dlq`
- `pulse.monitor.results.dlq`

### 1. Inspect

```bash
docker compose exec rabbitmq rabbitmqctl list_queues name messages
# Then use the management UI to peek at payload, headers, and x-attempt.
```

Capture `eventId`, `eventType`, `aggregateId`, and the failure context from
service logs before changing anything.

### 2. Repair

Fix the consumer bug or data issue that made the message permanently fail
(unknown monitor, invalid payload, downstream store error). Redeploy or restart
the fixed consumer.

### 3. Replay

Publish a corrected copy to the live exchange/routing key, or move the DLQ
message back to the work queue only after the fix is live. Prefer a new
`eventId` when the business effect must not collide with a half-applied first
attempt; keep the original `eventId` when the consumer is proven idempotent.

### 4. Discard

If the event is obsolete (monitor already deleted, duplicate business fact),
acknowledge/purge the DLQ message and document why in the incident note.

## Broker permissions (prod note)

Split credentials:

- Monitor publisher / outbox relay: write to `pulse.events`, read outbox DB
- Checker consumer: consume `pulse.checker.work`, publish `check.completed`
- Monitor results consumer: consume `pulse.monitor.results`

Do not reuse the local `guest` user outside Compose.
