import {
  connectMessaging,
  publishJson,
  type MessagingConnection,
} from "@pulse/messaging";
import type { OutboxWriter } from "./types.js";

type RelayLog = {
  info: (obj: unknown, msg?: string) => void;
  error: (obj: unknown, msg?: string) => void;
  warn: (obj: unknown, msg?: string) => void;
};

export interface OutboxRelay {
  start(): Promise<void>;
  stop(): Promise<void>;
  publishPending(): Promise<number>;
}

export function createOutboxRelay(
  outbox: OutboxWriter,
  rabbitmqUrl: string,
  log: RelayLog,
  options?: { pollIntervalMs?: number; batchSize?: number },
): OutboxRelay {
  const pollIntervalMs = options?.pollIntervalMs ?? 1_000;
  const batchSize = options?.batchSize ?? 50;
  let timer: NodeJS.Timeout | undefined;
  let messaging: MessagingConnection | undefined;
  let running = false;

  async function publishPending(): Promise<number> {
    if (!messaging) {
      return 0;
    }
    const pending = await outbox.listUnpublishedOutbox(batchSize);
    if (pending.length === 0) {
      return 0;
    }

    const publishedIds: string[] = [];
    for (const message of pending) {
      try {
        const payload =
          message.payload && typeof message.payload === "object"
            ? (message.payload as Record<string, unknown>)
            : {};
        const correlationId =
          typeof payload.correlationId === "string"
            ? payload.correlationId
            : undefined;
        await publishJson(
          messaging.channel,
          message.routingKey,
          message.payload,
          {
            eventId: message.id,
            aggregateId: message.aggregateId,
            eventType: message.eventType,
            ...(correlationId ? { correlationId } : {}),
          },
        );
        publishedIds.push(message.id);
      } catch (error) {
        log.error(
          { err: error, eventId: message.id, eventType: message.eventType },
          "outbox publish failed",
        );
        break;
      }
    }

    if (publishedIds.length > 0) {
      await outbox.markOutboxPublished(publishedIds);
      log.info({ count: publishedIds.length }, "outbox relay published");
    }
    return publishedIds.length;
  }

  return {
    publishPending,
    async start() {
      if (running) {
        return;
      }
      messaging = await connectMessaging(rabbitmqUrl, { prefetch: 10 });
      running = true;
      const tick = () => {
        void publishPending().catch((error) => {
          log.error({ err: error }, "outbox relay tick failed");
        });
      };
      tick();
      timer = setInterval(tick, pollIntervalMs);
      log.info({ pollIntervalMs }, "outbox relay started");
    },
    async stop() {
      running = false;
      if (timer) {
        clearInterval(timer);
        timer = undefined;
      }
      if (messaging) {
        await messaging.close();
        messaging = undefined;
      }
    },
  };
}
