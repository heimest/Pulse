/**
 * In-memory processed-event set for a single process.
 * Production services should prefer a durable store keyed by eventId.
 */
export function createProcessedEventSet(maxSize = 10_000) {
  const seen = new Set<string>();

  return {
    has(eventId: string): boolean {
      return seen.has(eventId);
    },
    add(eventId: string): void {
      seen.add(eventId);
      if (seen.size > maxSize) {
        const first = seen.values().next().value;
        if (first !== undefined) {
          seen.delete(first);
        }
      }
    },
  };
}
