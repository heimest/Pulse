FROM node:24-bookworm-slim@sha256:873f586f3794f52281bd039bf02c048a0be08fde619338f9941bad1eb6b34530 AS base
WORKDIR /app

FROM base AS builder
RUN npm install --global pnpm@12.11.2
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages/messaging/package.json packages/messaging/package.json
COPY apps/status-service/package.json apps/status-service/package.json
RUN pnpm install --frozen-lockfile
COPY packages/messaging packages/messaging
COPY apps/status-service/tsconfig.json apps/status-service/tsconfig.json
COPY apps/status-service/src apps/status-service/src
RUN pnpm --filter @pulse/messaging build \
    && pnpm --filter @pulse/status-service build \
    && pnpm --filter @pulse/status-service --prod deploy --legacy /out

FROM base AS runtime
ENV NODE_ENV=production
COPY --from=builder /out/package.json ./package.json
COPY --from=builder /out/node_modules ./node_modules
COPY --from=builder /out/dist ./dist
USER node
EXPOSE 3003
CMD ["node", "dist/server.js"]
