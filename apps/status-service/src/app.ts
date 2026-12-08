import Fastify from "fastify";
import {
  createStatusProjection,
  STATUS_FIELDS,
  type StatusProjection,
} from "./projection.js";

export interface BuildAppOptions {
  projection?: StatusProjection;
  rabbitmqEnabled?: boolean;
}

export function buildApp(options: BuildAppOptions = {}) {
  const projection = options.projection ?? createStatusProjection();
  const app = Fastify({ logger: true });

  app.get("/health", async () => ({ status: "ok" }));
  app.get("/health/live", async () => ({ status: "ok" }));
  app.get("/health/ready", async () => ({ status: "ok" }));

  app.get("/statuses", async () => ({
    projection: STATUS_FIELDS,
    items: projection.list(),
  }));

  app.get<{ Params: { id: string } }>(
    "/statuses/:id",
    async (request, reply) => {
      const found = projection.get(request.params.id);
      if (!found) {
        return reply.code(404).send({ error: "status not found" });
      }
      return found;
    },
  );

  app.get("/metrics/eda", async () => ({
    service: "status-service",
    mode: options.rabbitmqEnabled ? "rabbitmq" : "idle",
    projection: {
      fields: STATUS_FIELDS,
      ...projection.stats(),
    },
  }));

  return { app, projection };
}
