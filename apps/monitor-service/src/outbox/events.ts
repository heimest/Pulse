import { randomUUID } from "node:crypto";
import type { OutboxMessage } from "@pulse/outbox";
import type { Monitor } from "../domain/types.js";

export const MONITOR_ROUTING_KEYS = {
  MonitorCreated: "monitor.created",
  MonitorDeleted: "monitor.deleted",
} as const;

export function monitorCreatedOutbox(
  monitor: Monitor,
  correlationId?: string,
): Omit<OutboxMessage, "attempts" | "lastError"> {
  const eventId = randomUUID();
  const occurredAt = new Date().toISOString();
  return {
    id: eventId,
    aggregateType: "monitor",
    aggregateId: monitor.id,
    eventType: "MonitorCreated",
    eventVersion: 1,
    routingKey: MONITOR_ROUTING_KEYS.MonitorCreated,
    createdAt: occurredAt,
    payload: {
      eventId,
      type: "MonitorCreated",
      version: 1,
      occurredAt,
      ...(correlationId ? { correlationId } : {}),
      data: {
        monitorId: monitor.id,
        name: monitor.name,
        url: monitor.url,
        intervalSeconds: monitor.intervalSeconds,
      },
    },
  };
}

export function monitorDeletedOutbox(
  monitorId: string,
  correlationId?: string,
): Omit<OutboxMessage, "attempts" | "lastError"> {
  const eventId = randomUUID();
  const occurredAt = new Date().toISOString();
  return {
    id: eventId,
    aggregateType: "monitor",
    aggregateId: monitorId,
    eventType: "MonitorDeleted",
    eventVersion: 1,
    routingKey: MONITOR_ROUTING_KEYS.MonitorDeleted,
    createdAt: occurredAt,
    payload: {
      eventId,
      type: "MonitorDeleted",
      version: 1,
      occurredAt,
      ...(correlationId ? { correlationId } : {}),
      data: { monitorId },
    },
  };
}
