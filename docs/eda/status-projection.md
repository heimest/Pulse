# Status projection

`status-service` is the event-driven read model that keeps **only** the fields
a status board needs.

## Queue

RabbitMQ topic exchange `pulse.events` (same broker as the rest of Pulse).
Queue `pulse.status.board` is bound to:

- `monitor.created`
- `monitor.deleted`
- `check.completed`

Redis Lists and Kafka are not used for this path. Kafka stays the optional
retained log; Redis is not the integration bus.

## Fields kept

| Field           | Source                                       |
| --------------- | -------------------------------------------- |
| `monitorId`     | `MonitorCreated` / `CheckCompleted`          |
| `name`          | `MonitorCreated` (`""` until that event)     |
| `status`        | `UNKNOWN` at creation, then `CheckCompleted` |
| `lastCheckedAt` | `CheckCompleted.data.checkedAt`              |

## Fields dropped

From the upstream events, the projection ignores:

- `url`
- `intervalSeconds`
- `httpStatusCode`
- `responseTimeMs`
- `errorMessage`

Those stay in Monitor (source of truth) and in the Composition read model.

## Event emitted

When the projected `status` actually changes, Status publishes `StatusChanged`
(`status.changed`) with `monitorId`, `name`, `status`, `previousStatus`,
`changedAt`, and `sourceEventId`. A repeated check with the same status updates
`lastCheckedAt` only and does not emit another event.

`GET /statuses` and `GET /statuses/:id` return that projection. Without
`RABBITMQ_URL` the process stays idle and the board stays empty.
