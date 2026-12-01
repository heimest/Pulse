import amqp, { type ChannelModel, type ConfirmChannel } from "amqplib";
import { declarePulseTopology } from "./topology.js";

export interface MessagingConnection {
  connection: ChannelModel;
  channel: ConfirmChannel;
  close(): Promise<void>;
}

export async function connectMessaging(
  url: string,
  options?: { prefetch?: number },
): Promise<MessagingConnection> {
  const connection = await amqp.connect(url);
  const channel = await connection.createConfirmChannel();
  await declarePulseTopology(channel);
  await channel.prefetch(options?.prefetch ?? 10);

  return {
    connection,
    channel,
    async close() {
      await channel.close();
      await connection.close();
    },
  };
}
