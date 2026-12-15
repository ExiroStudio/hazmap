# syntax=docker/dockerfile:1

FROM node:24-slim AS base
ENV NODE_ENV=production
WORKDIR /app

FROM base AS deps
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ \
  && rm -rf /var/lib/apt/lists/*
RUN npm install -g bun@1.4.3
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile

FROM base AS builder
RUN npm install -g bun@1.4.3
COPY --from=deps /app/node_modules ./node_modules
COPY package.json bun.lock next.config.ts tsconfig.json ./
COPY src ./src
COPY public ./public
COPY drizzle ./drizzle
RUN mkdir -p /app/public
RUN bun run build

FROM node:24-slim AS runner
LABEL org.opencontainers.image.source="https://github.com/ExiroStudio/hazmap"
LABEL org.opencontainers.image.description="Hazmap - Peta Bengkel Hidup untuk Sistem Pelaporan K3 Bengkel Mobil"
LABEL org.opencontainers.image.licenses="MIT"

ENV NODE_ENV=production \
    PORT=3000 \
    HOSTNAME=0.0.0.0 \
    TZ=Asia/Jakarta \
    DATABASE_URL=file:/data/hazmap.db \
    UPLOAD_DIR=/data/uploads

WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends tzdata ffmpeg \
  && rm -rf /var/lib/apt/lists/* \
  && ln -snf /usr/share/zoneinfo/$TZ /etc/localtime && echo $TZ > /etc/timezone

RUN groupadd --system --gid 1001 hazmap \
  && useradd --system --uid 1001 --gid hazmap hazmap \
  && mkdir -p /data/uploads /data/uploads/audio \
  && chown -R hazmap:hazmap /data /app

COPY --from=builder --chown=hazmap:hazmap /app/.next/standalone ./
COPY --from=builder --chown=hazmap:hazmap /app/.next/static ./.next/static
COPY --from=builder --chown=hazmap:hazmap /app/public ./public
COPY --from=builder --chown=hazmap:hazmap /app/drizzle ./drizzle
COPY --chown=hazmap:hazmap scripts/reset-data.mjs ./scripts/reset-data.mjs

USER hazmap

EXPOSE 3000
VOLUME ["/data"]

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:3000/api/health').then((r)=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]

CMD ["node", "server.js"]
