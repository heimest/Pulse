import { expect, test } from "vitest";
import { createStatusProjection, STATUS_FIELDS } from "../src/projection.js";
import { buildStatusChanged } from "../src/status-event.js";

test("projection keeps only status-board fields", () => {
  const projection = createStatusProjection();
  const created = projection.applyMonitorCreated({
    monitorId: "m1",
    name: "Example",
  });

  expect(created?.previousStatus).toBeNull();
  expect(Object.keys(created!.card).sort()).toEqual([...STATUS_FIELDS].sort());
  expect(created?.card).toEqual({
    monitorId: "m1",
    name: "Example",
    status: "UNKNOWN",
    lastCheckedAt: null,
  });

  const same = projection.applyCheckCompleted({
    monitorId: "m1",
    status: "UNKNOWN",
    checkedAt: "2026-03-01T10:00:00.000Z",
  });
  expect(same).toBeNull();

  const down = projection.applyCheckCompleted({
    monitorId: "m1",
    status: "DOWN",
    checkedAt: "2026-03-01T10:01:00.000Z",
  });
  expect(down?.previousStatus).toBe("UNKNOWN");
  expect(down?.card).toEqual({
    monitorId: "m1",
    name: "Example",
    status: "DOWN",
    lastCheckedAt: "2026-03-01T10:01:00.000Z",
  });
  expect(projection.get("m1")).not.toHaveProperty("url");
  expect(projection.get("m1")).not.toHaveProperty("httpStatusCode");
  expect(projection.get("m1")).not.toHaveProperty("responseTimeMs");
  expect(projection.get("m1")).not.toHaveProperty("errorMessage");

  expect(projection.applyMonitorDeleted("m1")).toBe(true);
  expect(projection.list()).toEqual([]);
});

test("StatusChanged carries the projected fields and the source event", () => {
  const built = buildStatusChanged({
    card: {
      monitorId: "m1",
      name: "Example",
      status: "UP",
      lastCheckedAt: "2026-03-01T10:02:00.000Z",
    },
    previousStatus: "DOWN",
    sourceEventId: "source-1",
    correlationId: "corr-1",
    changedAt: "2026-03-01T10:02:00.000Z",
  });

  expect(built.routingKey).toBe("status.changed");
  expect(built.payload.type).toBe("StatusChanged");
  expect(built.payload.data).toEqual({
    monitorId: "m1",
    name: "Example",
    status: "UP",
    previousStatus: "DOWN",
    changedAt: "2026-03-01T10:02:00.000Z",
    sourceEventId: "source-1",
  });
  expect(built.payload.data).not.toHaveProperty("url");
  expect(built.payload.data).not.toHaveProperty("responseTimeMs");
});
