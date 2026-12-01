import { expect, test } from "vitest";
import { createMemoryStore } from "../src/store/memory.js";

test("create and delete enqueue unpublished outbox events", async () => {
  const store = createMemoryStore();

  const monitor = await store.createMonitor(
    {
      name: "Example",
      url: "https://example.com",
    },
    { correlationId: "corr-1" },
  );

  let pending = await store.listUnpublishedOutbox(10);
  expect(pending).toHaveLength(1);
  expect(pending[0]).toMatchObject({
    eventType: "MonitorCreated",
    routingKey: "monitor.created",
    aggregateId: monitor.id,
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

  await store.markOutboxPublished([pending[0]!.id]);
  pending = await store.listUnpublishedOutbox(10);
  expect(pending).toHaveLength(0);

  await store.deleteMonitor(monitor.id);
  pending = await store.listUnpublishedOutbox(10);
  expect(pending).toHaveLength(1);
  expect(pending[0]).toMatchObject({
    eventType: "MonitorDeleted",
    routingKey: "monitor.deleted",
    aggregateId: monitor.id,
  });

  await store.close();
});
