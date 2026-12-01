import { randomUUID } from "node:crypto";

export function resolveCorrelationId(
  headerValue: string | string[] | undefined,
): string {
  const raw = Array.isArray(headerValue) ? headerValue[0] : headerValue;
  if (typeof raw === "string" && raw.trim().length > 0) {
    return raw.trim();
  }
  return randomUUID();
}
