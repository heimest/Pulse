export const STATUS_FIELDS = [
  "monitorId",
  "name",
  "status",
  "lastCheckedAt",
] as const;

export type StatusValue = "UP" | "DOWN" | "UNKNOWN";

/**
 * Field projection for the status board.
 * Kept: identity, display name, availability, last check time.
 * Dropped from upstream events: url, intervalSeconds, httpStatusCode,
 * responseTimeMs, errorMessage.
 */
export interface StatusCard {
  monitorId: string;
  name: string;
  status: StatusValue;
  lastCheckedAt: string | null;
}

export interface StatusChange {
  card: StatusCard;
  previousStatus: StatusValue | null;
}

export interface StatusProjection {
  applyMonitorCreated(input: {
    monitorId: string;
    name: string;
  }): StatusChange | null;
  applyMonitorDeleted(monitorId: string): boolean;
  applyCheckCompleted(input: {
    monitorId: string;
    status: StatusValue;
    checkedAt: string;
  }): StatusChange | null;
  list(): StatusCard[];
  get(monitorId: string): StatusCard | null;
  stats(): { cards: number };
}

function card(input: StatusCard): StatusCard {
  return {
    monitorId: input.monitorId,
    name: input.name,
    status: input.status,
    lastCheckedAt: input.lastCheckedAt,
  };
}

export function createStatusProjection(): StatusProjection {
  const cards = new Map<string, StatusCard>();

  return {
    applyMonitorCreated({ monitorId, name }) {
      const existing = cards.get(monitorId);
      if (!existing) {
        const created = card({
          monitorId,
          name,
          status: "UNKNOWN",
          lastCheckedAt: null,
        });
        cards.set(monitorId, created);
        return { card: created, previousStatus: null };
      }
      existing.name = name;
      return null;
    },
    applyMonitorDeleted(monitorId) {
      return cards.delete(monitorId);
    },
    applyCheckCompleted({ monitorId, status, checkedAt }) {
      const existing = cards.get(monitorId);
      if (!existing) {
        const created = card({
          monitorId,
          name: "",
          status,
          lastCheckedAt: checkedAt,
        });
        cards.set(monitorId, created);
        return { card: created, previousStatus: null };
      }
      const previousStatus = existing.status;
      existing.lastCheckedAt = checkedAt;
      if (previousStatus === status) {
        return null;
      }
      existing.status = status;
      return { card: { ...existing }, previousStatus };
    },
    list() {
      return [...cards.values()].map((entry) => card(entry));
    },
    get(monitorId) {
      const found = cards.get(monitorId);
      return found ? card(found) : null;
    },
    stats() {
      return { cards: cards.size };
    },
  };
}
