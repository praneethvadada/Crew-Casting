#!/bin/sh
# Zero-fuss deploy on the VPS (run from /opt/ccs; CI calls it after pushing images).
#   ./deploy.sh <image-tag>      deploy that version (git SHA from CI)
#   ./deploy.sh rollback         go back to the previously deployed version
# Pulls images, restarts changed containers (migrations run on start), waits for
# /healthz and automatically rolls back if the new version is not healthy.
#
# Only ever touches this project's containers and images (compose project "ccs",
# images labelled com.canadacastingstudio.project=ccs) — safe on a shared server.
set -eu
cd "$(dirname "$0")"

[ -f .env ] || { echo "Missing /opt/ccs/.env (copy .env.production.example)"; exit 1; }

env_value() { sed -n "s/^$1=//p" .env | tail -n 1; }

# Edge mode must be stated explicitly — guessing wrong on a shared server would
# try to take ports 80/443 from the server's own Nginx.
#   standalone  our Nginx on 80/443 (server used only for this platform)
#   shared      127.0.0.1:CCS_HTTP_PORT behind the server's own Nginx
[ -n "$(env_value COMPOSE_PROFILES)" ] || { echo "Set COMPOSE_PROFILES=shared or COMPOSE_PROFILES=standalone in .env"; exit 1; }
case ",$(env_value COMPOSE_PROFILES)," in
  *,shared,*)
    HEALTH_URL="http://127.0.0.1:$(env_value CCS_HTTP_PORT | grep . || echo 18080)/healthz" ;;
  *)
    HEALTH_URL="http://127.0.0.1/healthz"
    [ -f certs/origin.pem ] && [ -f certs/origin.key ] || { echo "Missing certs/origin.pem / certs/origin.key (Cloudflare origin certificate)"; exit 1; } ;;
esac

CURRENT="$(cat .deployed-tag 2>/dev/null || true)"
PREVIOUS="$(cat .previous-tag 2>/dev/null || true)"
TAG="${1:?usage: deploy.sh <image-tag> | rollback}"
if [ "$TAG" = "rollback" ]; then
  [ -n "$PREVIOUS" ] || { echo "No previous version recorded"; exit 1; }
  TAG="$PREVIOUS"
fi

set_tag() {
  if grep -q '^IMAGE_TAG=' .env; then sed -i.bak "s/^IMAGE_TAG=.*/IMAGE_TAG=$1/" .env && rm -f .env.bak; else echo "IMAGE_TAG=$1" >> .env; fi
}

healthy() {
  i=0
  while [ $i -lt 40 ]; do
    if curl -fsS -m 5 "$HEALTH_URL" >/dev/null 2>&1; then return 0; fi
    i=$((i + 1)); sleep 5
  done
  return 1
}

release() {
  echo "==> Deploying $1"
  set_tag "$1"
  IMAGE_TAG="$1" docker compose pull --quiet
  IMAGE_TAG="$1" docker compose up -d --remove-orphans
}

release "$TAG"
if healthy; then
  if [ "$CURRENT" != "$TAG" ]; then
    [ -n "$CURRENT" ] && echo "$CURRENT" > .previous-tag
    echo "$TAG" > .deployed-tag
  fi
  # Remove only our own unused images; never anything belonging to other projects.
  docker image prune -f --filter "label=com.canadacastingstudio.project=ccs" >/dev/null
  echo "==> $TAG is live and healthy"
else
  echo "!! $TAG failed its health check"
  docker compose ps
  docker compose logs --tail=80 gateway auth account hiring payment media || true
  if [ -n "$CURRENT" ] && [ "$CURRENT" != "$TAG" ]; then
    echo "==> Rolling back to $CURRENT"
    release "$CURRENT"
    healthy && echo "==> Rolled back to $CURRENT" || echo "!! Rollback is not healthy either — investigate now"
  fi
  exit 1
fi
