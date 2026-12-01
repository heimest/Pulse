import { expect, test } from "vitest";
import { createMemoryOutboxStore } from "@pulse/outbox";
import { createMemoryStore } from "../src/store/memory.js";

test("create and delete enqueue unpublished outbox events", async () => {
  const outbox = createMemoryOutboxStore();
  const store = createMemoryStore(outbox);

  const monitor = await store.createMonitor(
    {
      name: "Example",
      url: "https://example.com",
    },
    { correlationId: "corr-1" },
  );

  let pending = await outbox.claimUnpublished(10);
  expect(pending).toHaveLength(1);
  expect(pending[0]).toMatchObject({
    eventType: "MonitorCreated",
    routingKey: "monitor.created",
    aggregateId: monitor.id,
    eventVersion: 1,
  });
  expect(pending[0]?.payload).toMatchObject({
    type: "MonitorCreated",
    version: 1,
    correlationId: "corr-1",
    data: {
      monitorId: monitor.id,
      name: "Example",
      url: "https://example.com",
    },
  });

  await outbox.markPublished([pending[0]!.id]);
  pending = await outbox.claimUnpublished(10);
  expect(pending).toHaveLength(0);

  await store.deleteMonitor(monitor.id);
  pending = await outbox.claimUnpublished(10);
  expect(pending).toHaveLength(1);
  expect(pending[0]).toMatchObject({
    eventType: "MonitorDeleted",
    routingKey: "monitor.deleted",
    aggregateId: monitor.id,
  });

  await store.close();
});
