import { expect, test } from "vitest";
import { createProcessedEventSet } from "./idempotence.js";

test("processed event set remembers event ids", async () => {
  const processed = createProcessedEventSet(2);
  expect(await processed.has("a")).toBe(false);
  await processed.add("a");
  expect(await processed.has("a")).toBe(true);
  await processed.add("b");
  await processed.add("c");
  expect(await processed.has("a")).toBe(false);
});
