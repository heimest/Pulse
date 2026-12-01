import { expect, test } from "vitest";
import { createWorkRegistry } from "../src/work-registry.js";

test("registry upserts and removes monitors", () => {
  const registry = createWorkRegistry();
  registry.upsert({
    id: "m1",
    name: "Example",
    url: "https://example.com",
    intervalSeconds: 30,
  });

  expect(registry.list()).toHaveLength(1);
  expect(registry.get("m1")?.url).toBe("https://example.com");

  registry.remove("m1");
  expect(registry.list()).toHaveLength(0);
});
