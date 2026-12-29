# BMW iDrive 7 Live (`HU_MGU` + `X5 Live PWA` + `3-Screen Simulator`)

Open-source, **read-only** telemetry, cockpit HUD/KOMBI overlay, and iOS-native companion PWA ecosystem for **BMW G-Series (iDrive 7 / `HU_MGU`)**, engineered for BMW X5 xDrive45e (G05 PHEV) and adaptable to other G-series models.

> **[Русская документация со скриншотами → `docs/GUIDE_RU.md`](docs/GUIDE_RU.md)**

---

## Safety & Security First

- **100% Read-Only Vehicle Telemetry:** Never writes to CAN/FlexRay, ECUs, drivetrain, steering, or safety systems. The only permitted HMI inputs are local CID touchpad/media buttons inside `ab_x5live`.
- **Zero-Trust Transport:** Car-to-portal communication uses a dedicated **Tailscale** WireGuard channel (`:8091`) exposing only 4 minimal `/api/car/*` endpoints authenticated via `Authorization: Bearer` (`crypto.timingSafeEqual`).
- **OWASP Top 10:2025 Hardened:** Strict CSP (no `'unsafe-eval'` in prod), HSTS, `nosniff`, rate limiting, input validation, non-root Docker containers, `cap_drop: [ALL]`, and zero hardcoded VINs, plates, emails, or home coordinates.

---

## Components

| Module | Status | Directory | Description |
|---|---|---|---|
| **BMW Live** (`ab_x5live`) | **Active (Production)** | [`mgu-apps/apps/ab_x5live`](mgu-apps/apps/ab_x5live) | Sole production `HU_MGU` app (Node.js v8): CID dashboard + HUD & KOMBI alerts (`z=6..8`), heated steering wheel HUD indicator, GPS radar camera alerts (custom `iGO speedcam.txt` support), B58 cold-engine & TPMS/12V protectors, Energy/Music cards, OEM Day/Night sensor + sunset fallback, RO/RU/EN UI. |
| **X5 Live PWA & Portal** | **Active (Production)** | [`portal/`](portal/) | Self-hosted Next.js 14 + SQLite portal with an iOS Liquid Glass standalone PWA (`/live`) in **RO / RU / EN**: real-time HV & 12V battery, Charge ETA, LIFO Energy Pool, GPS trip maps, radar manager, `/releases` MGU store page, generic expense webhook (`POST /api/integrations/expenses`), and **My BMW** appearance customizer (custom license plate + country badge, 11 OEM G05 paints, 6 photorealistic OEM M Sport wheels). |
| **3-Screen Cockpit Simulator** | **Active (Dev/Sim)** | [`sim-web/`](sim-web/) | Permanent browser simulator rendering HUD + KOMBI + CID simultaneously for offline UI & regression testing. |
| **KombiCluster** (`ab_x5cluster`) | **Archived / Experimental** | [`mgu-apps/apps/ab_x5cluster`](mgu-apps/apps/ab_x5cluster) | Experimental KOMBI cluster overlay (`z=1..5`) with CarPlay/Waze map host and custom dials. Kept in repo & simulator for reference, excluded from production MGU Store releases (stock OEM Live Cockpit Professional + `waze-on-cluster` is recommended on hardware due to `cluster-render` pixel memory limits). |

> **Note:** Legacy directories `mgu-apps/apps/ab_x5radar` and `mgu-apps/apps/ab_x5sim` are retired predecessors whose features were merged into `ab_x5live` and `sim-web/`.

---

## Screenshots (100% Anonymized Demo Data)

| Cockpit (HUD + KOMBI + CID) | BMW Live Settings Hub (CID) |
|---|---|
| ![Cockpit](docs/images/shot-01-cockpit-live.png) | ![BMW Live Settings](docs/images/shot-07-live-settings.png) |

| X5 Live PWA — Custom Alpine White + 742M Jet Black | X5 Live PWA — My BMW Appearance Picker | X5 Live PWA — Black Sapphire + 747M Cerium |
|---|---|---|
| ![Alpine White 742M Black](docs/images/shot-22-look-white-en.png) | ![My BMW Settings](docs/images/shot-21-look-settings-ru.png) | ![Black Sapphire 747M](docs/images/shot-24-look-747m-ro.png) |

