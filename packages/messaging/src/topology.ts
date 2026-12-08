import type { Channel } from "amqplib";

export const PULSE_EXCHANGE = "pulse.events";
export const PULSE_DLX = "pulse.events.dlx";

/** Default delay before a transient failure returns to the work queue. */
export const PULSE_RETRY_TTL_MS = 5_000;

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

export interface QueueTopology {
  work: string;
  retry: string;
  dlq: string;
  bindingKeys: string[];
}

export const PULSE_QUEUE_TOPOLOGIES: QueueTopology[] = [
  {
    work: PULSE_QUEUES.checkerWork,
    retry: PULSE_QUEUES.checkerWorkRetry,
    dlq: PULSE_QUEUES.checkerWorkDlq,
    bindingKeys: [
      PULSE_ROUTING_KEYS.MonitorCreated,
      PULSE_ROUTING_KEYS.MonitorDeleted,
      PULSE_ROUTING_KEYS.CheckRequested,
    ],
  },
  {
    work: PULSE_QUEUES.monitorResults,
    retry: PULSE_QUEUES.monitorResultsRetry,
    dlq: PULSE_QUEUES.monitorResultsDlq,
    bindingKeys: [PULSE_ROUTING_KEYS.CheckCompleted],
  },
  {
    work: PULSE_QUEUES.compositionProjections,
    retry: PULSE_QUEUES.compositionProjectionsRetry,
    dlq: PULSE_QUEUES.compositionProjectionsDlq,
    bindingKeys: [
      PULSE_ROUTING_KEYS.MonitorCreated,
      PULSE_ROUTING_KEYS.MonitorDeleted,
      PULSE_ROUTING_KEYS.CheckCompleted,
    ],
  },
  {
    work: PULSE_QUEUES.statusBoard,
    retry: PULSE_QUEUES.statusBoardRetry,
    dlq: PULSE_QUEUES.statusBoardDlq,
    bindingKeys: [
      PULSE_ROUTING_KEYS.MonitorCreated,
      PULSE_ROUTING_KEYS.MonitorDeleted,
      PULSE_ROUTING_KEYS.CheckCompleted,
    ],
  },
];

/**
 * Declares the durable topic exchange, work/retry/DLQ queues, and bindings.
 * Safe to call on every process start.
 */
export async function declarePulseTopology(channel: Channel): Promise<void> {
  await channel.assertExchange(PULSE_EXCHANGE, "topic", { durable: true });
  await channel.assertExchange(PULSE_DLX, "direct", { durable: true });

  for (const topology of PULSE_QUEUE_TOPOLOGIES) {
    await assertWorkQueue(channel, topology);
  }
}

export function retryQueueFor(workQueue: string): string {
  const match = PULSE_QUEUE_TOPOLOGIES.find(
    (entry) => entry.work === workQueue,
  );
  if (!match) {
    throw new Error(`no retry queue configured for ${workQueue}`);
  }
  return match.retry;
}

export function dlqFor(workQueue: string): string {
  const match = PULSE_QUEUE_TOPOLOGIES.find(
    (entry) => entry.work === workQueue,
  );
  if (!match) {
    throw new Error(`no DLQ configured for ${workQueue}`);
  }
  return match.dlq;
}

async function assertWorkQueue(
  channel: Channel,
  topology: QueueTopology,
): Promise<void> {
  await channel.assertQueue(topology.dlq, { durable: true });
  await channel.bindQueue(topology.dlq, PULSE_DLX, topology.dlq);

  // TTL retry queue: after delay, messages dead-letter back to the work queue.
  await channel.assertQueue(topology.retry, {
    durable: true,
    arguments: {
      "x-message-ttl": PULSE_RETRY_TTL_MS,
      "x-dead-letter-exchange": "",
      "x-dead-letter-routing-key": topology.work,
    },
  });

  await channel.assertQueue(topology.work, {
    durable: true,
    arguments: {
      "x-dead-letter-exchange": PULSE_DLX,
      "x-dead-letter-routing-key": topology.dlq,
    },
  });

  for (const key of topology.bindingKeys) {
    await channel.bindQueue(topology.work, PULSE_EXCHANGE, key);
  }
}
