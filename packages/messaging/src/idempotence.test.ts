import { test, expect } from "vitest";
import { createProcessedEventSet } from "./idempotence.js";

test("remembers processed event ids and evicts oldest when full", () => {
  const set = createProcessedEventSet(2);
  set.add("a");
  set.add("b");
  expect(set.has("a")).toBe(true);
  set.add("c");
  expect(set.has("a")).toBe(false);
  expect(set.has("b")).toBe(true);
  expect(set.has("c")).toBe(true);
});
