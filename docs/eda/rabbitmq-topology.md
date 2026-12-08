# RabbitMQ topology for Pulse

## Exchange

| Name               | Type   | Durable |
| ------------------ | ------ | ------- |
| `pulse.events`     | topic  | yes     |
| `pulse.events.dlx` | direct | yes     |

## Routing keys

| Event            | Routing key       |
| ---------------- | ----------------- |
| `MonitorCreated` | `monitor.created` |
| `MonitorDeleted` | `monitor.deleted` |
| `CheckRequested` | `check.requested` |
| `CheckCompleted` | `check.completed` |
| `StatusChanged`  | `status.changed`  |

## Queues

| Queue                           | Binding keys                                            | Consumer    | Retry (TTL 5s)                        | DLQ                                 |
| ------------------------------- | ------------------------------------------------------- | ----------- | ------------------------------------- | ----------------------------------- |
| `pulse.checker.work`            | `monitor.created`, `monitor.deleted`, `check.requested` | Checker     | `pulse.checker.work.retry`            | `pulse.checker.work.dlq`            |
| `pulse.monitor.results`         | `check.completed`                                       | Monitor     | `pulse.monitor.results.retry`         | `pulse.monitor.results.dlq`         |
| `pulse.composition.projections` | `monitor.created`, `monitor.deleted`, `check.completed` | Composition | `pulse.composition.projections.retry` | `pulse.composition.projections.dlq` |
| `pulse.status.board`            | `monitor.created`, `monitor.deleted`, `check.completed` | Status      | `pulse.status.board.retry`            | `pulse.status.board.dlq`            |

`status.changed` is published by Status on the same exchange when the projected
availability changes. No queue is bound to it yet: a later alerter can subscribe
without changing producers.

## Retry policy

Transient failures route to the paired retry queue with `x-message-ttl=5000`.
When the TTL expires, RabbitMQ dead-letters the message back to the work queue.
Headers keep `x-attempt`, `x-retry-reason`, and `x-source-queue`.

Permanent failures publish a diagnostic copy to the DLQ with `x-death-reason`
and `x-failed-at`, then acknowledge the original work message.

## Naming and ownership

- Exchange and queue names are owned by the Pulse platform contracts package.
- Producers publish only to `pulse.events` with documented routing keys.
- Each logical consumer owns one durable work queue (competing consumers share it).
- Retirement: unbind, drain, then delete after consumers no longer declare the name.
