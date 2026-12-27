# Dedicated Proxmox VM Deployment (Recommended)

Running `bmw-idrive7-live` in a dedicated, hardened Ubuntu 24.04 LTS VM keeps the vehicle's inbound Tailscale channel (`:8091`) completely isolated from the rest of your home network.

## Recommended VM Sizing
- **OS:** Ubuntu 24.04 LTS (Cloud-Init)
- **Resources:** `2 vCPU` · `4 GB RAM` · `25 GB SSD` (`discard=on`)
- **Inbound Firewall (`ufw` / Proxmox FW):**
  - `22/tcp` — management LAN only (key-only SSH, `PermitRootLogin no`)
  - `3000/tcp` & `8077/tcp` — reverse proxy host only (Caddy + Authelia / Authentik)
  - `8091/tcp` — `tailscale0` interface only (vehicle `tag:car` ACL)
- **Outbound Firewall:** block lateral access to Proxmox UI (`8006`), management SSH, and unrelated homelab VMs; allow DNS + internet / Tailscale DERP.

## Container Hardening Included in `deploy/docker-compose.yml`
- Non-root execution (`USER node` / `1000:1000`)
- `cap_drop: [ALL]` and `no-new-privileges:true`
- `read_only: true` + bounded `tmpfs` for `x5-sim`
- Secrets passed exclusively via `.env` (`chmod 600`)
- Daily atomic SQLite `.backup` recommended via cron (`sqlite3 /data/bmw.db ".backup ..."`).
