#!/bin/sh
# Canada Casting Studio — PREVIEW on a server's IP and port (plain HTTP, TEST DATA ONLY).
# Run from a git checkout of the repository, as root or a member of the docker group:
#
#   sh infra/preview/preview.sh up <server-ip> [port]   build + start (port default 18090)
#   sh infra/preview/preview.sh info                    show the address and test logins
#   sh infra/preview/preview.sh admin <email>           replace the admin (asks for the password;
#                                                       the old admin is deactivated and signed out)
#   sh infra/preview/preview.sh status | logs [service]
#   sh infra/preview/preview.sh down                    stop the preview (keeps its test data)
#   sh infra/preview/preview.sh destroy                 stop it and delete its test data
#
# Everything belongs to the separate Compose project "ccs-preview": its own containers,
# volumes and private network (172.30.51.0/24), with CPU/memory caps. It never stops,
# restarts or changes anything else on the server. Settings are in .env.preview (git-ignored).
set -eu
cd "$(dirname "$0")/../.."
ENV_FILE=.env.preview
PROJECT=ccs-preview

dc() { docker compose -p "$PROJECT" --env-file "$ENV_FILE" -f docker-compose.yml -f infra/preview/docker-compose.preview.yml "$@"; }
val() { sed -n "s/^$1=//p" "$ENV_FILE" | tail -n 1; }
need_env() { [ -f "$ENV_FILE" ] || { echo "No $ENV_FILE yet — run: sh infra/preview/preview.sh up <server-ip> [port]"; exit 1; }; }

make_env() {
  ip="$1"; port="$2"; url="http://$ip:$port"
  tmp="$(mktemp -d)"
  openssl ecparam -name prime256v1 -genkey -noout -out "$tmp/ec.pem" 2>/dev/null
  openssl pkcs8 -topk8 -nocrypt -in "$tmp/ec.pem" -out "$tmp/private.pem"
  openssl ec -in "$tmp/ec.pem" -pubout -out "$tmp/public.pem" 2>/dev/null
  priv="$(openssl base64 -A -in "$tmp/private.pem")"
  pub="$(openssl base64 -A -in "$tmp/public.pem")"
  rm -rf "$tmp"
  umask 077
  cat > "$ENV_FILE" <<EOF
# PREVIEW settings (generated $(date -u +%Y-%m-%d)). Test data only — never production values.
APP_ENV=staging
LOG_LEVEL=info
COMPOSE_PROFILES=shared
REGISTRY=ccs-preview
IMAGE_TAG=local
CCS_SUBNET=172.30.51.0/24
PREVIEW_PORT=$port
DOMAIN=preview
PUBLIC_WEB_URL=$url
CORS_ORIGINS=$url
CSP_EXTRA_SOURCES=https://images.unsplash.com
INTERNAL_API_KEY=$(openssl rand -hex 32)
JWT_PRIVATE_KEY_B64=$priv
JWT_PUBLIC_KEY_B64=$pub
JWT_ISSUER=$url
POSTGRES_USER=ccs
POSTGRES_PASSWORD=$(openssl rand -hex 24)
S3_REGION=ca-central-1
S3_BUCKET=ccs-media-preview
S3_ENDPOINT=http://seaweed:8333
S3_PUBLIC_ENDPOINT=$url
S3_FORCE_PATH_STYLE=true
S3_ACCESS_KEY_ID=preview$(openssl rand -hex 8)
S3_SECRET_ACCESS_KEY=$(openssl rand -hex 24)
S3_SSE=
PAYMENT_PROVIDER=mock
SMTP_HOST=mailpit
SMTP_PORT=1025
SMTP_SECURE=false
MAIL_FROM="Canada Casting Studio (preview) <no-reply@preview.test>"
MAILPIT_PASSWORD=$(openssl rand -hex 10)
BACKUP_S3_BUCKET=unused
SEED_ADMIN_EMAIL=admin@preview.test
SEED_ADMIN_PASSWORD=Preview-$(openssl rand -hex 6)-7
EOF
  echo "==> Wrote $ENV_FILE (fresh test secrets)"
}

