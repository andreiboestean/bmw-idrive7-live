#!/usr/bin/env bash
# ==============================================================================
# Generic CIS/OWASP Bootstrap & Hardening for a Dedicated Ubuntu LTS VM
# Installs: unattended security updates, hardened SSH, sysctl, fail2ban,
#           Docker Engine + Compose v2, Tailscale, strict UFW allowlist,
#           and an automated daily atomic SQLite backup cron job.
#
# Usage (example):
#   sudo APP_USER=ubuntu SSH_ALLOW_CIDR=192.168.1.0/24 PROXY_IP=192.168.1.10 \
#     bash deploy/proxmox-vm/bootstrap-vm.sh
# ==============================================================================
set -euo pipefail

APP_USER="${APP_USER:-${SUDO_USER:-}}"
SSH_ALLOW_CIDR="${SSH_ALLOW_CIDR:-}"
PROXY_IP="${PROXY_IP:-}"
TS_HOSTNAME="${TS_HOSTNAME:-bmw-live}"
ENABLE_QEMU_GUEST_AGENT="${ENABLE_QEMU_GUEST_AGENT:-auto}"

die() { echo "[ERROR] $*" >&2; exit 1; }
info() { echo "[INFO] $*"; }

[[ "$(id -u)" -eq 0 ]] || die "Run with sudo: sudo APP_USER=<user> SSH_ALLOW_CIDR=<cidr> bash $0"
[[ -n "${APP_USER}" && "${APP_USER}" != "root" ]] || die "Set APP_USER to a non-root local user (e.g. APP_USER=ubuntu)."
id "${APP_USER}" >/dev/null 2>&1 || die "User '${APP_USER}' does not exist."

HOME_DIR="$(getent passwd "${APP_USER}" | cut -d: -f6)"
[[ -n "${HOME_DIR}" && -d "${HOME_DIR}" ]] || die "Home directory for '${APP_USER}' not found."

# Safety check: prevent locking out SSH when UFW is enabled
if [[ -z "${SSH_ALLOW_CIDR}" ]]; then
  CURRENT_SSH_IP="$(printf '%s' "${SSH_CLIENT:-}" | awk '{print $1}')"
  if [[ -n "${CURRENT_SSH_IP}" ]]; then
    SSH_ALLOW_CIDR="${CURRENT_SSH_IP}/32"
    info "SSH_ALLOW_CIDR not set — defaulting to current SSH client IP (${SSH_ALLOW_CIDR}) to avoid lockout."
  else
    die "Set SSH_ALLOW_CIDR (e.g. SSH_ALLOW_CIDR=192.168.1.0/24) before enabling UFW."
  fi
fi

export DEBIAN_FRONTEND=noninteractive
. /etc/os-release
CODENAME="${VERSION_CODENAME:-noble}"

info "1/7 OS updates & security packages..."
apt-get update -qq
apt-get upgrade -y -qq
PKGS=(ca-certificates curl gnupg lsb-release jq git sqlite3 ufw fail2ban unattended-upgrades)
if [[ "${ENABLE_QEMU_GUEST_AGENT}" == "true" ]] || { [[ "${ENABLE_QEMU_GUEST_AGENT}" == "auto" ]] && systemd-detect-virt -q 2>/dev/null; }; then
  PKGS+=(qemu-guest-agent)
fi
apt-get install -y -qq "${PKGS[@]}"

systemctl enable --now qemu-guest-agent 2>/dev/null || true
systemctl enable --now fstrim.timer 2>/dev/null || true

info "2/7 Unattended security upgrades..."
cat > /etc/apt/apt.conf.d/20auto-upgrades <<'EOF'
APT::Periodic::Update-Package-Lists "1";
APT::Periodic::Unattended-Upgrade "1";
APT::Periodic::AutocleanInterval "7";
EOF
cat > /etc/apt/apt.conf.d/51bmw-unattended <<'EOF'
Unattended-Upgrade::Remove-Unused-Kernel-Packages "true";
Unattended-Upgrade::Remove-Unused-Dependencies "true";
Unattended-Upgrade::Automatic-Reboot "false";
EOF
systemctl enable --now unattended-upgrades

info "3/7 Hardening SSH (key-only Ed25519 / ECDSA-P256)..."
mkdir -p /etc/ssh/sshd_config.d
cat > /etc/ssh/sshd_config.d/00-hardening.conf <<EOF
PermitRootLogin no
PasswordAuthentication no
KbdInteractiveAuthentication no
PubkeyAuthentication yes
PermitEmptyPasswords no
AuthenticationMethods publickey
PubkeyAcceptedAlgorithms ssh-ed25519,sk-ssh-ed25519@openssh.com,ecdsa-sha2-nistp256,sk-ecdsa-sha2-nistp256@openssh.com
X11Forwarding no
AllowAgentForwarding no
AllowTcpForwarding local
GatewayPorts no
PermitTunnel no
MaxAuthTries 3
ClientAliveInterval 300
ClientAliveCountMax 2
AllowUsers ${APP_USER}
EOF
sshd -t || die "sshd_config syntax error!"
systemctl reload ssh || systemctl reload sshd

