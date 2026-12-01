import type { OutboxStore } from "./types.js";

export interface OutboxPublisher {
  publish(
    routingKey: string,
    payload: unknown,
    headers?: Record<string, string | number>,
  ): Promise<void>;
}

type RelayLog = {
  info: (obj: unknown, msg?: string) => void;
  error: (obj: unknown, msg?: string) => void;
};

export interface OutboxRelay {
  start(): void;
  stop(): void;
  publishPending(): Promise<number>;
}

export function createOutboxRelay(
  outbox: OutboxStore,
  publisher: OutboxPublisher,
  log: RelayLog,
  options?: { pollIntervalMs?: number; batchSize?: number },
): OutboxRelay {
  const pollIntervalMs = options?.pollIntervalMs ?? 1_000;
  const batchSize = options?.batchSize ?? 50;
  let timer: NodeJS.Timeout | undefined;

  async function publishPending(): Promise<number> {
    const pending = await outbox.claimUnpublished(batchSize);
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
        await publisher.publish(message.routingKey, message.payload, {
          eventId: message.id,
          aggregateId: message.aggregateId,
          eventType: message.eventType,
          eventVersion: message.eventVersion,
          ...(correlationId ? { correlationId } : {}),
        });
        publishedIds.push(message.id);
      } catch (error) {
        const text = error instanceof Error ? error.message : String(error);
        await outbox.markFailed(message.id, text);
        log.error(
          { err: error, eventId: message.id, eventType: message.eventType },
          "outbox publish failed",
        );
        break;
      }
    }

    if (publishedIds.length > 0) {
      await outbox.markPublished(publishedIds);
      log.info({ count: publishedIds.length }, "outbox relay published");
    }
    return publishedIds.length;
  }

  return {
    publishPending,
    start() {
      if (timer) {
        return;
      }
      const tick = () => {
        void publishPending().catch((error) => {
          log.error({ err: error }, "outbox relay tick failed");
        });
      };
      tick();
      timer = setInterval(tick, pollIntervalMs);
      log.info({ pollIntervalMs }, "outbox relay started");
    },
    stop() {
      if (timer) {
        clearInterval(timer);
        timer = undefined;
      }
    },
  };
}
