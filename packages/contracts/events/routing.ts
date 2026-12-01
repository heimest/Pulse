/** RabbitMQ topology names shared by producers and consumers. */

export const PULSE_EXCHANGE = "pulse.events";

export const PULSE_ROUTING_KEYS = {
  MonitorCreated: "monitor.created",
  MonitorDeleted: "monitor.deleted",
  CheckRequested: "check.requested",
  CheckCompleted: "check.completed",
} as const;

export const PULSE_QUEUES = {
  checkerWork: "pulse.checker.work",
  monitorResults: "pulse.monitor.results",
  checkerWorkDlq: "pulse.checker.work.dlq",
  monitorResultsDlq: "pulse.monitor.results.dlq",
} as const;
