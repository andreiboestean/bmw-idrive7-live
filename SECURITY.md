# Security Policy

## Vehicle Safety Guarantee (100% Read-Only Telemetry)

- **`ab_x5live`** and **`ab_x5cluster`** operate strictly read-only on BMW `HU_MGU` SOME/IP vehicle signals.
- Zero CAN/FlexRay writes, zero ECU coding/flashing, and zero actuation of drivetrain, braking, steering, locking, or climate controls.
- The only HMI calls permitted in `ab_x5live` are local CID media playback controls and local CID touchpad mode activation (`FrontCCU.ccsControlTouchCCU`), guarded by timeouts and automatic restore on exit.

## Network & Portal Hardening

- Never expose the web portal directly to the public internet without strong authentication (e.g., Authelia 2FA, Authentik, or Cloudflare Access).
- Bind `bmw-portal` to `127.0.0.1:3000` (or an isolated VM LAN IP restricted to your reverse proxy).
- Expose the car telemetry ingest (`:8091`) **exclusively** on a Tailscale WireGuard interface with ACLs restricting access to your vehicle tag and the 4 allowlisted `/api/car/*` routes (`deploy/Caddyfile.car-ingest`).
- Generate high-entropy tokens (`openssl rand -hex 32`) for `CAR_STATE_TOKEN` and `INTEGRATIONS_API_TOKEN`; never commit `.env` files (`chmod 600 .env`).

## Reporting a Vulnerability

Please do not open a public GitHub issue for security vulnerabilities. Report privately via GitHub Security Advisories on this repository with reproduction steps and affected component.
