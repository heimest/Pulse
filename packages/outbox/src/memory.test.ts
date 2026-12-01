import { expect, test } from "vitest";
import { createMemoryOutboxStore } from "./memory.js";

test("memory outbox claims, publishes, and records failures", async () => {
  const store = createMemoryOutboxStore();
  await store.enqueue({
    id: "11111111-1111-1111-1111-111111111111",
    aggregateType: "monitor",
    aggregateId: "m1",
    eventType: "MonitorCreated",
    eventVersion: 1,
    routingKey: "monitor.created",
    payload: { type: "MonitorCreated" },
    createdAt: new Date().toISOString(),
  });

  const claimed = await store.claimUnpublished(10);
  expect(claimed).toHaveLength(1);
  expect(claimed[0]?.attempts).toBe(1);

  await store.markFailed(claimed[0]!.id, "broker down");
  const again = await store.claimUnpublished(10);
  expect(again[0]?.lastError).toBe("broker down");
  expect(again[0]?.attempts).toBe(2);

  await store.markPublished([again[0]!.id]);
  expect(await store.claimUnpublished(10)).toHaveLength(0);
  expect(await store.stats()).toEqual({
    unpublished: 0,
    oldestCreatedAt: null,
  });
});
