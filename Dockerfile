# syntax=docker/dockerfile:1.7
# UltraCyclingStats — Single-container multi-stage Dockerfile
# Supports linux/amd64 (VPS / x86 NAS) and linux/arm64 (Raspberry Pi 4/5 / ARM NAS)

# -----------------------------------------------------------------------------
# Stage 1: deps — Install dependencies & verify better-sqlite3 native binding
# -----------------------------------------------------------------------------
FROM node:22-slim AS deps

WORKDIR /app

# Build toolchain for native addons (better-sqlite3 fallback build on ARM64/x86_64)
RUN apt-get update && apt-get install -y --no-install-recommends \
    python3 \
    make \
    g++ \
    sqlite3 \
    ca-certificates \
  && rm -rf /var/lib/apt/lists/*

COPY package.json package-lock.json ./

# Ensure native scripts are allowed and verify better-sqlite3 loads cleanly;
# fall back to compiling from source with node-gyp if no matching prebuild exists.
RUN npm ci --ignore-scripts=false && \
    (node -e "const Database = require('better-sqlite3'); const db = new Database(':memory:'); if (db.prepare('SELECT 1 AS ok').get().ok !== 1) process.exit(1); db.close();" || \
    (cd node_modules/better-sqlite3 && npx --yes node-gyp rebuild --release --force_build=1 && cd /app && node -e "const Database = require('better-sqlite3'); const db = new Database(':memory:'); if (db.prepare('SELECT 1 AS ok').get().ok !== 1) process.exit(1); db.close();"))

# -----------------------------------------------------------------------------
# Stage 2: builder — Build Next.js standalone production bundle
# -----------------------------------------------------------------------------
FROM node:22-slim AS builder

WORKDIR /app

COPY --from=deps /app/node_modules ./node_modules
COPY . .

# Ensure public directory always exists for clean Stage 3 COPY
RUN mkdir -p /app/public

# Prevent telemetry, external network syncs, or leftover DB files in /app/data during build
ENV NEXT_TELEMETRY_DISABLED=1 \
    DISABLE_AUTO_SYNC=true \
    DATABASE_PATH=/tmp/build-placeholder.db

RUN npm run build && rm -f /tmp/build-placeholder.db /tmp/build-placeholder.db-wal /tmp/build-placeholder.db-shm

# Guarantee better-sqlite3 native binary (.node) is present inside standalone node_modules.
# better-sqlite3 v13 dynamically resolves prebuilds/linux-<arch>.node, which Next.js NFT
# tracing can omit. Copy only JS runtime files + compiled or target-arch Linux binary.
RUN ARCH="$(node -p process.arch)" && \
    TARGET_DIR="/app/.next/standalone/node_modules/better-sqlite3" && \
    rm -rf "${TARGET_DIR}" && \
    mkdir -p "${TARGET_DIR}" && \
    cp -r /app/node_modules/better-sqlite3/package.json \
          /app/node_modules/better-sqlite3/lib \
          "${TARGET_DIR}/" && \
    if [ -d /app/node_modules/better-sqlite3/build/Release ]; then \
      mkdir -p "${TARGET_DIR}/build" && \
      cp -r /app/node_modules/better-sqlite3/build/Release "${TARGET_DIR}/build/"; \
    fi && \
    if [ -f "/app/node_modules/better-sqlite3/prebuilds/linux-${ARCH}.node" ]; then \
      mkdir -p "${TARGET_DIR}/prebuilds" && \
      cp "/app/node_modules/better-sqlite3/prebuilds/linux-${ARCH}.node" "${TARGET_DIR}/prebuilds/"; \
    elif [ -d /app/node_modules/better-sqlite3/prebuilds ]; then \
      mkdir -p "${TARGET_DIR}/prebuilds" && \
      cp /app/node_modules/better-sqlite3/prebuilds/linux-*.node "${TARGET_DIR}/prebuilds/" 2>/dev/null || true; \
    fi

# -----------------------------------------------------------------------------
# Stage 3: runner — Minimal non-root production runtime
# -----------------------------------------------------------------------------
FROM node:22-slim AS runner

WORKDIR /app

# Only CA certificates (for outbound HTTPS sync) and tzdata (for TZ=Europe/Berlin);
# no curl needed thanks to Node 22 built-in fetch() healthcheck.
RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates \
    tzdata \
  && rm -rf /var/lib/apt/lists/*

# Non-root user/group (UID/GID 1001) and persistent SQLite data directory
RUN groupadd --system --gid 1001 nodejs && \
    useradd --system --uid 1001 --gid nodejs --home-dir /app --shell /usr/sbin/nologin nextjs && \
    mkdir -p /app/data && \
    chown -R nextjs:nodejs /app

COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static
COPY --from=builder --chown=nextjs:nodejs /app/public ./public

ENV NODE_ENV=production \
    HOSTNAME=0.0.0.0 \
    PORT=3000 \
    DATABASE_PATH=/app/data/ultracyclingstats.db \
    TZ=Europe/Berlin \
    SYNC_INTERVAL_HOURS=6 \
    DISABLE_AUTO_SYNC=false \
    NEXT_TELEMETRY_DISABLED=1

USER nextjs

# Smoke-test standalone better-sqlite3 native binding inside the final minimal image
RUN node -e "const Database = require('better-sqlite3'); const db = new Database(':memory:'); if (db.prepare('SELECT 1 AS ok').get().ok !== 1) process.exit(1); db.close();"

EXPOSE 3000

VOLUME ["/app/data"]

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]

CMD ["node", "server.js"]
