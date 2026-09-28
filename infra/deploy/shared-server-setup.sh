#!/bin/sh
# Prepare a SHARED server (one that already runs other sites and containers) for
# Canada Casting Studio. Run as root:  sh shared-server-setup.sh "<deploy public key>"
#
# What it does — and nothing else:
#   * creates the `deploy` user (if missing) and adds it to the docker group
#   * adds the given public key to /home/deploy/.ssh/authorized_keys (once)
#   * creates /opt/ccs owned by deploy
#   * checks Docker and Docker Compose are present
#
# What it never does: install or upgrade packages, restart or reconfigure Docker,
# touch the firewall (ufw), SSH settings, Nginx, or any existing container.
# For a server dedicated to this platform, use server-setup.sh instead.
set -eu

KEY="${1:-}"
[ "$(id -u)" = "0" ] || { echo "Run as root"; exit 1; }
[ -n "$KEY" ] || { echo 'Usage: sh shared-server-setup.sh "ssh-ed25519 AAAA... github-actions-deploy"'; exit 1; }
case "$KEY" in ssh-*|ecdsa-*) ;; *) echo "That does not look like a public key (use the .pub file)"; exit 1 ;; esac

echo "==> Checking Docker (read-only)"
command -v docker >/dev/null || { echo "Docker is not installed — stopping, nothing changed"; exit 1; }
docker compose version || { echo "Docker Compose v2 plugin missing — stopping, nothing changed"; exit 1; }
getent group docker >/dev/null || { echo "No docker group — stopping, nothing changed"; exit 1; }

echo "==> deploy user"
if id deploy >/dev/null 2>&1; then
  echo "deploy user already exists"
else
  useradd --create-home --shell /bin/bash deploy
  echo "created deploy user (no password; key login only)"
fi
id -nG deploy | tr ' ' '\n' | grep -qx docker || usermod -aG docker deploy

echo "==> SSH key"
install -d -m 700 -o deploy -g deploy /home/deploy/.ssh
touch /home/deploy/.ssh/authorized_keys
grep -qxF "$KEY" /home/deploy/.ssh/authorized_keys || echo "$KEY" >> /home/deploy/.ssh/authorized_keys
chown deploy:deploy /home/deploy/.ssh/authorized_keys
chmod 600 /home/deploy/.ssh/authorized_keys

echo "==> /opt/ccs"
install -d -m 750 -o deploy -g deploy /opt/ccs
install -d -m 700 -o deploy -g deploy /opt/ccs/certs

echo "==> Done. Nothing else on this server was changed."
echo "    Next: test from your computer:  ssh -i ~/.ssh/ccs_deploy deploy@<server-ip> docker ps"
