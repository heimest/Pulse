# ADR 0001 — RabbitMQ-first event path for Pulse

## Status

Accepted

## Context

Pulse integrates Monitor, Checker, and Composition mainly through synchronous
REST and gRPC. The Checker also polls Monitor on a timer. The Event-Driven
Architecture course uses Redis Lists as a pedagogical baseline and RabbitMQ as
the primary broker. Pulse has no Redis Lists path today.

## Decision

Adopt **RabbitMQ** as the primary message broker for Pulse integration events.

Keep HTTP and gRPC for interactions that need an immediate answer (create
monitor, on-demand check, GraphQL/UI reads while the projection is empty).

Skip a Redis Lists transport in Pulse. The course baseline remains available in
the rental case study; Pulse applies the same delivery concepts on RabbitMQ
(delayed retry, DLQ, confirms, outbox, idempotence).

Optional Kafka dual-publish (`KAFKA_BROKERS` / Compose profile `kafka`) supports
retained-log replay comparisons without replacing the live queue path.

Redis may still be introduced for NoSQL cache/coordination (see
`docs/nosql/0002-redis-cache-coordination.md`). That path must not use Redis
Lists as the integration-event transport.

## Consequences

- Compose and Kubernetes gain RabbitMQ; docs live under `docs/eda/`.
- Integration events are versioned contracts under `packages/contracts`.
- Monitor and Checker publish through a transactional Postgres outbox + relay.
- Consumers acknowledge after a local business commit and stay idempotent.
- Composition builds a local projection from events (CQRS light) with REST
  fallback while empty/partial.
- Polling remains available when `RABBITMQ_URL` is unset so existing demos keep
  working.
- Redis, when present, stays beside RabbitMQ (rate limits, shared ephemeral
  state, structure practice) and never replaces the broker.
