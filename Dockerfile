# AfterClass web app + worker + database scripts in one image.
# Build from the repository root:  docker build -t afterclass .
FROM node:22-bookworm-slim

ENV NEXT_TELEMETRY_DISABLED=1
WORKDIR /app

# Install dependencies first so this layer is cached between code changes.
# The mobile app is not part of the server image; its manifest is replaced by a stub.
COPY package.json package-lock.json ./
COPY apps/web/package.json apps/web/
COPY packages/core/package.json packages/core/
COPY packages/server/package.json packages/server/
COPY packages/design-tokens/package.json packages/design-tokens/
COPY packages/api-client/package.json packages/api-client/
RUN npm ci --no-audit --no-fund \
      --workspace @afterclass/web --workspace @afterclass/server --workspace @afterclass/core \
      --workspace @afterclass/design-tokens --workspace @afterclass/api-client --include-workspace-root

COPY tsconfig.base.json ./
COPY apps/web apps/web
COPY packages packages
COPY supabase supabase

ENV NODE_ENV=production
RUN npm run build -w @afterclass/web

# Private uploads and generated demo credentials live on mounted volumes.
RUN mkdir -p /data/storage /app/.data && chown -R node:node /data /app/.data /app/apps/web/.next
USER node
EXPOSE 3000
CMD ["npm", "run", "start", "-w", "@afterclass/web", "--", "--port", "3000", "--hostname", "0.0.0.0"]
