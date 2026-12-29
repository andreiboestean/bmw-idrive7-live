# Dedicated Proxmox / Ubuntu LTS VM Deployment (Recommended)

Running `bmw-idrive7-live` in a dedicated, hardened Ubuntu 24.04 LTS VM keeps the vehicle's inbound Tailscale channel (`:8091`) completely isolated from the rest of your home network.

## Recommended VM Sizing
- **OS:** Ubuntu 24.04 LTS (Cloud-Init)
- **Resources:** `2 vCPU` · `4 GB RAM` · `25 GB SSD` (`discard=on`)
- **Inbound Firewall (`ufw` / Proxmox FW):**
  - `22/tcp` — management LAN / Tailscale only (key-only SSH, `PermitRootLogin no`)
  - `3000/tcp` & `8077/tcp` — external reverse proxy IP only (or keep `127.0.0.1` if Caddy runs locally)
  - `8091/tcp` — `tailscale0` interface only (vehicle `tag:car` ACL)
- **Outbound Firewall:** block lateral access to Proxmox UI (`8006`), management SSH, and unrelated homelab VMs; allow DNS + internet / Tailscale DERP.

## Automated Bootstrap & Hardening

On a fresh Ubuntu LTS VM (with SSH keys already installed for your non-root user):

```bash
# Example: external Caddy reverse proxy at 192.168.1.10, SSH from LAN 192.168.1.0/24
sudo APP_USER=ubuntu \
     SSH_ALLOW_CIDR=192.168.1.0/24 \
     PROXY_IP=192.168.1.10 \
     bash deploy/proxmox-vm/bootstrap-vm.sh
```

What `bootstrap-vm.sh` configures:
- Unattended security updates + `qemu-guest-agent` + `fstrim.timer`
- Key-only SSH (`Ed25519` / `ECDSA-P256`, `PermitRootLogin no`, `AllowUsers`) + `fail2ban`
- Kernel `sysctl` hardening (`rp_filter = 2` for Tailscale policy routing table `52`)
- Docker Engine + Compose v2 (`live-restore`, log rotation, 4 GB BuildKit GC)
- Tailscale (`tailscaled`) + strict UFW allowlist
- Daily atomic SQLite `.backup` at `03:15` (`gzip`, 14-day retention) in `~/backups/bmw-db/`

## Initial Setup & One-Command Updates

```bash
# 1. Connect Tailscale (isolated node, no subnet route acceptance)
sudo tailscale up --hostname=bmw-live --accept-routes=false

# 2. Clone repository and create secrets file
mkdir -p ~/bmw-live/deploy
git clone https://github.com/<your-user>/bmw-idrive7-live.git ~/bmw-live/repo
cp ~/bmw-live/repo/deploy/.env.example ~/bmw-live/deploy/.env
chmod 600 ~/bmw-live/deploy/.env
# Edit ~/bmw-live/deploy/.env (set CAR_STATE_TOKEN, TAILSCALE_IP, PORTAL_BIND, APP_REGION, etc.)

# 3. Deploy & download SHA-256 verified MGU Store packages
bash ~/bmw-live/repo/deploy/update.sh
```

## Container Hardening Included in `deploy/docker-compose.yml`
- Non-root execution (`USER node` / `1000:1000`)
- `cap_drop: [ALL]` and `no-new-privileges:true`
- `read_only: true` + bounded `tmpfs` for `x5-sim`
- Secrets passed exclusively via `.env` (`chmod 600`)
