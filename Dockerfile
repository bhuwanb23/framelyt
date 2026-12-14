# Framelyt multi-service image. One file, target selects the app.
FROM node:24-alpine AS base
RUN corepack enable && corepack prepare pnpm@11.9.0 --activate
WORKDIR /app

FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml turbo.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY apps/worker/package.json apps/worker/
COPY packages/ai-core/package.json packages/ai-core/
COPY packages/config/package.json packages/config/
COPY packages/database/package.json packages/database/
COPY packages/observability/package.json packages/observability/
COPY packages/shared/package.json packages/shared/
RUN pnpm install --frozen-lockfile

FROM deps AS build
COPY . .
RUN pnpm build

FROM base AS web
COPY --from=build /app/apps/web/.next apps/web/.next
COPY --from=build /app/apps/web/package.json apps/web/
COPY --from=build /app/apps/web/next.config.* apps/web/
COPY --from=build /app/node_modules node_modules
COPY --from=build /app/apps/web/node_modules apps/web/node_modules
WORKDIR /app/apps/web
EXPOSE 3000
CMD ["pnpm", "start"]

FROM base AS api
COPY --from=build /app/apps/api/dist apps/api/dist
COPY --from=build /app/apps/api/package.json apps/api/
COPY --from=build /app/packages/database/prisma packages/database/prisma
COPY --from=build /app/node_modules node_modules
COPY --from=build /app/apps/api/node_modules apps/api/node_modules
WORKDIR /app/apps/api
EXPOSE 4000
CMD ["node", "dist/main.js"]

FROM base AS worker
COPY --from=build /app/apps/worker/dist apps/worker/dist
COPY --from=build /app/apps/worker/package.json apps/worker/
COPY --from=build /app/node_modules node_modules
COPY --from=build /app/apps/worker/node_modules apps/worker/node_modules
WORKDIR /app/apps/worker
CMD ["node", "dist/main.js"]
