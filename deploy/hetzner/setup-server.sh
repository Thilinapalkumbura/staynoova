#!/usr/bin/env bash
# One-time setup of a fresh Hetzner server (Ubuntu 24.04). Run as root:
#   curl -fsSL https://raw.githubusercontent.com/<you>/<repo>/main/deploy/hetzner/setup-server.sh -o setup.sh
#   bash setup.sh
# or copy it over with scp. Safe to run again.
#
# What it does:
#  - installs Docker, a firewall (only SSH, HTTP, HTTPS open) and fail2ban (blocks SSH password guessing)
#  - turns on automatic security updates, with a reboot at 04:00 UTC when one needs it
#  - creates the "deploy" user (GitHub Actions logs in as it) with your SSH key
#  - turns off SSH passwords and root login: from then on, log in as deploy with your key
#  - adds swap (helps the app build on a 4 GB server) and log size limits
#  - creates /opt/staynoova and schedules the nightly database backup
set -euo pipefail

[[ $EUID -eq 0 ]] || { echo "Run as root." >&2; exit 1; }
# shellcheck source=/dev/null
. /etc/os-release
[[ "${ID:-}" == "ubuntu" ]] || echo "Warning: written for Ubuntu 24.04; this is ${PRETTY_NAME:-unknown}." >&2

DEPLOY_USER=deploy
BASE=/opt/staynoova
step() { printf '\n==> %s\n' "$*"; }

step "Updating the system"
export DEBIAN_FRONTEND=noninteractive
apt-get update -q
apt-get -y -q upgrade
apt-get -y -q install ca-certificates curl ufw fail2ban unattended-upgrades rsync gzip

step "Installing Docker"
if ! command -v docker >/dev/null; then
  install -m 0755 -d /etc/apt/keyrings
  curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
  chmod a+r /etc/apt/keyrings/docker.asc
  echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu ${VERSION_CODENAME} stable" \
    > /etc/apt/sources.list.d/docker.list
  apt-get update -q
  apt-get -y -q install docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
fi
# Limit container log sizes so logs can't fill the disk.
cat > /etc/docker/daemon.json <<'JSON'
{ "log-driver": "local", "log-opts": { "max-size": "20m", "max-file": "5" } }
JSON
systemctl enable --now docker
systemctl restart docker

step "Creating the '$DEPLOY_USER' user"
id "$DEPLOY_USER" >/dev/null 2>&1 || adduser --disabled-password --gecos "" "$DEPLOY_USER"
usermod -aG docker "$DEPLOY_USER"
install -d -m 700 -o "$DEPLOY_USER" -g "$DEPLOY_USER" "/home/$DEPLOY_USER/.ssh"
if [[ -s /root/.ssh/authorized_keys ]]; then
  # Keep keys already added (e.g. the GitHub Actions key) and add root's.
  touch "/home/$DEPLOY_USER/.ssh/authorized_keys"
  sort -u /root/.ssh/authorized_keys "/home/$DEPLOY_USER/.ssh/authorized_keys" -o "/home/$DEPLOY_USER/.ssh/authorized_keys"
fi
chown "$DEPLOY_USER:$DEPLOY_USER" "/home/$DEPLOY_USER/.ssh/authorized_keys" 2>/dev/null || true
chmod 600 "/home/$DEPLOY_USER/.ssh/authorized_keys" 2>/dev/null || true
[[ -s "/home/$DEPLOY_USER/.ssh/authorized_keys" ]] ||
  { echo "No SSH key found in /root/.ssh/authorized_keys. Add your key when creating the server, then run this again." >&2; exit 1; }

step "Locking down SSH (keys only, no root login)"
cat > /etc/ssh/sshd_config.d/99-staynoova.conf <<'CONF'
PasswordAuthentication no
KbdInteractiveAuthentication no
PermitRootLogin no
PubkeyAuthentication yes
MaxAuthTries 3
X11Forwarding no
CONF
sshd -t
systemctl reload ssh 2>/dev/null || systemctl reload sshd

step "Firewall: only SSH (22), HTTP (80) and HTTPS (443)"
ufw --force reset >/dev/null
ufw default deny incoming
ufw default allow outgoing
ufw limit 22/tcp comment "SSH (rate limited)"
ufw allow 80/tcp comment "HTTP"
ufw allow 443/tcp comment "HTTPS"
ufw --force enable

step "fail2ban (bans IPs that keep failing SSH logins)"
cat > /etc/fail2ban/jail.d/staynoova.conf <<'CONF'
[sshd]
enabled = true
backend = systemd
maxretry = 5
bantime = 1h
CONF
systemctl enable --now fail2ban
systemctl restart fail2ban

step "Automatic security updates (reboot at 04:00 UTC when needed)"
cat > /etc/apt/apt.conf.d/20auto-upgrades <<'CONF'
APT::Periodic::Update-Package-Lists "1";
APT::Periodic::Unattended-Upgrade "1";
APT::Periodic::AutocleanInterval "7";
CONF
cat > /etc/apt/apt.conf.d/52staynoova-upgrades <<'CONF'
Unattended-Upgrade::Automatic-Reboot "true";
Unattended-Upgrade::Automatic-Reboot-Time "04:00";
Unattended-Upgrade::Remove-Unused-Dependencies "true";
CONF
systemctl enable --now unattended-upgrades
timedatectl set-timezone UTC

step "Swap (2 GB)"
if [[ -z "$(swapon --show --noheadings)" ]]; then
  fallocate -l 2G /swapfile
  chmod 600 /swapfile
  mkswap /swapfile >/dev/null
  swapon /swapfile
  grep -q '^/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
  sysctl -q vm.swappiness=10
  echo 'vm.swappiness=10' > /etc/sysctl.d/90-staynoova.conf
fi

step "Folders"
install -d -m 755 -o "$DEPLOY_USER" -g "$DEPLOY_USER" "$BASE" "$BASE/app"
install -d -m 700 -o "$DEPLOY_USER" -g "$DEPLOY_USER" "$BASE/shared" "$BASE/shared/certs" "$BASE/shared/backups"

step "Scheduled jobs (nightly backup 02:30 UTC, weekly Cloudflare IP refresh)"
cat > /etc/cron.d/staynoova <<CRON
SHELL=/bin/bash
PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
30 2 * * * $DEPLOY_USER [ -x $BASE/app/deploy/hetzner/backup-db.sh ] && $BASE/app/deploy/hetzner/backup-db.sh >> $BASE/shared/backup.log 2>&1
15 3 * * 1 $DEPLOY_USER [ -x $BASE/app/deploy/hetzner/update-cloudflare-ips.sh ] && $BASE/app/deploy/hetzner/update-cloudflare-ips.sh >> $BASE/shared/deploy.log 2>&1 && docker exec staynoova-caddy-1 caddy reload --config /etc/caddy/Caddyfile >/dev/null 2>&1
CRON
chmod 644 /etc/cron.d/staynoova

cat <<DONE

✓ Server ready.

Next (see DEPLOY-HETZNER.md):
  1. From now on log in with:  ssh $DEPLOY_USER@$(curl -fsS --max-time 5 https://api.ipify.org 2>/dev/null || echo '<server-ip>')
     (root login and passwords are now off — keep this window open until that works)
  2. Put .env.production and backup.env in $BASE/shared/, and the Cloudflare certificate in $BASE/shared/certs/.
  3. Push to GitHub: the deploy workflow uploads the code and starts the site.
DONE