info() {
  need_env
  url="$(val PUBLIC_WEB_URL)"
  echo ""
  echo "  Preview:        $url"
  echo "  Admin sign-in:  $url/admin/login"
  if [ -n "$(val SEED_ADMIN_PASSWORD)" ]; then
    echo "                  $(val SEED_ADMIN_EMAIL)  /  $(val SEED_ADMIN_PASSWORD)"
  else
    echo "                  $(val SEED_ADMIN_EMAIL)  /  (the password you set with: preview.sh admin)"
  fi
  if [ "$(val SMTP_HOST)" = "mailpit" ]; then
    echo "  Test mailbox:   $url/mailpit/   (sign-up codes; user: preview  password: $(val MAILPIT_PASSWORD))"
  else
    echo "  Email:          real emails sent through $(val SMTP_HOST) (login $(val SMTP_USER), sender $(val MAIL_FROM))"
  fi
  echo "  Payments are simulated. Plain HTTP — use made-up accounts and test data only."
  echo ""
}

healthy() {
  port="$(val PREVIEW_PORT)"; i=0
  while [ $i -lt 60 ]; do
    curl -fsS -m 5 "http://127.0.0.1:$port/healthz" >/dev/null 2>&1 && return 0
    i=$((i + 1)); sleep 5
  done
  return 1
}

case "${1:-}" in
  up)
    if [ ! -f "$ENV_FILE" ]; then
      [ -n "${2:-}" ] || { echo "Usage: sh infra/preview/preview.sh up <server-ip> [port]"; exit 1; }
      make_env "$2" "${3:-18090}"
    fi
    port="$(val PREVIEW_PORT)"
    # Refuse a port that something else on the server already uses.
    if command -v ss >/dev/null && ss -tlnH "( sport = :$port )" | grep -q . && [ -z "$(dc ps -q web 2>/dev/null)" ]; then
      echo "Port $port is already used by something else on this server — nothing was started."
      echo "Pick a free port: delete $ENV_FILE and run: sh infra/preview/preview.sh up <server-ip> <port>"
      exit 1
    fi
    echo "==> Building the preview images (5–10 minutes the first time; other services keep running)"
    dc build
    echo "==> Starting the preview (project $PROJECT only)"
    dc up -d --remove-orphans
    # Recreate the edge container too: its Nginx resolves the gateway's address once at start,
    # so after the backends are recreated it would keep returning HTML 502 pages for /api.
    # Recreating (not just restarting) also picks up changed settings such as PUBLIC_WEB_URL.
    dc up -d --force-recreate --no-deps web
    echo "==> Waiting for it to become healthy"
    healthy || { echo "!! Not healthy yet — see: sh infra/preview/preview.sh logs"; dc ps; exit 1; }
    if [ ! -f .preview-seeded ]; then
      echo "==> First run: creating the admin, legal documents, forms and roles"
      dc run --rm -T auth node dist/seed.js
      dc run --rm -T account node dist/seed.js
      dc run --rm -T hiring node dist/seed.js
      touch .preview-seeded
    fi
    docker image prune -f --filter "label=com.canadacastingstudio.project=ccs" >/dev/null
    echo "==> Preview is running"
    info
    ;;
  info) info ;;
  admin)
    need_env
    new_email="${2:-}"
    [ -n "$new_email" ] || { echo "Usage: sh infra/preview/preview.sh admin <email>"; exit 1; }
    printf 'New admin password (at least 10 characters, with a letter and a number): '
    stty -echo 2>/dev/null || true; read -r pw; stty echo 2>/dev/null || true; echo
    printf 'Type it again: '
    stty -echo 2>/dev/null || true; read -r pw2; stty echo 2>/dev/null || true; echo
    [ "$pw" = "$pw2" ] || { echo "The two passwords differ — nothing changed."; exit 1; }
    NEW_ADMIN_EMAIL="$new_email" NEW_ADMIN_PASSWORD="$pw" dc run --rm -T -e NEW_ADMIN_EMAIL -e NEW_ADMIN_PASSWORD auth node dist/set-admin.js
    # Keep the settings file in step: the new email, and no stored admin password.
    sed -i.bak -e "s|^SEED_ADMIN_EMAIL=.*|SEED_ADMIN_EMAIL=$new_email|" -e '/^SEED_ADMIN_PASSWORD=/d' "$ENV_FILE" && rm -f "$ENV_FILE.bak"
    echo "==> Sign in at $(val PUBLIC_WEB_URL)/admin/login as $new_email"
    ;;
  status) need_env; dc ps ;;
  logs) need_env; shift; dc logs --tail=100 "$@" ;;
  down) need_env; dc down; echo "==> Preview stopped (test data kept)" ;;
  destroy) need_env; dc down -v; rm -f .preview-seeded; echo "==> Preview and its test data removed ($ENV_FILE kept)" ;;
  *) sed -n '2,12p' "$0"; exit 1 ;;
esac