---

## Quick Start (Docker Compose v2)

```bash
git clone https://github.com/<your-user>/bmw-idrive7-live.git
cd bmw-idrive7-live/deploy

cp .env.example .env
chmod 600 .env
# Edit .env: set CAR_STATE_TOKEN (openssl rand -hex 32), APP_REGION (generic or md), APP_CURRENCY, APP_TZ

docker compose up -d --build
```

- Open the phone PWA at `http://127.0.0.1:3000/live` (place behind Caddy/Nginx + HTTPS + Authelia/Authentik for mobile access — see [`deploy/Caddyfile.example`](deploy/Caddyfile.example)).
- Want to preview `/live` immediately without connecting a car? Set `DEMO_MODE=true` in `.env` (synthetic BMW Welt Munich telemetry, trips, charges, and live appearance customizer).
- Running on a dedicated VM with Tailscale? Start the isolated `:8091` car-only proxy in Docker: `docker compose -f docker-compose.yml -f docker-compose.car-ingest.yml up -d`.
- Customize your license plate, exterior BMW paint, and OEM wheels under **Service → My BMW** (`/live`).
- Optional 3-screen cockpit simulator: `docker compose --profile sim up -d` (`http://127.0.0.1:8077`).
- **One-command updates (code + SHA-256 verified MGU Store packages):** run `bash deploy/update.sh` on your host.
- **Optional Zero-Trust auto-updates (5-minute `systemd` timer):** run `bash deploy/install-auto-update.sh` once on your host to automatically pull and rebuild whenever a new signed/SHA-256 verified `v*` GitHub Release is published (uses `ETag`/`304` with zero SSH keys on build hosts).
- **Dedicated Proxmox / Ubuntu LTS VM provisioning:** see [`deploy/proxmox-vm/README.md`](deploy/proxmox-vm/README.md) and [`deploy/proxmox-vm/bootstrap-vm.sh`](deploy/proxmox-vm/bootstrap-vm.sh).

### Key `.env` Configuration

| Variable | Default | Purpose |
|---|---|---|
| `DEMO_MODE` | `false` | Set `true` to preview `/live` with synthetic Munich demo data |
| `CAR_STATE_TOKEN` | *(required)* | 64-hex Bearer token shared with `ab_x5live` over Tailscale `:8091` |
| `INTEGRATIONS_API_TOKEN` | *(optional)* | Bearer token for `POST /api/integrations/expenses` |
| `APP_REGION` | `generic` | `generic` (manual rates + custom iGO speedcams) or `md` (ANRE/BNM/MD-RO borders) |
| `PORTAL_BIND` / `SIM_BIND` | `127.0.0.1:3000` / `:8077` | Loopback by default; set to LAN IP only behind an external reverse proxy |
| `TAILSCALE_IP` | *(optional)* | Host Tailscale IPv4 for `docker-compose.car-ingest.yml` (`:8091`) |
| `DATA_DIR` / `RELEASES_DIR` | `./data` / `./releases` | Persistent SQLite volume and read-only `/releases` MGU package directory |

---

## External Finance Integrations

Instead of coupling to a single finance app, `bmw-portal` provides an authenticated webhook:

```http
POST /api/integrations/expenses
Authorization: Bearer <INTEGRATIONS_API_TOKEN>
Content-Type: application/json

{
  "externalId": "tx-2026-001",
  "date": "2026-12-27",
  "category": "EV_CHARGING",
  "amount": 8.40,
  "currency": "EUR",
  "vendor": "Ionity",
  "description": "Public fast charge 18 kWh"
}
```

---

## Development & Security Checks

```bash
# Run MGU apps unit tests (Node.js v8 compatible)
node mgu-apps/tests/test_x5cluster.js
node mgu-apps/tests/test_x5radar.js
node mgu-apps/tests/test_all.js

# Run public release PII & secret leak audit
bash scripts/audit-public.sh
```

## License

[MIT](LICENSE)
