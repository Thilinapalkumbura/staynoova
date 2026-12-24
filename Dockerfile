# Production image for self-hosting (Hetzner). Railway doesn't use this file.
#   docker build -t staynoova .
# Stages: deps (all packages) → build (Next.js standalone) → migrate (runs database migrations) → app (small runtime).

FROM node:22-bookworm-slim AS base
# Prisma's engine needs OpenSSL; ca-certificates for HTTPS calls (email, storage, sign-in).
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
ENV NEXT_TELEMETRY_DISABLED=1
WORKDIR /app

# ---- all dependencies (postinstall runs `prisma generate`) ----
FROM base AS deps
COPY package.json package-lock.json ./
COPY prisma ./prisma
RUN npm ci --no-audit --no-fund

# ---- build ----
FROM deps AS build
COPY . .
# The public URL is baked into the security headers at build time (https → upgrade-insecure-requests).
ARG APP_URL=http://localhost:3000
# Secrets and the database are only needed at runtime (from .env.production), not to build.
ENV APP_URL=$APP_URL \
    BUILD_STANDALONE=1
RUN npm run build

# ---- one-shot tools: migrations, and creating the first admin (has the Prisma CLI and tsx) ----
FROM deps AS migrate
COPY prisma ./prisma
COPY scripts ./scripts
CMD ["npx", "prisma", "migrate", "deploy"]

# ---- runtime ----
FROM base AS app
ENV NODE_ENV=production \
    PORT=3000 \
    HOSTNAME=0.0.0.0
RUN mkdir -p /app/uploads && chown node:node /app/uploads
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
COPY --from=build --chown=node:node /app/public ./public
USER node
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=5s --start-period=30s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server.js"]
