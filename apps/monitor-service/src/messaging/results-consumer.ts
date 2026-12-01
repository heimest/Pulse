import {
  connectMessaging,
  consumeJson,
  createProcessedEventSet,
  PULSE_QUEUES,
  type MessagingConnection,
} from "@pulse/messaging";
import type { MonitorStore } from "../domain/types.js";

type ConsumerLog = {
  info: (obj: unknown, msg?: string) => void;
  error: (obj: unknown, msg?: string) => void;
  warn: (obj: unknown, msg?: string) => void;
};

export interface ResultsConsumer {
  start(): Promise<void>;
  stop(): Promise<void>;
}

interface CheckCompletedEnvelope {
  eventId?: string;
  type?: string;
  data?: {
    monitorId?: string;
    status?: "UP" | "DOWN" | "UNKNOWN";
    httpStatusCode?: number | null;
    responseTimeMs?: number | null;
    checkedAt?: string;
    errorMessage?: string | null;
  };
}

export function createResultsConsumer(
  store: MonitorStore,
  rabbitmqUrl: string,
  log: ConsumerLog,
): ResultsConsumer {
  let messaging: MessagingConnection | undefined;
  const processed = createProcessedEventSet();

  return {
    async start() {
      messaging = await connectMessaging(rabbitmqUrl, { prefetch: 10 });
      await consumeJson(
        messaging.channel,
        { queue: PULSE_QUEUES.monitorResults },
        async (payload) => {
          const envelope = payload as CheckCompletedEnvelope;
          if (
            envelope.type !== "CheckCompleted" ||
            !envelope.eventId ||
            !envelope.data?.monitorId ||
            !envelope.data.status
          ) {
            return "dead";
          }
          if (processed.has(envelope.eventId)) {
            return "ack";
          }

          try {
            const check = await store.addCheck(envelope.data.monitorId, {
              status: envelope.data.status,
              httpStatusCode: envelope.data.httpStatusCode ?? null,
              responseTimeMs: envelope.data.responseTimeMs ?? null,
              errorMessage: envelope.data.errorMessage ?? null,
            });
            if (!check) {
              log.warn(
                { monitorId: envelope.data.monitorId },
                "check result for unknown monitor",
              );
              return "dead";
            }
            processed.add(envelope.eventId);
            log.info(
              { monitorId: check.monitorId, status: check.status },
              "stored check from event",
            );
            return "ack";
          } catch (error) {
            log.error({ err: error }, "failed to store check from event");
            return "retry";
          }
        },
      );
      log.info("check results consumer started");
    },
    async stop() {
      if (messaging) {
        await messaging.close();
        messaging = undefined;
      }
    },
  };
}
