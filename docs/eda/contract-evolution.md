# Contract compatibility and V1 → V2

Pulse integration events use JSON Schema with `additionalProperties: false`.
Additive fields are **not** silently compatible for strict validators.

## Current V1 events

- `MonitorCreated` v1
- `MonitorDeleted` v1
- `CheckRequested` v1
- `CheckCompleted` v1
- `StatusChanged` v1 (projected availability: id, name, status, previous status)

Examples live under `packages/contracts/events/examples/`.

## Proposed `MonitorCreated` V2

V2 adds required `data.owner` (team owning the monitor). Schema:
`schemas/monitor-created.v2.json`. Example: `examples/monitor-created.v2.json`.

### Compatibility matrix

| Producer \ Consumer | V1 consumer                                      | V2 consumer                              |
| ------------------- | ------------------------------------------------ | ---------------------------------------- |
| V1 producer         | OK                                               | Fail (missing `owner`) unless translator |
| V2 producer         | Fail (unknown/required mismatch under strict V1) | OK                                       |

### Migration policy

1. Publish V2 schema + examples; keep V1 readable.
2. Deploy consumers that accept **both** versions (or a translator).
3. Dual-publish or switch producers to V2 behind a flag.
4. Compatibility tests for each producer/consumer pair.
5. Retire V1 only after runtime evidence shows no V1 consumers remain
   (queue metrics / consumer config inventory).

Pulse runtime still emits **V1** today. V2 is the controlled evolution design
required by the course module on contracts.
