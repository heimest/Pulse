import { afterEach, beforeEach, expect, test } from "vitest";
import type { FastifyInstance } from "fastify";
import { createMemoryKv, createFixedWindowRateLimiter } from "@pulse/redis";
import { buildApp } from "../src/app.js";
import { createMemoryStore } from "../src/store/memory.js";

let app: FastifyInstance;

beforeEach(() => {
  const limiter = createFixedWindowRateLimiter(createMemoryKv(), {
    bucket: "monitors",
    limit: 1,
    windowSeconds: 60,
  });
  app = buildApp({ store: createMemoryStore(), rateLimiter: limiter });
});

afterEach(async () => {
  await app.close();
});

test("POST /monitors returns 429 when rate limit is exceeded", async () => {
  const payload = {
    name: "Example",
    url: "https://example.com",
    intervalSeconds: 30,
  };

  const first = await app.inject({
    method: "POST",
    url: "/monitors",
    payload,
  });
  expect(first.statusCode).toBe(201);

  const second = await app.inject({
    method: "POST",
    url: "/monitors",
    payload,
  });
  expect(second.statusCode).toBe(429);
  expect(second.json()).toMatchObject({ error: "rate limit exceeded" });
});
