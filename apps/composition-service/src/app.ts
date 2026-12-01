import Fastify from "fastify";
import mercurius from "mercurius";
import { createMonitorApi } from "./monitor-api.js";
import { createLocalProjection } from "./projection.js";
import { createReadModel } from "./read-model.js";
import { createResolvers } from "./resolvers.js";
import { typeDefs } from "./schema.js";

export interface BuildAppOptions {
  monitorServiceUrl?: string;
  projection?: ReturnType<typeof createLocalProjection>;
  redisEnabled?: boolean;
}

export function buildApp(options: BuildAppOptions = {}) {
  const monitorServiceUrl =
    options.monitorServiceUrl ??
    process.env.MONITOR_SERVICE_URL ??
    "http://127.0.0.1:3000";
  const api = createMonitorApi(monitorServiceUrl);
  const projection = options.projection ?? createLocalProjection();
  const readModel = createReadModel(api, projection);
  const app = Fastify({ logger: true });

  app.get("/health", async () => ({ status: "ok" }));
  app.get("/health/live", async () => ({ status: "ok" }));
  app.get("/health/ready", async () => ({ status: "ok" }));
  app.get("/metrics/eda", async () => ({
    service: "composition-service",
    projection: {
      freshness: projection.freshness(),
      ...projection.stats(),
      redisMirror: Boolean(options.redisEnabled),
    },
  }));

  app.register(mercurius, {
    schema: typeDefs,
    resolvers: createResolvers(readModel),
    graphiql: true,
    path: "/graphql",
  });

  return { app, projection };
}
