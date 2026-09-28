#!/bin/sh
# Zero-fuss deploy on the VPS (run from /opt/ccs; CI calls it after pushing images).
#   ./deploy.sh <image-tag>      deploy that version (git SHA from CI)
#   ./deploy.sh rollback         go back to the previously deployed version
# Pulls images, restarts changed containers (migrations run on start), waits for
# /healthz and automatically rolls back if the new version is not healthy.
set -eu
cd "$(dirname "$0")"

[ -f .env ] || { echo "Missing /opt/ccs/.env (copy .env.production.example)"; exit 1; }
[ -f certs/origin.pem ] && [ -f certs/origin.key ] || { echo "Missing certs/origin.pem / certs/origin.key (Cloudflare origin certificate)"; exit 1; }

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
    if curl -fsS -m 5 http://127.0.0.1/healthz >/dev/null 2>&1; then return 0; fi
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
  docker image prune -f >/dev/null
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
