# Wandelgang single-container image: built PWA (packages/web/dist), minified server bundle and its page thread
# (dist-server/server.cjs, parseWorker.cjs), bundled LMU Roomfinder seed, and only the single native runtime dependency
# (better-sqlite3). Total runtime RAM stays around 60-120 MB for 2-5 EUR/month VPS hosting.

# Stage 1: build web PWA and server bundle on the host build platform (identical output for x64 and arm64).
FROM --platform=$BUILDPLATFORM node:26-alpine@sha256:6bd9ab43c0ec0190ca7b2d193906cb8b7edf6e7f4afa43ddeccd6452710bffb5 AS builder
WORKDIR /app
RUN apk add --no-cache python3 make g++
COPY package*.json ./
COPY packages/shared/package.json ./packages/shared/package.json
COPY packages/server/package.json ./packages/server/package.json
COPY packages/web/package.json ./packages/web/package.json
RUN npm ci
COPY . .
RUN npm run build

# Stage 2: install better-sqlite3 for the target architecture matching package-lock.json and strip unused prebuilds.
FROM node:26-alpine@sha256:6bd9ab43c0ec0190ca7b2d193906cb8b7edf6e7f4afa43ddeccd6452710bffb5 AS deps
WORKDIR /deps
RUN apk add --no-cache python3 make g++
COPY package-lock.json ./
RUN VERSION=$(node -p "require('./package-lock.json').packages['node_modules/better-sqlite3'].version") && \
    echo '{"name":"wandelgang-runtime-deps","private":true,"allowScripts":{"better-sqlite3":true}}' > package.json && \
    npm install --omit=dev --no-audit --no-fund "better-sqlite3@${VERSION}" && \
    mkdir -p /out/node_modules && \
    cp -r node_modules/better-sqlite3 /out/node_modules/ && \
    cd /out/node_modules/better-sqlite3 && \
    KEEP=$(node -p "require('path').basename(require('./lib/binding.js').getPrebuildPath() || '')") && \
    test -n "$KEEP" && \
    find prebuilds -type f ! -name "$KEEP" -delete && \
    rm -rf deps src build && \
    node -e "new (require('/out/node_modules/better-sqlite3'))(':memory:').prepare('select 1').get()"

# Stage 3: hardened minimal runtime image.
FROM node:26-alpine@sha256:6bd9ab43c0ec0190ca7b2d193906cb8b7edf6e7f4afa43ddeccd6452710bffb5 AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3000
ENV HOST=0.0.0.0
ENV DATABASE_PATH=/app/data/wandelgang.db
ENV WEB_DIST_DIR=/app/packages/web/dist

# The runtime needs node and nothing that installs code: npm, npx, corepack, yarn and apk are removed, so code that
# gets in finds fewer tools. Nothing at runtime calls them (CMD and HEALTHCHECK run node).
RUN addgroup -g 1001 -S nodejs && \
    adduser -S nodejs -u 1001 -G nodejs && \
    mkdir -p /app/data && \
    chown nodejs:nodejs /app/data && \
    rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack \
      /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack /usr/local/bin/yarn /usr/local/bin/yarnpkg /opt/yarn-* && \
    apk --purge del apk-tools

COPY --from=deps /out/node_modules ./node_modules
COPY --from=builder /app/VERSION ./VERSION
COPY --from=builder /app/dist-server/server.cjs ./dist-server/server.cjs
COPY --from=builder /app/dist-server/parseWorker.cjs ./dist-server/parseWorker.cjs
COPY --from=builder /app/packages/web/dist ./packages/web/dist
COPY --from=builder /app/packages/server/src/data/roomfinder.json ./data-seed/roomfinder.json
COPY --from=builder /app/packages/server/src/data/catalog ./data-seed/catalog

USER nodejs
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 3000) + '/api/health').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "dist-server/server.cjs"]
