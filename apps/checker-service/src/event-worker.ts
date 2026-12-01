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
  createOutboxResultPublisher,
  type ResultPublisher,
} from "./result-publisher.js";
import { createCheckRunner, type CheckRunner } from "./runner.js";
import type { HttpChecker, Monitor, MonitorClient } from "./types.js";
import { createWorkRegistry, type WorkRegistry } from "./work-registry.js";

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
): EventWorker {
  const registry = createWorkRegistry();
  let processed: ProcessedEventStore = createProcessedEventSet();
  let messaging: MessagingConnection | undefined;
  let publisher: ResultPublisher | undefined;
  let runner: CheckRunner | undefined;

  const registryClient: MonitorClient = {
    async listMonitors() {
      return registry.list();
    },
    async reportCheck(monitorId, payload) {
      if (!publisher) {
        throw new Error("result publisher is not ready");
      }
      await publisher.report(monitorId, payload);
    },
  };

  return {
    registry,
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
            registry.upsert(monitor);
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
            registry.remove(monitorId);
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
      log.info({ pollIntervalMs }, "event-driven checker started");
    },
    async stop() {
      runner?.stop();
      if (messaging) {
        await messaging.close();
        messaging = undefined;
      }
    },
  };
}
