# BMW iDrive 7 Live (`HU_MGU` + `KombiCluster` + `X5 Live PWA`)

Open-source, **read-only** telemetry, cockpit overlay, digital instrument cluster, and iOS-native companion PWA ecosystem for **BMW G-Series (iDrive 7 / `HU_MGU`)**, engineered for BMW X5 xDrive45e (G05 PHEV) and adaptable to other G-series models.

> **[Русская документация со скриншотами → `docs/GUIDE_RU.md`](docs/GUIDE_RU.md)**

---

## Safety & Security First

- **100% Read-Only Vehicle Telemetry:** Neither `ab_x5live` nor `ab_x5cluster` ever writes to CAN/FlexRay, ECUs, drivetrain, steering, or safety systems. The only permitted HMI inputs are local CID touchpad/media buttons inside `ab_x5live`.
- **Zero-Trust Transport:** Car-to-portal communication uses a dedicated **Tailscale** WireGuard channel (`:8091`) exposing only 4 minimal `/api/car/*` endpoints authenticated via `Authorization: Bearer` (`crypto.timingSafeEqual`).
- **OWASP Top 10:2025 Hardened:** Strict CSP (no `'unsafe-eval'` in prod), HSTS, `nosniff`, rate limiting, input validation, non-root Docker containers, `cap_drop: [ALL]`, and zero hardcoded VINs, plates, emails, or home coordinates.

---

## Components

| Module | Directory | Description |
|---|---|---|
| **BMW Live** (`ab_x5live`) | [`mgu-apps/apps/ab_x5live`](mgu-apps/apps/ab_x5live) | Full in-car `HU_MGU` app (Node.js v8): CID dashboard + HUD & KOMBI alerts (`z=6..8`), heated steering wheel HUD indicator, GPS radar camera alerts (custom `iGO speedcam.txt` support), B58 cold-engine & TPMS/12V protectors, Energy/Music cards, Day/Night auto theme, RO/RU/EN UI. |
| **KombiCluster** (`ab_x5cluster`) | [`mgu-apps/apps/ab_x5cluster`](mgu-apps/apps/ab_x5cluster) | Dedicated curved KOMBI overlay (`z=1..5`) with fullscreen CarPlay/Waze map host, `OEM Poligonal` & `Custom M` dials, 3 color themes (`G05 Hybrid`, `M Sport`, `eDrive Cyan`), 3 right widgets (`BC`, `B58+TPMS`, `Media`), and live 7-element pixel calibration (`cal.json`). |
| **X5 Live PWA & Portal** | [`portal/`](portal/) | Self-hosted Next.js 14 + SQLite portal with an iOS Liquid Glass standalone PWA (`/live`) in **RO / RU / EN**: real-time HV & 12V battery, Charge ETA, LIFO Energy Pool, GPS trip maps, radar manager, generic expense webhook (`POST /api/integrations/expenses`), and **My BMW** appearance customizer (custom license plate + country badge, 11 OEM G05 paints, 6 photorealistic OEM M Sport wheels). |
| **3-Screen Cockpit Simulator** | [`sim-web/`](sim-web/) | Permanent browser simulator rendering HUD + KOMBI + CID simultaneously for offline UI & regression testing. |

---

## Screenshots (100% Anonymized Demo Data)

| Cockpit (HUD + KOMBI + CID) | KombiCluster (`Custom M`) |
|---|---|
| ![Cockpit](docs/images/shot-01-cockpit-live.png) | ![KombiCluster Custom M](docs/images/shot-10-cluster-custom-m.png) |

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
- Recommended isolated VM architecture: see [`deploy/proxmox-vm/README.md`](deploy/proxmox-vm/README.md).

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
