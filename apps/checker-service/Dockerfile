FROM node:24-bookworm-slim@sha256:873f586f3794f52281bd039bf02c048a0be08fde619338f9941bad1eb6b34530 AS base
WORKDIR /app

FROM base AS builder
RUN npm install --global pnpm@12.11.2
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages/contracts/package.json packages/contracts/package.json
COPY packages/messaging/package.json packages/messaging/package.json
COPY packages/outbox/package.json packages/outbox/package.json
COPY packages/kafka-bridge/package.json packages/kafka-bridge/package.json
COPY packages/redis/package.json packages/redis/package.json
COPY apps/checker-service/package.json apps/checker-service/package.json
RUN pnpm install --frozen-lockfile
COPY packages/contracts/proto packages/contracts/proto
COPY packages/messaging packages/messaging
COPY packages/outbox packages/outbox
COPY packages/kafka-bridge packages/kafka-bridge
COPY packages/redis packages/redis
COPY apps/checker-service/tsconfig.json apps/checker-service/tsconfig.json
COPY apps/checker-service/src apps/checker-service/src
RUN pnpm --filter @pulse/messaging build \
    && pnpm --filter @pulse/outbox build \
    && pnpm --filter @pulse/kafka-bridge build \
    && pnpm --filter @pulse/redis build \
    && pnpm --filter @pulse/checker-service build \
    && pnpm --filter @pulse/checker-service --prod deploy --legacy /out \
    && cp packages/contracts/proto/pulse.proto /out/pulse.proto

FROM base AS runtime
ENV NODE_ENV=production
COPY --from=builder /out/package.json ./package.json
COPY --from=builder /out/node_modules ./node_modules
COPY --from=builder /out/dist ./dist
COPY --from=builder /out/pulse.proto ./pulse.proto
USER node
EXPOSE 3001 50051
CMD ["node", "dist/server.js"]
