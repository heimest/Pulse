export interface OutboxMessage {
  id: string;
  aggregateType: string;
  aggregateId: string;
  eventType: string;
  routingKey: string;
  payload: unknown;
  createdAt: string;
}

export interface OutboxWriter {
  enqueueOutbox(message: OutboxMessage): Promise<void>;
  listUnpublishedOutbox(limit: number): Promise<OutboxMessage[]>;
  markOutboxPublished(ids: string[]): Promise<void>;
}
