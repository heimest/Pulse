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
monitor, on-demand check, GraphQL/UI reads).

Skip a Redis Lists transport in Pulse. The course baseline remains available in
the rental case study; Pulse applies the same delivery concepts on RabbitMQ.

## Consequences

- Compose and local docs gain a RabbitMQ service.
- Integration events are versioned contracts under `packages/contracts`.
- Publication uses a transactional outbox in Postgres when Monitor persists
  state.
- Consumers acknowledge after a local business commit and stay idempotent.
- Polling remains available when `RABBITMQ_URL` is unset so existing demos and
  CI smoke keep working.
