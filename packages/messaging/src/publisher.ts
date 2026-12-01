import type { ConfirmChannel } from "amqplib";
import { PULSE_EXCHANGE } from "./topology.js";

export async function publishJson(
  channel: ConfirmChannel,
  routingKey: string,
  payload: unknown,
  headers?: Record<string, string | number>,
): Promise<void> {
  const body = Buffer.from(JSON.stringify(payload), "utf8");

  await new Promise<void>((resolve, reject) => {
    channel.publish(
      PULSE_EXCHANGE,
      routingKey,
      body,
      {
        contentType: "application/json",
        deliveryMode: 2,
        persistent: true,
        headers,
        timestamp: Date.now(),
      },
      (error) => {
        if (error) {
          reject(error);
          return;
        }
        resolve();
      },
    );
  });
}
