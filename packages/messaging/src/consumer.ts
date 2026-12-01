import type { ConfirmChannel, ConsumeMessage } from "amqplib";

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
 * retry — republish to the same queue with x-attempt++, then ack original
 * dead  — nack without requeue (DLX → DLQ)
 */
export async function consumeJson(
  channel: ConfirmChannel,
  options: ConsumeOptions,
  handler: MessageHandler,
): Promise<void> {
  const maxAttempts = options.maxAttempts ?? 5;

  await channel.consume(options.queue, (message) => {
    if (!message) {
      return;
    }
    void processMessage(channel, options.queue, message, handler, maxAttempts);
  });
}

async function processMessage(
  channel: ConfirmChannel,
  queue: string,
  message: ConsumeMessage,
  handler: MessageHandler,
  maxAttempts: number,
): Promise<void> {
  let payload: unknown;
  try {
    payload = JSON.parse(message.content.toString("utf8"));
  } catch {
    channel.nack(message, false, false);
    return;
  }

  try {
    const decision = await handler(payload, message);
    if (decision === "ack") {
      channel.ack(message);
      return;
    }
    if (decision === "dead") {
      channel.nack(message, false, false);
      return;
    }

    const attempt = Number(message.properties.headers?.["x-attempt"] ?? 0) + 1;
    if (attempt >= maxAttempts) {
      channel.nack(message, false, false);
      return;
    }

    const headers = {
      ...(message.properties.headers ?? {}),
      "x-attempt": attempt,
    };
    channel.sendToQueue(queue, message.content, {
      contentType: message.properties.contentType,
      deliveryMode: 2,
      persistent: true,
      headers,
      timestamp: Date.now(),
    });
    channel.ack(message);
  } catch {
    channel.nack(message, false, true);
  }
}
