import { randomUUID } from "node:crypto";
import { PULSE_ROUTING_KEYS } from "@pulse/messaging";
import type { StatusCard, StatusValue } from "./projection.js";

export interface StatusChangedPayload {
  eventId: string;
  type: "StatusChanged";
  version: 1;
  occurredAt: string;
  correlationId?: string;
  data: {
    monitorId: string;
    name: string;
    status: StatusValue;
    previousStatus: StatusValue | null;
    changedAt: string;
    sourceEventId: string;
  };
}

export function buildStatusChanged(input: {
  card: StatusCard;
  previousStatus: StatusValue | null;
  sourceEventId: string;
  correlationId?: string;
  changedAt?: string;
}): { routingKey: string; payload: StatusChangedPayload } {
  const changedAt = input.changedAt ?? new Date().toISOString();
  return {
    routingKey: PULSE_ROUTING_KEYS.StatusChanged,
    payload: {
      eventId: randomUUID(),
      type: "StatusChanged",
      version: 1,
      occurredAt: changedAt,
      ...(input.correlationId ? { correlationId: input.correlationId } : {}),
      data: {
        monitorId: input.card.monitorId,
        name: input.card.name,
        status: input.card.status,
        previousStatus: input.previousStatus,
        changedAt,
        sourceEventId: input.sourceEventId,
      },
    },
  };
}
