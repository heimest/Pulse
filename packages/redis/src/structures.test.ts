import { expect, test } from "vitest";
import { createMemoryKv } from "./memory-kv.js";
import { createFixedWindowRateLimiter } from "./rate-limit.js";
import { createRedisWorkRegistry } from "./work-registry.js";
import { createRedisProjectionStore } from "./projection-store.js";
import { createLatencyLeaderboard } from "./latency-board.js";

test("string rate limiter uses fixed window INCR+EXPIRE", async () => {
  const kv = createMemoryKv();
  const limiter = createFixedWindowRateLimiter(kv, {
    bucket: "monitors",
    limit: 2,
    windowSeconds: 60,
  });

  expect((await limiter.take("127.0.0.1")).allowed).toBe(true);
  expect((await limiter.take("127.0.0.1")).allowed).toBe(true);
  expect((await limiter.take("127.0.0.1")).allowed).toBe(false);
});

test("hash+set work registry stores monitors and last-check scores", async () => {
  const kv = createMemoryKv();
  const registry = createRedisWorkRegistry(kv);

  await registry.upsert({
    id: "m1",
    name: "Example",
    url: "https://example.com",
    intervalSeconds: 30,
  });
  expect(await registry.list()).toHaveLength(1);
  expect((await registry.get("m1"))?.url).toBe("https://example.com");

  await registry.markChecked("m1", 1_000);
  expect(await registry.dueMonitorIds(2_000)).toEqual(["m1"]);
  expect(await registry.dueMonitorIds(500)).toEqual([]);

  await registry.remove("m1");
  expect(await registry.list()).toHaveLength(0);
});

test("projection store uses hash, set, list, and string freshness", async () => {
  const kv = createMemoryKv();
  const store = createRedisProjectionStore(kv);

  await store.applyMonitorCreated({
    id: "m1",
    name: "Example",
    url: "https://example.com",
    intervalSeconds: 30,
    createdAt: "2026-01-01T00:00:00.000Z",
  });
  await store.applyCheckCompleted({
    id: "c1",
    monitorId: "m1",
    status: "UP",
    httpStatusCode: 200,
    responseTimeMs: 12,
    checkedAt: "2026-01-01T00:01:00.000Z",
    errorMessage: null,
  });

  expect(await store.hasSeenEvents()).toBe(true);
  expect(await store.listMonitors()).toHaveLength(1);
  expect(await store.listChecks("m1")).toHaveLength(1);

  const hydrated = await store.hydrate();
  expect(hydrated.seen).toBe(true);
  expect(hydrated.checksByMonitor.get("m1")).toHaveLength(1);

  await store.applyMonitorDeleted("m1");
  expect(await store.getMonitor("m1")).toBeNull();
});

test("sorted set latency board ranks slowest monitors", async () => {
  const kv = createMemoryKv();
  const board = createLatencyLeaderboard(kv);

  await board.record("fast", 10);
  await board.record("slow", 400);
  await board.record("mid", 80);

  expect(await board.topSlowest(2)).toEqual([
    { monitorId: "slow", latencyMs: 400 },
    { monitorId: "mid", latencyMs: 80 },
  ]);
});
