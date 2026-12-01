import {
  createMemoryOutboxStore,
  createPostgresOutboxStore,
  type OutboxStore,
} from "@pulse/outbox";
import type { MonitorStore } from "../domain/types.js";
import { createMemoryStore } from "./memory.js";
import { createPostgresStore, MONITOR_OUTBOX_PRODUCER } from "./postgres.js";

export interface CreatedStore {
  store: MonitorStore;
  outbox: OutboxStore;
  closeOutbox(): Promise<void>;
}

export async function createStore(
  databaseUrl = process.env.DATABASE_URL,
): Promise<CreatedStore> {
  if (databaseUrl) {
    const outbox = await createPostgresOutboxStore(
      databaseUrl,
      MONITOR_OUTBOX_PRODUCER,
    );
    const store = await createPostgresStore(databaseUrl, outbox);
    return {
      store,
      outbox,
      async closeOutbox() {
        await outbox.close();
      },
    };
  }

  const outbox = createMemoryOutboxStore();
  return {
    store: createMemoryStore(outbox),
    outbox,
    async closeOutbox() {
      // memory outbox has nothing to close
    },
  };
}
