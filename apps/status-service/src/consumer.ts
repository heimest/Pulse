import {
  connectMessaging,
  consumeJson,
  createProcessedEventSet,
  PULSE_QUEUES,
  publishJson,
  type MessagingConnection,
} from "@pulse/messaging";
import type { StatusProjection, StatusValue } from "./projection.js";
import { buildStatusChanged } from "./status-event.js";

type ConsumerLog = {
  info: (obj: unknown, msg?: string) => void;
  error: (obj: unknown, msg?: string) => void;
  warn: (obj: unknown, msg?: string) => void;
};

interface Envelope {
  eventId?: string;
  type?: string;
  correlationId?: string;
  data?: Record<string, unknown>;
}

const STATUSES = new Set<StatusValue>(["UP", "DOWN", "UNKNOWN"]);

export interface StatusConsumer {
  start(): Promise<void>;
  stop(): Promise<void>;
}

function isStatus(value: unknown): value is StatusValue {
  return typeof value === "string" && STATUSES.has(value as StatusValue);
}

export function createStatusConsumer(
  projection: StatusProjection,
  rabbitmqUrl: string,
  log: ConsumerLog,
): StatusConsumer {
  let messaging: MessagingConnection | undefined;
  const processed = createProcessedEventSet();

  return {
    async start() {
      messaging = await connectMessaging(rabbitmqUrl, { prefetch: 10 });
      await consumeJson(
        messaging.channel,
        { queue: PULSE_QUEUES.statusBoard },
        async (payload) => {
          const envelope = payload as Envelope;
          if (!envelope.eventId || !envelope.type) {
            return "dead";
          }
          if (await processed.has(envelope.eventId)) {
            return "ack";
          }

          const data = envelope.data;
          let change: ReturnType<StatusProjection["applyMonitorCreated"]> =
            null;

          if (envelope.type === "MonitorCreated") {
            if (
              typeof data?.monitorId !== "string" ||
              typeof data.name !== "string"
            ) {
              return "dead";
            }
            change = projection.applyMonitorCreated({
              monitorId: data.monitorId,
              name: data.name,
            });
          } else if (envelope.type === "MonitorDeleted") {
            if (typeof data?.monitorId !== "string") {
              return "dead";
            }
            projection.applyMonitorDeleted(data.monitorId);
          } else if (envelope.type === "CheckCompleted") {
            if (
              typeof data?.monitorId !== "string" ||
              !isStatus(data.status) ||
              typeof data.checkedAt !== "string"
            ) {
              return "dead";
            }
            change = projection.applyCheckCompleted({
              monitorId: data.monitorId,
              status: data.status,
              checkedAt: data.checkedAt,
            });
          } else {
            log.warn({ type: envelope.type }, "ignored event on status board");
          }

          if (change) {
            const { routingKey, payload: statusEvent } = buildStatusChanged({
              card: change.card,
              previousStatus: change.previousStatus,
              sourceEventId: envelope.eventId,
              correlationId: envelope.correlationId,
            });
            await publishJson(messaging!.channel, routingKey, statusEvent, {
              "x-correlation-id": envelope.correlationId ?? "",
            });
            log.info(
              {
                monitorId: change.card.monitorId,
                status: change.card.status,
                previousStatus: change.previousStatus,
              },
              "status projection changed",
            );
          }

          await processed.add(envelope.eventId);
          return "ack";
        },
      );
      log.info("status projection consumer started");
    },
    async stop() {
      if (messaging) {
        await messaging.close();
        messaging = undefined;
      }
    },
  };
}
