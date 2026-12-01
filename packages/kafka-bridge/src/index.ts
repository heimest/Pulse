import { Kafka, logLevel, type Producer } from "kafkajs";

export const PULSE_KAFKA_TOPIC = "pulse.events";
export const PULSE_KAFKA_PARTITIONS = 3;
/** Retention for the optional retained-log comparison (7 days). */
export const PULSE_KAFKA_RETENTION_MS = 7 * 24 * 60 * 60 * 1000;

export interface KafkaEventPublisher {
  publish(
    routingKey: string,
    payload: unknown,
    headers?: Record<string, string | number>,
  ): Promise<void>;
  close(): Promise<void>;
}

type KafkaLog = {
  info: (obj: unknown, msg?: string) => void;
  error: (obj: unknown, msg?: string) => void;
};

/**
 * Optional dual-publish path: same integration envelope, keyed by aggregate id
 * when present, for retained-log replay comparisons with RabbitMQ queues.
 */
export async function createKafkaEventPublisher(
  brokersCsv: string,
  log: KafkaLog,
  clientId = "pulse-publisher",
): Promise<KafkaEventPublisher> {
  const brokers = brokersCsv
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
  const kafka = new Kafka({
    clientId,
    brokers,
    logLevel: logLevel.ERROR,
  });
  const admin = kafka.admin();
  const producer: Producer = kafka.producer({
    allowAutoTopicCreation: false,
  });

  await admin.connect();
  try {
    const topics = await admin.listTopics();
    if (!topics.includes(PULSE_KAFKA_TOPIC)) {
      await admin.createTopics({
        topics: [
          {
            topic: PULSE_KAFKA_TOPIC,
            numPartitions: PULSE_KAFKA_PARTITIONS,
            replicationFactor: 1,
            configEntries: [
              {
                name: "retention.ms",
                value: String(PULSE_KAFKA_RETENTION_MS),
              },
            ],
          },
        ],
      });
    }
  } finally {
    await admin.disconnect();
  }

  await producer.connect();
  log.info(
    { topic: PULSE_KAFKA_TOPIC, brokers },
    "kafka dual-publish publisher ready",
  );

  return {
    async publish(routingKey, payload, headers) {
      const body =
        payload && typeof payload === "object"
          ? (payload as Record<string, unknown>)
          : {};
      const data =
        body.data && typeof body.data === "object"
          ? (body.data as Record<string, unknown>)
          : {};
      const key =
        typeof data.monitorId === "string"
          ? data.monitorId
          : typeof headers?.aggregateId === "string"
            ? String(headers.aggregateId)
            : routingKey;

      await producer.send({
        topic: PULSE_KAFKA_TOPIC,
        messages: [
          {
            key,
            value: JSON.stringify(payload),
            headers: {
              routingKey,
              ...(headers
                ? Object.fromEntries(
                    Object.entries(headers).map(([name, value]) => [
                      name,
                      String(value),
                    ]),
                  )
                : {}),
            },
          },
        ],
      });
    },
    async close() {
      await producer.disconnect();
    },
  };
}
