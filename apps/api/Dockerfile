# Build from the root of the repository: docker build -f apps/api/Dockerfile .
FROM node:24-alpine AS build
RUN npm install -g pnpm@10.29.3
WORKDIR /app
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY apps/api/package.json ./apps/api/
RUN pnpm --filter @wellbeing/api deploy --prod --legacy /prod

# Node runs the TypeScript files directly, so there is no build step.
FROM node:24-alpine
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3000 DB_PATH=/data/wellbeing.sqlite
WORKDIR /app
COPY --from=build /prod/node_modules ./node_modules
COPY apps/api/package.json ./
COPY apps/api/migrations ./migrations
COPY apps/api/src ./src
RUN mkdir /data && chown node:node /data
USER node
VOLUME /data
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 CMD wget -qO- http://127.0.0.1:3000/health >/dev/null || exit 1
CMD ["node", "src/server.ts"]
