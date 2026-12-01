/**
 * Minimal in-process stand-in for Redis structure ops used in unit tests.
 * Not a full Redis emulator — only the commands Pulse exercises.
 */
export function createMemoryKv() {
  const strings = new Map<string, { value: string; expiresAt?: number }>();
  const hashes = new Map<string, Map<string, string>>();
  const sets = new Map<string, Set<string>>();
  const zsets = new Map<string, Map<string, number>>();
  const lists = new Map<string, string[]>();

  function alive(key: string): boolean {
    const entry = strings.get(key);
    if (!entry) {
      return true;
    }
    if (entry.expiresAt !== undefined && entry.expiresAt <= Date.now()) {
      strings.delete(key);
      return false;
    }
    return true;
  }

  return {
    async incr(key: string): Promise<number> {
      alive(key);
      const current = Number(strings.get(key)?.value ?? "0");
      const next = current + 1;
      strings.set(key, {
        value: String(next),
        expiresAt: strings.get(key)?.expiresAt,
      });
      return next;
    },
    async expire(key: string, seconds: number): Promise<boolean> {
      const entry = strings.get(key);
      if (!entry) {
        return false;
      }
      entry.expiresAt = Date.now() + seconds * 1000;
      return true;
    },
    async ttl(key: string): Promise<number> {
      const entry = strings.get(key);
      if (!entry) {
        return -2;
      }
      if (entry.expiresAt === undefined) {
        return -1;
      }
      const remaining = Math.ceil((entry.expiresAt - Date.now()) / 1000);
      if (remaining <= 0) {
        strings.delete(key);
        return -2;
      }
      return remaining;
    },
    async hSet(
      key: string,
      fieldOrObject: string | Record<string, string>,
      value?: string,
    ): Promise<number> {
      let hash = hashes.get(key);
      if (!hash) {
        hash = new Map();
        hashes.set(key, hash);
      }
      if (typeof fieldOrObject === "string") {
        const existed = hash.has(fieldOrObject);
        hash.set(fieldOrObject, value ?? "");
        return existed ? 0 : 1;
      }
      let added = 0;
      for (const [field, val] of Object.entries(fieldOrObject)) {
        if (!hash.has(field)) {
          added += 1;
        }
        hash.set(field, val);
      }
      return added;
    },
    async hGetAll(key: string): Promise<Record<string, string>> {
      const hash = hashes.get(key);
      if (!hash) {
        return {};
      }
      return Object.fromEntries(hash.entries());
    },
    async hDel(key: string, field: string): Promise<number> {
      const hash = hashes.get(key);
      if (!hash?.has(field)) {
        return 0;
      }
      hash.delete(field);
      if (hash.size === 0) {
        hashes.delete(key);
      }
      return 1;
    },
    async del(key: string): Promise<number> {
      let removed = 0;
      if (strings.delete(key)) removed += 1;
      if (hashes.delete(key)) removed += 1;
      if (sets.delete(key)) removed += 1;
      if (zsets.delete(key)) removed += 1;
      if (lists.delete(key)) removed += 1;
      return removed > 0 ? 1 : 0;
    },
    async sAdd(key: string, ...members: string[]): Promise<number> {
      let set = sets.get(key);
      if (!set) {
        set = new Set();
        sets.set(key, set);
      }
      let added = 0;
      for (const member of members) {
        if (!set.has(member)) {
          set.add(member);
          added += 1;
        }
      }
      return added;
    },
    async sRem(key: string, ...members: string[]): Promise<number> {
      const set = sets.get(key);
      if (!set) {
        return 0;
      }
      let removed = 0;
      for (const member of members) {
        if (set.delete(member)) {
          removed += 1;
        }
      }
      if (set.size === 0) {
        sets.delete(key);
      }
      return removed;
    },
    async sMembers(key: string): Promise<string[]> {
      return [...(sets.get(key) ?? [])];
    },
    async zAdd(
      key: string,
      entries:
        { score: number; value: string } | { score: number; value: string }[],
    ): Promise<number> {
      let zset = zsets.get(key);
      if (!zset) {
        zset = new Map();
        zsets.set(key, zset);
      }
      const list = Array.isArray(entries) ? entries : [entries];
      let added = 0;
      for (const entry of list) {
        if (!zset.has(entry.value)) {
          added += 1;
        }
        zset.set(entry.value, entry.score);
      }
      return added;
    },
    async zRangeWithScores(
      key: string,
      start: number,
      stop: number,
      options?: { REV?: boolean },
    ): Promise<{ value: string; score: number }[]> {
      const zset = zsets.get(key);
      if (!zset) {
        return [];
      }
      const sorted = [...zset.entries()].sort((a, b) =>
        options?.REV ? b[1] - a[1] : a[1] - b[1],
      );
      const end = stop < 0 ? sorted.length + stop + 1 : stop + 1;
      return sorted
        .slice(start, end)
        .map(([value, score]) => ({ value, score }));
    },
    async zRem(key: string, ...members: string[]): Promise<number> {
      const zset = zsets.get(key);
      if (!zset) {
        return 0;
      }
      let removed = 0;
      for (const member of members) {
        if (zset.delete(member)) {
          removed += 1;
        }
      }
      return removed;
    },
    async lPush(key: string, ...values: string[]): Promise<number> {
      let list = lists.get(key);
      if (!list) {
        list = [];
        lists.set(key, list);
      }
      list.unshift(...values);
      return list.length;
    },
    async lTrim(key: string, start: number, stop: number): Promise<string> {
      const list = lists.get(key);
      if (!list) {
        return "OK";
      }
      const end = stop < 0 ? list.length + stop + 1 : stop + 1;
      lists.set(key, list.slice(start, end));
      return "OK";
    },
    async lRange(key: string, start: number, stop: number): Promise<string[]> {
      const list = lists.get(key) ?? [];
      const end = stop < 0 ? list.length + stop + 1 : stop + 1;
      return list.slice(start, end);
    },
    async set(key: string, value: string): Promise<string> {
      strings.set(key, { value });
      return "OK";
    },
    async get(key: string): Promise<string | null> {
      if (!alive(key)) {
        return null;
      }
      return strings.get(key)?.value ?? null;
    },
  };
}

export type MemoryKv = ReturnType<typeof createMemoryKv>;
