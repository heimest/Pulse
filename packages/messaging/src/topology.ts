import type { Channel } from "amqplib";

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

const DLX = "pulse.events.dlx";

/**
 * Declares the durable topic exchange, work queues, DLQs, and bindings.
 * Safe to call on every process start.
 */
export async function declarePulseTopology(channel: Channel): Promise<void> {
  await channel.assertExchange(PULSE_EXCHANGE, "topic", { durable: true });
  await channel.assertExchange(DLX, "direct", { durable: true });

  await assertWorkQueue(
    channel,
    PULSE_QUEUES.checkerWork,
    PULSE_QUEUES.checkerWorkDlq,
    [
      PULSE_ROUTING_KEYS.MonitorCreated,
      PULSE_ROUTING_KEYS.MonitorDeleted,
      PULSE_ROUTING_KEYS.CheckRequested,
    ],
  );
  await assertWorkQueue(
    channel,
    PULSE_QUEUES.monitorResults,
    PULSE_QUEUES.monitorResultsDlq,
    [PULSE_ROUTING_KEYS.CheckCompleted],
  );
}

async function assertWorkQueue(
  channel: Channel,
  queue: string,
  dlq: string,
  bindingKeys: string[],
): Promise<void> {
  await channel.assertQueue(dlq, { durable: true });
  await channel.bindQueue(dlq, DLX, dlq);

  await channel.assertQueue(queue, {
    durable: true,
    arguments: {
      "x-dead-letter-exchange": DLX,
      "x-dead-letter-routing-key": dlq,
    },
  });

  for (const key of bindingKeys) {
    await channel.bindQueue(queue, PULSE_EXCHANGE, key);
  }
}