info "4/7 Kernel sysctl hardening & fail2ban..."
cat > /etc/sysctl.d/99-bmw-hardening.conf <<'EOF'
# Loose Reverse Path Filtering (2) is required by Tailscale policy routing table 52 (strict=1 drops tailscale0 packets!)
net.ipv4.conf.all.rp_filter = 2
net.ipv4.conf.default.rp_filter = 2
net.ipv4.tcp_syncookies = 1
net.ipv4.conf.all.accept_redirects = 0
net.ipv4.conf.default.accept_redirects = 0
net.ipv4.conf.all.send_redirects = 0
net.ipv4.conf.all.accept_source_route = 0
kernel.randomize_va_space = 2
kernel.kptr_restrict = 2
kernel.dmesg_restrict = 1
fs.protected_hardlinks = 1
fs.protected_symlinks = 1
fs.suid_dumpable = 0
EOF
sysctl --system >/dev/null

cat > /etc/fail2ban/jail.d/sshd.local <<'EOF'
[sshd]
enabled = true
port = ssh
backend = systemd
maxretry = 5
findtime = 10m
bantime = 1h
EOF
systemctl enable --now fail2ban

info "5/7 Installing Docker Engine + Compose v2 (BuildKit GC 4GB + log rotation)..."
if ! command -v docker >/dev/null 2>&1; then
  install -m 0755 -d /etc/apt/keyrings
  curl -fsSL --proto '=https' --tlsv1.2 https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
  chmod a+r /etc/apt/keyrings/docker.asc
  echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu ${CODENAME} stable" \
    > /etc/apt/sources.list.d/docker.list
  apt-get update -qq
  apt-get install -y -qq docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
fi

mkdir -p /etc/docker
cat > /etc/docker/daemon.json <<'EOF'
{
  "live-restore": true,
  "log-driver": "json-file",
  "log-opts": {
    "max-size": "10m",
    "max-file": "3"
  },
  "builder": {
    "gc": {
      "enabled": true,
      "defaultKeepStorage": "4GB"
    }
  }
}
EOF
usermod -aG docker "${APP_USER}"
systemctl enable --now docker
systemctl restart docker

info "6/7 Installing Tailscale (for isolated car -> :8091 WireGuard channel)..."
if ! command -v tailscale >/dev/null 2>&1; then
  install -m 0755 -d /etc/apt/keyrings
  curl -fsSL --proto '=https' --tlsv1.2 "https://pkgs.tailscale.com/stable/ubuntu/${CODENAME}.noarmor.gpg" -o /etc/apt/keyrings/tailscale.gpg
  echo "deb [signed-by=/etc/apt/keyrings/tailscale.gpg] https://pkgs.tailscale.com/stable/ubuntu ${CODENAME} main" \
    > /etc/apt/sources.list.d/tailscale.list
  apt-get update -qq
  apt-get install -y -qq tailscale
  systemctl enable --now tailscaled
fi

info "7/7 Strict UFW firewall + workspace + automated SQLite backup cron..."
ufw --force reset >/dev/null
ufw default deny incoming
ufw default allow outgoing
ufw logging low

# Allow SSH from comma-separated CIDRs and Tailscale
IFS=',' read -ra SSH_CIDRS <<< "${SSH_ALLOW_CIDR}"
for cidr in "${SSH_CIDRS[@]}"; do
  cidr="${cidr// /}"
  [[ -n "${cidr}" ]] && ufw allow from "${cidr}" to any port 22 proto tcp comment "SSH management"
done
ufw allow in on tailscale0 to any port 22 proto tcp comment "SSH via Tailscale"
ufw allow in on tailscale0 to any port 8091 proto tcp comment "Car HU_MGU Tailscale -> :8091"

if [[ -n "${PROXY_IP}" ]]; then
  ufw allow from "${PROXY_IP}" to any port 3000 proto tcp comment "Reverse proxy -> bmw-portal"
  ufw allow from "${PROXY_IP}" to any port 8077 proto tcp comment "Reverse proxy -> x5-sim"
fi
ufw --force enable

install -d -m 0750 -o "${APP_USER}" -g "${APP_USER}" \
  "${HOME_DIR}/bmw-live" \
  "${HOME_DIR}/bmw-live/data" \
  "${HOME_DIR}/bmw-live/releases" \
  "${HOME_DIR}/backups/bmw-db"

cat > /usr/local/bin/bmw-db-backup.sh <<EOF
#!/usr/bin/env bash
set -euo pipefail
DB="${HOME_DIR}/bmw-live/data/bmw.db"
OUT="${HOME_DIR}/backups/bmw-db"
mkdir -p "\${OUT}"
if [[ -f "\${DB}" ]]; then
  TS="\$(date +%Y%m%d-%H%M%S)"
  sqlite3 "\${DB}" ".timeout 5000" ".backup '\${OUT}/bmw-\${TS}.db'"
  gzip -f "\${OUT}/bmw-\${TS}.db"
  find "\${OUT}" -name 'bmw-*.db.gz' -mtime +14 -delete
fi
EOF
chmod 750 /usr/local/bin/bmw-db-backup.sh
chown root:"${APP_USER}" /usr/local/bin/bmw-db-backup.sh

cat > /etc/cron.d/bmw-db-backup <<EOF
15 3 * * * ${APP_USER} /usr/local/bin/bmw-db-backup.sh >/dev/null 2>&1
EOF
chmod 644 /etc/cron.d/bmw-db-backup
chmod 750 "${HOME_DIR}"

echo "✅ Bootstrap & hardening complete for user '${APP_USER}'!"
echo "Next steps:"
echo "  1) sudo tailscale up --hostname=${TS_HOSTNAME} --accept-routes=false"
echo "  2) Clone the repo into ${HOME_DIR}/bmw-live/repo and create ${HOME_DIR}/bmw-live/deploy/.env (chmod 600)"
echo "  3) Run: bash ${HOME_DIR}/bmw-live/repo/deploy/update.sh"
