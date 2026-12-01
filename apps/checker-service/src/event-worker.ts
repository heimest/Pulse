import {
  connectMessaging,
  consumeJson,
  createDurableProcessedEventStore,
  createProcessedEventSet,
  PULSE_QUEUES,
  type MessagingConnection,
  type ProcessedEventStore,
} from "@pulse/messaging";
import type { OutboxStore } from "@pulse/outbox";
import type { Pool } from "pg";
import {
  createLatencyLeaderboard,
  connectRedis,
  type LatencyLeaderboard,
  type PulseRedis,
} from "@pulse/redis";
import {
  createOutboxResultPublisher,
  type ResultPublisher,
} from "./result-publisher.js";
import { createCheckRunner, type CheckRunner } from "./runner.js";
import type { HttpChecker, Monitor, MonitorClient } from "./types.js";
import {
  createRedisBackedWorkRegistry,
  createWorkRegistry,
  type WorkRegistry,
} from "./work-registry.js";

type WorkerLog = {
  info: (obj: unknown, msg?: string) => void;
  error: (obj: unknown, msg?: string) => void;
  warn: (obj: unknown, msg?: string) => void;
};

export interface EventWorker {
  registry: WorkRegistry;
  runner: CheckRunner;
  start(): Promise<void>;
  stop(): Promise<void>;
}

interface Envelope {
  eventId?: string;
  type?: string;
  correlationId?: string;
  data?: Record<string, unknown>;
}

function asMonitor(data: Record<string, unknown> | undefined): Monitor | null {
  if (!data) {
    return null;
  }
  const id = data.monitorId;
  const name = data.name;
  const url = data.url;
  const intervalSeconds = data.intervalSeconds;
  if (
    typeof id !== "string" ||
    typeof name !== "string" ||
    typeof url !== "string" ||
    typeof intervalSeconds !== "number"
  ) {
    return null;
  }
  return { id, name, url, intervalSeconds };
}

export function createEventWorker(
  rabbitmqUrl: string,
  httpChecker: HttpChecker,
  log: WorkerLog,
  pollIntervalMs: number,
  outbox: OutboxStore,
  pool?: Pool,
  redisUrl?: string,
): EventWorker {
  let registry: WorkRegistry = createWorkRegistry();
  let processed: ProcessedEventStore = createProcessedEventSet();
  let messaging: MessagingConnection | undefined;
  let publisher: ResultPublisher | undefined;
  let runner: CheckRunner | undefined;
  let redis: PulseRedis | undefined;
  let latencyBoard: LatencyLeaderboard | undefined;

  const registryClient: MonitorClient = {
    async listMonitors() {
      return registry.list();
    },
    async reportCheck(monitorId, payload) {
      if (!publisher) {
        throw new Error("result publisher is not ready");
      }
      await publisher.report(monitorId, payload);
      await registry.markChecked?.(monitorId);
      if (
        latencyBoard &&
        typeof payload.responseTimeMs === "number" &&
        Number.isFinite(payload.responseTimeMs)
      ) {
        await latencyBoard.record(monitorId, payload.responseTimeMs);
      }
    },
  };

  return {
    get registry() {
      return registry;
    },
    get runner() {
      if (!runner) {
        throw new Error("event worker runner is not started");
      }
      return runner;
    },
    async start() {
      if (pool) {
        processed = await createDurableProcessedEventStore(
          pool,
          "checker-work",
        );
      }
      if (redisUrl) {
        redis = await connectRedis(redisUrl);
        registry = createRedisBackedWorkRegistry(redis.client);
        latencyBoard = createLatencyLeaderboard(redis.client);
        log.info("checker work registry backed by Redis");
      }
      messaging = await connectMessaging(rabbitmqUrl, { prefetch: 10 });
      publisher = createOutboxResultPublisher(outbox);
      runner = createCheckRunner(registryClient, httpChecker, log);

      await consumeJson(
        messaging.channel,
        { queue: PULSE_QUEUES.checkerWork },
        async (payload) => {
          const envelope = payload as Envelope;
          if (!envelope.eventId || !envelope.type) {
            return "dead";
          }
          if (await processed.has(envelope.eventId)) {
            return "ack";
          }

          if (envelope.type === "MonitorCreated") {
            const monitor = asMonitor(envelope.data);
            if (!monitor) {
              return "dead";
            }
            await registry.upsert(monitor);
            await processed.add(envelope.eventId);
            log.info(
              {
                monitorId: monitor.id,
                eventId: envelope.eventId,
                correlationId: envelope.correlationId,
              },
              "monitor registered from event",
            );
            return "ack";
          }

          if (envelope.type === "MonitorDeleted") {
            const monitorId = envelope.data?.monitorId;
            if (typeof monitorId !== "string") {
              return "dead";
            }
            await registry.remove(monitorId);
            await latencyBoard?.remove(monitorId);
            await processed.add(envelope.eventId);
            log.info(
              {
                monitorId,
                eventId: envelope.eventId,
                correlationId: envelope.correlationId,
              },
              "monitor removed from event",
            );
            return "ack";
          }

          if (envelope.type === "CheckRequested") {
            const monitorId = envelope.data?.monitorId;
            const url = envelope.data?.url;
            if (typeof monitorId !== "string" || typeof url !== "string") {
              return "dead";
            }
            try {
              const checkPayload = await httpChecker.check(url);
              await publisher!.report(
                monitorId,
                checkPayload,
                envelope.correlationId,
              );
              await registry.markChecked?.(monitorId);
              if (
                latencyBoard &&
                typeof checkPayload.responseTimeMs === "number"
              ) {
                await latencyBoard.record(
                  monitorId,
                  checkPayload.responseTimeMs,
                );
              }
              await processed.add(envelope.eventId);
              return "ack";
            } catch (error) {
              log.error({ err: error, monitorId }, "requested check failed");
              return "retry";
            }
          }

          log.warn({ type: envelope.type }, "ignored unknown work event");
          await processed.add(envelope.eventId);
          return "ack";
        },
      );

      runner.start(pollIntervalMs);
      log.info(
        { pollIntervalMs, redis: Boolean(redisUrl) },
        "event-driven checker started",
      );
    },
    async stop() {
      runner?.stop();
      if (messaging) {
        await messaging.close();
        messaging = undefined;
      }
      if (redis) {
        await redis.close();
        redis = undefined;
      }
    },
  };
}
