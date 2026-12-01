import { randomUUID } from "node:crypto";
import type { OutboxStore } from "@pulse/outbox";
import type { CheckPayload } from "./types.js";

export async function enqueueCheckCompleted(
  outbox: OutboxStore,
  monitorId: string,
  payload: CheckPayload,
  correlationId?: string,
): Promise<string> {
  const eventId = randomUUID();
  const checkedAt = new Date().toISOString();
  await outbox.enqueue({
    id: eventId,
    aggregateType: "monitor",
    aggregateId: monitorId,
    eventType: "CheckCompleted",
    eventVersion: 1,
    routingKey: "check.completed",
    createdAt: checkedAt,
    payload: {
      eventId,
      type: "CheckCompleted",
      version: 1,
      occurredAt: checkedAt,
      ...(correlationId ? { correlationId } : {}),
      data: {
        monitorId,
        status: payload.status,
        httpStatusCode: payload.httpStatusCode,
        responseTimeMs: payload.responseTimeMs,
        checkedAt,
        errorMessage: payload.errorMessage,
      },
    },
  });
  return eventId;
}
