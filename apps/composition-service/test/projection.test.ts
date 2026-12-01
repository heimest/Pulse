import { expect, test } from "vitest";
import { createLocalProjection } from "../src/projection.js";

test("projection tracks lifecycle and check facts", () => {
  const projection = createLocalProjection();
  expect(projection.freshness()).toBe("empty");

  projection.applyMonitorCreated({
    id: "m1",
    name: "Example",
    url: "https://example.com",
    intervalSeconds: 30,
    createdAt: "2026-01-01T00:00:00.000Z",
  });
  expect(projection.freshness()).toBe("ready");
  expect(projection.listMonitors()).toHaveLength(1);

  projection.applyCheckCompleted({
    id: "c1",
    monitorId: "m1",
    status: "UP",
    httpStatusCode: 200,
    responseTimeMs: 10,
    checkedAt: "2026-01-01T00:01:00.000Z",
    errorMessage: null,
  });
  expect(projection.listChecks("m1")).toHaveLength(1);

  projection.applyMonitorDeleted("m1");
  expect(projection.getMonitor("m1")).toBeNull();
});
