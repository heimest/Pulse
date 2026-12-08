/** RabbitMQ topology names shared by producers and consumers. */

export const PULSE_EXCHANGE = "pulse.events";

export const PULSE_ROUTING_KEYS = {
  MonitorCreated: "monitor.created",
  MonitorDeleted: "monitor.deleted",
  CheckRequested: "check.requested",
  CheckCompleted: "check.completed",
  StatusChanged: "status.changed",
} as const;

export const PULSE_QUEUES = {
  checkerWork: "pulse.checker.work",
  checkerWorkRetry: "pulse.checker.work.retry",
  checkerWorkDlq: "pulse.checker.work.dlq",
  monitorResults: "pulse.monitor.results",
  monitorResultsRetry: "pulse.monitor.results.retry",
  monitorResultsDlq: "pulse.monitor.results.dlq",
  compositionProjections: "pulse.composition.projections",
  compositionProjectionsRetry: "pulse.composition.projections.retry",
  compositionProjectionsDlq: "pulse.composition.projections.dlq",
  statusBoard: "pulse.status.board",
  statusBoardRetry: "pulse.status.board.retry",
  statusBoardDlq: "pulse.status.board.dlq",
} as const;

/** Optional Kafka retained-log topic (same envelopes as RabbitMQ). */
export const PULSE_KAFKA_TOPIC = "pulse.events";
