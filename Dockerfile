# syntax=docker/dockerfile:1.7
# ─────────────────────────────────────────────────────────────────────────────
# Canada Casting Studio — one Dockerfile for every image.
#   docker build --target service --build-arg SERVICE=auth-service -t ccs-auth-service .
#   docker build --target web -t ccs-web .
# The media-service image additionally contains ffmpeg (HLS transcoding).
# ─────────────────────────────────────────────────────────────────────────────
ARG NODE_IMAGE=node:22-alpine

# ── 1. All dependencies (for building) ──────────────────────────────────────
FROM ${NODE_IMAGE} AS deps
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages/shared/package.json packages/shared/
COPY services/api-gateway/package.json services/api-gateway/
COPY services/auth-service/package.json services/auth-service/
COPY services/account-service/package.json services/account-service/
COPY services/hiring-service/package.json services/hiring-service/
COPY services/payment-service/package.json services/payment-service/
COPY services/media-service/package.json services/media-service/
COPY apps/web/package.json apps/web/
RUN npm ci --no-audit --no-fund

# ── 2. Build shared, services and the web app ───────────────────────────────
FROM deps AS build
COPY tsconfig.base.json ./
COPY packages packages
COPY services services
COPY apps apps
RUN npm run build && mkdir -p services/api-gateway/migrations

# ── 3. Production-only dependencies ─────────────────────────────────────────
FROM deps AS prod-deps
RUN npm prune --omit=dev --no-audit --no-fund && npm cache clean --force

# ── 4. Backend service image ────────────────────────────────────────────────
FROM ${NODE_IMAGE} AS service
ARG SERVICE
# Label every image so clean-up on a shared server only ever touches ours.
LABEL com.canadacastingstudio.project="ccs"
RUN test -n "$SERVICE" || (echo "Build with --build-arg SERVICE=<service-dir>" && exit 1)
RUN if [ "$SERVICE" = "media-service" ]; then apk add --no-cache ffmpeg; fi
ENV NODE_ENV=production SERVICE=${SERVICE}
WORKDIR /app
COPY --from=prod-deps --chown=node:node /app ./
COPY --from=build --chown=node:node /app/packages/shared/dist packages/shared/dist
COPY --from=build --chown=node:node /app/services/${SERVICE}/dist services/${SERVICE}/dist
COPY --from=build --chown=node:node /app/services/${SERVICE}/migrations services/${SERVICE}/migrations
WORKDIR /app/services/${SERVICE}
USER node
STOPSIGNAL SIGTERM
CMD ["node", "dist/index.js"]

# ── 5. Web app served by Nginx (also the TLS / reverse proxy entry point) ───
FROM nginx:1.27-alpine AS web
LABEL com.canadacastingstudio.project="ccs"
# Two edge configurations; NGINX_ENVSUBST_TEMPLATE_DIR picks one at start:
#   standalone — this container owns ports 80/443 and terminates TLS itself
#   shared     — behind the server's own Nginx, plain HTTP on 127.0.0.1 only
COPY infra/nginx/templates-standalone /etc/nginx/templates-standalone
COPY infra/nginx/templates-shared /etc/nginx/templates-shared
COPY --from=build /app/apps/web/dist /usr/share/nginx/html
ENV DOMAIN=localhost CSP_EXTRA_SOURCES="" NGINX_ENVSUBST_TEMPLATE_DIR=/etc/nginx/templates-standalone
