import type { OutboxStore } from "@pulse/outbox";
import { enqueueCheckCompleted } from "./check-outbox.js";
import type { CheckPayload, MonitorClient } from "./types.js";

export interface ResultPublisher {
  report(
    monitorId: string,
    payload: CheckPayload,
    correlationId?: string,
  ): Promise<void>;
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

export function createOutboxResultPublisher(
  outbox: OutboxStore,
): ResultPublisher {
  return {
    async report(monitorId, payload, correlationId) {
      await enqueueCheckCompleted(outbox, monitorId, payload, correlationId);
    },
  };
}
