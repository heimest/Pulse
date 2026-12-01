export interface OutboxMessage {
  id: string;
  aggregateType: string;
  aggregateId: string;
  eventType: string;
  eventVersion: number;
  routingKey: string;
  payload: unknown;
  createdAt: string;
  attempts: number;
  lastError: string | null;
}

export interface OutboxStore {
  enqueue(
    message: Omit<OutboxMessage, "attempts" | "lastError">,
  ): Promise<void>;
  claimUnpublished(limit: number): Promise<OutboxMessage[]>;
  markPublished(ids: string[]): Promise<void>;
  markFailed(id: string, error: string): Promise<void>;
  stats(): Promise<{ unpublished: number; oldestCreatedAt: string | null }>;
}
