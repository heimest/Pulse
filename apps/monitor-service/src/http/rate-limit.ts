import type { FastifyReply, FastifyRequest } from "fastify";
import type { FixedWindowRateLimiter } from "@pulse/redis";

export async function enforceRateLimit(
  limiter: FixedWindowRateLimiter | undefined,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<boolean> {
  if (!limiter) {
    return true;
  }

  const subject =
    request.ip ||
    String(request.headers["x-forwarded-for"] ?? "anonymous")
      .split(",")[0]!
      .trim();
  const result = await limiter.take(subject);
  reply.header("x-ratelimit-limit", String(result.limit));
  reply.header("x-ratelimit-remaining", String(result.remaining));

  if (!result.allowed) {
    reply.header("retry-after", String(result.retryAfterSeconds));
    await reply.code(429).send({
      error: "rate limit exceeded",
      retryAfterSeconds: result.retryAfterSeconds,
    });
    return false;
  }

  return true;
}
