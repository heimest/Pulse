import type { ConfirmChannel, ConsumeMessage } from "amqplib";
import { dlqFor, retryQueueFor } from "./topology.js";

export type MessageHandler = (
  payload: unknown,
  message: ConsumeMessage,
) => Promise<"ack" | "retry" | "dead">;

export interface ConsumeOptions {
  queue: string;
  /** Transient retries before dead-lettering. */
  maxAttempts?: number;
}

/**
 * Consumes JSON messages with explicit ack semantics.
 * ack   — local business commit succeeded
 * retry — route to the delayed retry queue, then ack the original
 * dead  — publish a diagnostic copy to the DLQ, then ack the original
 */
export async function consumeJson(
  channel: ConfirmChannel,
  options: ConsumeOptions,
  handler: MessageHandler,
): Promise<void> {
  const maxAttempts = options.maxAttempts ?? 5;
  const retryQueue = retryQueueFor(options.queue);
  const dlq = dlqFor(options.queue);

  await channel.consume(options.queue, (message) => {
    if (!message) {
      return;
    }
    void processMessage(
      channel,
      options.queue,
      retryQueue,
      dlq,
      message,
      handler,
      maxAttempts,
    );
  });
}

async function processMessage(
  channel: ConfirmChannel,
  workQueue: string,
  retryQueue: string,
  dlq: string,
  message: ConsumeMessage,
  handler: MessageHandler,
  maxAttempts: number,
): Promise<void> {
  let payload: unknown;
  try {
    payload = JSON.parse(message.content.toString("utf8"));
  } catch {
    await publishDeadLetter(channel, dlq, message, "invalid_json");
    channel.ack(message);
    return;
  }

  try {
    const decision = await handler(payload, message);
    if (decision === "ack") {
      channel.ack(message);
      return;
    }

    const attempt = Number(message.properties.headers?.["x-attempt"] ?? 0) + 1;
    if (decision === "dead" || attempt >= maxAttempts) {
      await publishDeadLetter(
        channel,
        dlq,
        message,
        decision === "dead" ? "permanent_failure" : "retry_exhausted",
        attempt,
      );
      channel.ack(message);
      return;
    }

    channel.sendToQueue(retryQueue, message.content, {
      contentType: message.properties.contentType,
      deliveryMode: 2,
      persistent: true,
      headers: {
        ...(message.properties.headers ?? {}),
        "x-attempt": attempt,
        "x-retry-reason": "transient_failure",
        "x-source-queue": workQueue,
      },
      timestamp: Date.now(),
    });
    channel.ack(message);
  } catch (error) {
    const attempt = Number(message.properties.headers?.["x-attempt"] ?? 0) + 1;
    if (attempt >= maxAttempts) {
      await publishDeadLetter(
        channel,
        dlq,
        message,
        error instanceof Error ? error.message : "handler_exception",
        attempt,
      );
      channel.ack(message);
      return;
    }
    channel.sendToQueue(retryQueue, message.content, {
      contentType: message.properties.contentType,
      deliveryMode: 2,
      persistent: true,
      headers: {
        ...(message.properties.headers ?? {}),
        "x-attempt": attempt,
        "x-retry-reason": "handler_exception",
        "x-source-queue": workQueue,
      },
      timestamp: Date.now(),
    });
    channel.ack(message);
  }
}

async function publishDeadLetter(
  channel: ConfirmChannel,
  dlq: string,
  message: ConsumeMessage,
  reason: string,
  attempt?: number,
): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    channel.sendToQueue(
      dlq,
      message.content,
      {
        contentType: message.properties.contentType,
        deliveryMode: 2,
        persistent: true,
        headers: {
          ...(message.properties.headers ?? {}),
          "x-death-reason": reason,
          "x-failed-at": new Date().toISOString(),
          ...(attempt !== undefined ? { "x-attempt": attempt } : {}),
        },
        timestamp: Date.now(),
      },
      (error) => {
        if (error) {
          reject(error);
          return;
        }
        resolve();
      },
    );
  });
}
