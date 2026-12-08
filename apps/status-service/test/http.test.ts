import { afterEach, expect, test } from "vitest";
import type { FastifyInstance } from "fastify";
import { buildApp } from "../src/app.js";
import { createStatusProjection } from "../src/projection.js";

let app: FastifyInstance;

afterEach(async () => {
  await app?.close();
});

test("GET /statuses returns the projected cards only", async () => {
  const projection = createStatusProjection();
  projection.applyMonitorCreated({ monitorId: "m1", name: "Example" });
  projection.applyCheckCompleted({
    monitorId: "m1",
    status: "UP",
    checkedAt: "2026-03-01T10:00:00.000Z",
  });
  app = buildApp({ projection }).app;

  const listed = await app.inject({ method: "GET", url: "/statuses" });
  expect(listed.statusCode).toBe(200);
  expect(listed.json()).toEqual({
    projection: ["monitorId", "name", "status", "lastCheckedAt"],
    items: [
      {
        monitorId: "m1",
        name: "Example",
        status: "UP",
        lastCheckedAt: "2026-03-01T10:00:00.000Z",
      },
    ],
  });

  const one = await app.inject({ method: "GET", url: "/statuses/m1" });
  expect(one.statusCode).toBe(200);
  expect(Object.keys(one.json()).sort()).toEqual(
    ["lastCheckedAt", "monitorId", "name", "status"].sort(),
  );

  const missing = await app.inject({ method: "GET", url: "/statuses/missing" });
  expect(missing.statusCode).toBe(404);
});
