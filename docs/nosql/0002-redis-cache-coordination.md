# ADR 0002 — Redis for NoSQL cache and coordination

## Status

Accepted

## Context

ADR 0001 adopted RabbitMQ as Pulse’s integration-event broker and explicitly
skipped Redis Lists as a message transport. The NoSQL course still expects
students to practice Redis **data structures** (String, Hash, Set, Sorted Set,
List), TTL, and persistence choices (AOF/RDB).

Pulse therefore needs Redis beside Postgres (source of truth / outbox) and
RabbitMQ (live EDA), not instead of them.

## Decision

Add **Redis** as an optional shared ephemeral store gated by `REDIS_URL`.

| Structure  | Pulse use                                                    | Course intent                             |
| ---------- | ------------------------------------------------------------ | ----------------------------------------- |
| String     | Fixed-window rate limits (`INCR` + `EXPIRE`)                 | Counters + TTL                            |
| Hash       | Checker monitor documents / Composition projection docs      | Object fields                             |
| Set        | Active monitor id indexes                                    | Membership                                |
| Sorted Set | Last-check timestamps + latency leaderboard                  | Ranking / deadlines                       |
| List       | Recent checks ring buffer in Composition (`LPUSH` + `LTRIM`) | Ordered collection — **not** an event bus |

Reaffirm ADR 0001: **do not** publish or consume integration events via Redis
Lists. RabbitMQ keeps confirms, retry TTL queues, DLQ, and fan-out bindings.

When `REDIS_URL` is unset, services keep in-memory behaviour so local demos and
tests stay broker/Redis-free.

Compose and Kubernetes run Redis with AOF enabled and a bounded `maxmemory`
policy suitable for cache/coordination keys (queues are not stored here).

## Consequences

- New package `@pulse/redis` encapsulates connection + structure helpers.
- Monitor rate-limits create/saga endpoints when Redis is configured.
- Checker can share its work registry across replicas via Hash/Set/ZSet.
- Composition dual-writes its CQRS projection into Redis for hydrate/share.
- Docs under `docs/nosql/` map structures to access patterns; EDA docs stay
  under `docs/eda/`.
