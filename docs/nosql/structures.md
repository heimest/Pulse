# Redis structures in Pulse

Access-pattern → structure mapping for the NoSQL Redis modules, applied to
Pulse domain keys under `pulse:v1:`.

| Access pattern           | Structure  | Key examples                                                         | Notes                                   |
| ------------------------ | ---------- | -------------------------------------------------------------------- | --------------------------------------- |
| Counter with expiry      | String     | `pulse:v1:ratelimit:monitors:{ip}`                                   | `INCR` + `EXPIRE` fixed window          |
| Document fields          | Hash       | `pulse:v1:checker:monitor:{id}`, `pulse:v1:composition:monitor:{id}` | Independent field updates               |
| Membership / index       | Set        | `pulse:v1:checker:monitors`, `pulse:v1:composition:monitors`         | Id sets, no order                       |
| Score ranking / due work | Sorted Set | `pulse:v1:checker:last-check`, `pulse:v1:stats:latency-ms`           | Score = epoch ms or latency             |
| Recent ordered buffer    | List       | `pulse:v1:composition:checks:{id}`                                   | `LPUSH` + `LTRIM` — data, not messaging |
| Freshness flag           | String     | `pulse:v1:composition:meta:seen`                                     | Simple presence marker                  |

## What Redis is not in Pulse

- Not the Monitor/Checker/Composition **event bus** (RabbitMQ + outbox).
- Not the durable idempotence store for business commits (Postgres
  `processed_events`).
- Not a retained event log (optional Kafka profile covers that comparison).

## Persistence

Compose Redis starts with `--appendonly yes`. AOF helps recover keys after
restart; eviction (`allkeys-lru`) can still drop cache/coordination data under
memory pressure. Treat Redis as rebuildable state fed by events/API, not as
system of record.
