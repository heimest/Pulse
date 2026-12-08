/**
 * Versioned integration events published by Pulse services.
 * Transport envelopes may add broker metadata; these shapes are the business fact.
 */

export type PulseEventType =
  | "MonitorCreated"
  | "MonitorDeleted"
  | "CheckRequested"
  | "CheckCompleted"
  | "StatusChanged";

export interface PulseEventEnvelope<
  TType extends PulseEventType = PulseEventType,
  TData extends object = object,
> {
  eventId: string;
  type: TType;
  version: 1;
  occurredAt: string;
  correlationId?: string;
  data: TData;
}

export interface MonitorCreatedData {
  monitorId: string;
  name: string;
  url: string;
  intervalSeconds: number;
}

export interface MonitorDeletedData {
  monitorId: string;
}

export interface CheckRequestedData {
  monitorId: string;
  url: string;
  intervalSeconds: number;
}

export interface CheckCompletedData {
  monitorId: string;
  status: "UP" | "DOWN" | "UNKNOWN";
  httpStatusCode: number | null;
  responseTimeMs: number | null;
  checkedAt: string;
  errorMessage: string | null;
}

/** Narrow fact emitted by status-service after its field projection changes. */
export interface StatusChangedData {
  monitorId: string;
  name: string;
  status: "UP" | "DOWN" | "UNKNOWN";
  previousStatus: "UP" | "DOWN" | "UNKNOWN" | null;
  changedAt: string;
  sourceEventId: string;
}

export type MonitorCreatedEvent = PulseEventEnvelope<
  "MonitorCreated",
  MonitorCreatedData
>;
export type MonitorDeletedEvent = PulseEventEnvelope<
  "MonitorDeleted",
  MonitorDeletedData
>;
export type CheckRequestedEvent = PulseEventEnvelope<
  "CheckRequested",
  CheckRequestedData
>;
export type CheckCompletedEvent = PulseEventEnvelope<
  "CheckCompleted",
  CheckCompletedData
>;
export type StatusChangedEvent = PulseEventEnvelope<
  "StatusChanged",
  StatusChangedData
>;

export type PulseIntegrationEvent =
  | MonitorCreatedEvent
  | MonitorDeletedEvent
  | CheckRequestedEvent
  | CheckCompletedEvent
  | StatusChangedEvent;
