# syntax=docker/dockerfile:1.7
# ---------- Étape 1 : build (frontend Vite + backend TypeScript) ----------
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY server/package.json server/
COPY web/package.json web/
RUN npm ci --no-audit --no-fund
COPY tsconfig.base.json ./
COPY server ./server
COPY web ./web
RUN npm run build

# ---------- Étape 2 : dépendances de production du backend seulement ----------
FROM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
COPY server/package.json server/
COPY web/package.json web/
RUN npm ci --omit=dev --no-audit --no-fund -w server --include-workspace-root=false \
    && npm cache clean --force

# ---------- Étape 3 : image finale ----------
FROM node:22-alpine
ARG PUID=99
ARG PGID=100
ENV NODE_ENV=production \
    PORT=3080 \
    HOST=0.0.0.0 \
    WEB_DIST=/app/web/dist \
    MODS_DIR=/data/mods \
    BACKUPS_DIR=/data/backups \
    STATE_DIR=/data/state
WORKDIR /app
# Utilisateur non-root aligné sur Unraid (nobody:users = 99:100 par défaut)
RUN set -eux; \
    if ! getent group "$PGID" >/dev/null; then addgroup -g "$PGID" sfadmin; fi; \
    if ! getent passwd "$PUID" >/dev/null; then adduser -D -H -u "$PUID" -G "$(getent group "$PGID" | cut -d: -f1)" sfadmin; fi
COPY --from=deps  /app/node_modules ./node_modules
COPY --from=build /app/package.json ./package.json
COPY --from=build /app/server/package.json ./server/package.json
COPY --from=build /app/server/dist ./server/dist
COPY --from=build /app/web/dist ./web/dist
RUN mkdir -p /data/state && chown ${PUID}:${PGID} /data/state
USER ${PUID}:${PGID}
EXPOSE 3080
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- "http://127.0.0.1:${PORT}/api/health" >/dev/null || exit 1
CMD ["node", "server/dist/index.js"]
