import { randomUUID } from "node:crypto";
import type { ConfirmChannel } from "amqplib";
import { publishJson, PULSE_ROUTING_KEYS } from "@pulse/messaging";
import type { CheckPayload, MonitorClient } from "./types.js";

export interface ResultPublisher {
  report(monitorId: string, payload: CheckPayload): Promise<void>;
}

export function createHttpResultPublisher(
  monitorClient: MonitorClient,
): ResultPublisher {
  return {
    report(monitorId, payload) {
      return monitorClient.reportCheck(monitorId, payload);
    },
  };
}

export function createEventResultPublisher(
  channel: ConfirmChannel,
): ResultPublisher {
  return {
    async report(monitorId, payload) {
      const eventId = randomUUID();
      const checkedAt = new Date().toISOString();
      await publishJson(
        channel,
        PULSE_ROUTING_KEYS.CheckCompleted,
        {
          eventId,
          type: "CheckCompleted",
          version: 1,
          occurredAt: checkedAt,
          data: {
            monitorId,
            status: payload.status,
            httpStatusCode: payload.httpStatusCode,
            responseTimeMs: payload.responseTimeMs,
            checkedAt,
            errorMessage: payload.errorMessage,
          },
        },
        {
          eventId,
          monitorId,
        },
      );
    },
  };
}
