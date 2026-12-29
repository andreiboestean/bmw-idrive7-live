#!/usr/bin/env bash
# install-auto-update.sh — Install a hardened 5-minute systemd timer on the BMW host
# so new verified GitHub Releases (v*) deploy automatically without SSH access from other hosts.
#
# Run once on the BMW VM (e.g. VM106) as the regular non-root deploy user:
#   bash ~/bmw-live/repo/deploy/install-auto-update.sh
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
AUTO_SCRIPT="${SCRIPT_DIR}/auto-update.sh"
RUN_USER="${SUDO_USER:-$(id -un)}"
RUN_GROUP="$(id -gn "${RUN_USER}")"

if [ ! -f "${AUTO_SCRIPT}" ]; then
  echo "ERR: ${AUTO_SCRIPT} not found." >&2
  exit 1
fi
chmod +x "${AUTO_SCRIPT}" "${SCRIPT_DIR}/update.sh"

SERVICE_FILE="/etc/systemd/system/bmw-auto-update.service"
TIMER_FILE="/etc/systemd/system/bmw-auto-update.timer"

echo "==> Installing systemd unit (${SERVICE_FILE}) and timer (${TIMER_FILE}) for user '${RUN_USER}'..."

sudo tee "${SERVICE_FILE}" >/dev/null <<EOF
[Unit]
Description=BMW iDrive 7 Live — Zero-Trust GitHub Release Auto-Updater
After=network-online.target docker.service
Wants=network-online.target

[Service]
Type=oneshot
User=${RUN_USER}
Group=${RUN_GROUP}
SupplementaryGroups=docker
WorkingDirectory=${SCRIPT_DIR}
ExecStart=/usr/bin/env bash ${AUTO_SCRIPT}
NoNewPrivileges=true
PrivateTmp=true
TimeoutStartSec=10min
StandardOutput=journal
StandardError=journal
EOF

sudo tee "${TIMER_FILE}" >/dev/null <<EOF
[Unit]
Description=Check for new bmw-idrive7-live GitHub Releases every 5 minutes

[Timer]
OnBootSec=2min
OnUnitActiveSec=5min
RandomizedDelaySec=20s
Persistent=true

[Install]
WantedBy=timers.target
EOF

sudo systemctl daemon-reload
sudo systemctl enable --now bmw-auto-update.timer

echo "==> Running initial dry check..."
bash "${AUTO_SCRIPT}" --check

echo "==> Active timer status:"
systemctl list-timers --all bmw-auto-update.timer --no-pager
