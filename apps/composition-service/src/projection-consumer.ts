import { randomUUID } from "node:crypto";
import {
  connectMessaging,
  consumeJson,
  createProcessedEventSet,
  PULSE_QUEUES,
  type MessagingConnection,
} from "@pulse/messaging";
import type { LocalProjection } from "./projection.js";

type ConsumerLog = {
  info: (obj: unknown, msg?: string) => void;
  error: (obj: unknown, msg?: string) => void;
  warn: (obj: unknown, msg?: string) => void;
};

interface Envelope {
  eventId?: string;
  type?: string;
  data?: Record<string, unknown>;
}

export interface ProjectionConsumer {
  start(): Promise<void>;
  stop(): Promise<void>;
}

export function createProjectionConsumer(
  projection: LocalProjection,
  rabbitmqUrl: string,
  log: ConsumerLog,
): ProjectionConsumer {
  let messaging: MessagingConnection | undefined;
  const processed = createProcessedEventSet();

  return {
    async start() {
      messaging = await connectMessaging(rabbitmqUrl, { prefetch: 10 });
      await consumeJson(
        messaging.channel,
        { queue: PULSE_QUEUES.compositionProjections },
        async (payload) => {
          const envelope = payload as Envelope;
          if (!envelope.eventId || !envelope.type) {
            return "dead";
          }
          if (await processed.has(envelope.eventId)) {
            return "ack";
          }

          if (envelope.type === "MonitorCreated") {
            const data = envelope.data;
            if (
              typeof data?.monitorId !== "string" ||
              typeof data.name !== "string" ||
              typeof data.url !== "string" ||
              typeof data.intervalSeconds !== "number"
            ) {
              return "dead";
            }
            projection.applyMonitorCreated({
              id: data.monitorId,
              name: data.name,
              url: data.url,
              intervalSeconds: data.intervalSeconds,
              createdAt:
                typeof envelope === "object" &&
                "occurredAt" in (payload as object) &&
                typeof (payload as { occurredAt?: unknown }).occurredAt ===
                  "string"
                  ? (payload as { occurredAt: string }).occurredAt
                  : new Date().toISOString(),
            });
            await processed.add(envelope.eventId);
            return "ack";
          }

          if (envelope.type === "MonitorDeleted") {
            const monitorId = envelope.data?.monitorId;
            if (typeof monitorId !== "string") {
              return "dead";
            }
            projection.applyMonitorDeleted(monitorId);
            await processed.add(envelope.eventId);
            return "ack";
          }

          if (envelope.type === "CheckCompleted") {
            const data = envelope.data;
            if (
              typeof data?.monitorId !== "string" ||
              typeof data.status !== "string" ||
              typeof data.checkedAt !== "string"
            ) {
              return "dead";
            }
            projection.applyCheckCompleted({
              id: envelope.eventId || randomUUID(),
              monitorId: data.monitorId,
              status: data.status,
              httpStatusCode:
                typeof data.httpStatusCode === "number"
                  ? data.httpStatusCode
                  : null,
              responseTimeMs:
                typeof data.responseTimeMs === "number"
                  ? data.responseTimeMs
                  : null,
              checkedAt: data.checkedAt,
              errorMessage:
                typeof data.errorMessage === "string"
                  ? data.errorMessage
                  : null,
            });
            await processed.add(envelope.eventId);
            return "ack";
          }

          await processed.add(envelope.eventId);
          return "ack";
        },
      );
      log.info("composition projection consumer started");
    },
    async stop() {
      if (messaging) {
        await messaging.close();
        messaging = undefined;
      }
    },
  };
}
