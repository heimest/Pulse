import Fastify from "fastify";
import type { CheckRunner } from "./runner.js";

export interface CheckerDependencies {
  runner?: CheckRunner;
  /** When omitted, the process is treated as ready. */
  ready?: () => boolean;
}

export function buildApp(deps: CheckerDependencies = {}) {
  const app = Fastify({ logger: true });

  app.get("/health", async () => ({ status: "ok" }));
  app.get("/health/live", async () => ({ status: "ok" }));
  app.get("/health/ready", async (_request, reply) => {
    if (deps.ready && !deps.ready()) {
      return reply.code(503).send({ status: "not_ready" });
    }
    return { status: "ok" };
  });

  app.post("/checks/run", async (_request, reply) => {
    if (!deps.runner) {
      return reply
        .code(503)
        .send({ error: "checker runner is not configured" });
    }
    const completed = await deps.runner.runOnce();
    return { completed };
  });

  return app;
}
