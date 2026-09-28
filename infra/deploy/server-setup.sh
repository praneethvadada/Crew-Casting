#!/bin/sh
# One-time preparation of a fresh Ubuntu 24.04 VPS (Hostinger). Run as root:
#   curl -fsSL https://raw.githubusercontent.com/<owner>/<repo>/main/infra/deploy/server-setup.sh | sh
# or copy it over and `sh server-setup.sh`. Safe to re-run.
set -eu

DEPLOY_USER="${DEPLOY_USER:-deploy}"

echo "==> System updates and unattended security upgrades"
apt-get update -y
apt-get upgrade -y
apt-get install -y ca-certificates curl ufw fail2ban unattended-upgrades
dpkg-reconfigure -f noninteractive unattended-upgrades

echo "==> Docker Engine + compose plugin"
if ! command -v docker >/dev/null 2>&1; then
  curl -fsSL https://get.docker.com | sh
fi
cat >/etc/docker/daemon.json <<'JSON'
{ "log-driver": "json-file", "log-opts": { "max-size": "10m", "max-file": "5" }, "live-restore": true }
JSON
systemctl restart docker

echo "==> Deploy user ($DEPLOY_USER) — SSH key login only"
id "$DEPLOY_USER" >/dev/null 2>&1 || adduser --disabled-password --gecos "" "$DEPLOY_USER"
usermod -aG docker "$DEPLOY_USER"
mkdir -p "/home/$DEPLOY_USER/.ssh" /opt/ccs/certs /opt/ccs/infra/postgres
chmod 700 "/home/$DEPLOY_USER/.ssh"
touch "/home/$DEPLOY_USER/.ssh/authorized_keys"
chmod 600 "/home/$DEPLOY_USER/.ssh/authorized_keys"
chown -R "$DEPLOY_USER:$DEPLOY_USER" "/home/$DEPLOY_USER/.ssh" /opt/ccs
chmod 700 /opt/ccs/certs

echo "==> SSH hardening (no passwords, no root login)"
if [ -s "/home/$DEPLOY_USER/.ssh/authorized_keys" ]; then
  sed -i 's/^#\?PasswordAuthentication .*/PasswordAuthentication no/; s/^#\?PermitRootLogin .*/PermitRootLogin no/' /etc/ssh/sshd_config
  systemctl reload ssh || systemctl reload sshd || true
else
  echo "   Skipped: add an SSH public key to /home/$DEPLOY_USER/.ssh/authorized_keys first, then re-run this script."
fi

echo "==> Firewall: SSH, HTTP, HTTPS only"
ufw default deny incoming
ufw default allow outgoing
ufw allow OpenSSH
ufw allow 80/tcp
ufw allow 443/tcp
ufw --force enable

cat <<EOF

Server ready. Next steps (see docs/11-deployment.md):
  1. Add the CI deploy public key to /home/$DEPLOY_USER/.ssh/authorized_keys (and your own key!)
     — password login is now disabled, so make sure a key works before logging out.
  2. Put the Cloudflare origin certificate in /opt/ccs/certs/origin.pem and origin.key
  3. Create /opt/ccs/.env from .env.production.example
  4. Push to main (or run the Deploy workflow) — CI copies the compose file and deploys.
EOF
