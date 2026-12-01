# RabbitMQ topology for Pulse

## Exchange

| Name           | Type  | Durable |
| -------------- | ----- | ------- |
| `pulse.events` | topic | yes     |

## Routing keys

| Event            | Routing key       |
| ---------------- | ----------------- |
| `MonitorCreated` | `monitor.created` |
| `MonitorDeleted` | `monitor.deleted` |
| `CheckRequested` | `check.requested` |
| `CheckCompleted` | `check.completed` |

## Queues

| Queue                   | Binding key                                             | Consumer | DLQ                         |
| ----------------------- | ------------------------------------------------------- | -------- | --------------------------- |
| `pulse.checker.work`    | `monitor.created`, `monitor.deleted`, `check.requested` | Checker  | `pulse.checker.work.dlq`    |
| `pulse.monitor.results` | `check.completed`                                       | Monitor  | `pulse.monitor.results.dlq` |

Dead-letter exchanges use the default direct DLX binding with the DLQ name as
routing key. Messages land in a DLQ after the consumer rejects them as
permanent failures or after retry exhaustion.
