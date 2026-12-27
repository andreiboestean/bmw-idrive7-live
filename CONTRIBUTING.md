# Contributing to BMW iDrive 7 Live

Thank you for helping improve this open-source BMW G-Series (`HU_MGU` / iDrive 7) ecosystem!

## Hard Rules (Non-Negotiable)

1. **100% Read-Only Vehicle Telemetry:** Never add CAN/FlexRay writes, ECU coding/flashing, or vehicle actuation calls (`ab_x5live` and `ab_x5cluster` are strictly read-only on vehicle telemetry).
2. **Node.js v8 Compatibility in `mgu-apps/`:** Head units run Node.js v8 — avoid optional chaining (`?.`), nullish coalescing (`??`), `Object.fromEntries`, and `Array.prototype.flat` inside `mgu-apps/apps/`.
3. **Zero PII or Secrets:** Never commit VINs, license plates, personal GPS coordinates, tokens, `.env` files, or private domains. Every PR must pass `bash scripts/audit-public.sh` and `gitleaks`.
4. **Never Redistribute BMW SDK:** `build-release.py` strips `oap-sdk` automatically — keep it that way.

## Local Verification Before Opening a PR

```bash
bash scripts/audit-public.sh
IDRIVE7_APPS_DIR=/path/to/idrive7-apps node mgu-apps/tests/test_x5cluster.js
IDRIVE7_APPS_DIR=/path/to/idrive7-apps node mgu-apps/tests/test_x5radar.js
IDRIVE7_APPS_DIR=/path/to/idrive7-apps node mgu-apps/tests/test_all.js
docker compose -f deploy/docker-compose.yml build bmw-portal
```
