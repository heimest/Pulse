import { expect, test } from "vitest";
import { createWorkRegistry } from "../src/work-registry.js";

test("registry upserts and removes monitors", async () => {
  const registry = createWorkRegistry();
  await registry.upsert({
    id: "m1",
    name: "Example",
    url: "https://example.com",
    intervalSeconds: 30,
  });

  expect(await registry.list()).toHaveLength(1);
  expect((await registry.get("m1"))?.url).toBe("https://example.com");

  await registry.remove("m1");
  expect(await registry.list()).toHaveLength(0);
});
