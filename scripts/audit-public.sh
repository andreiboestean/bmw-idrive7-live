#!/usr/bin/env bash
# ==============================================================================
# Public Open-Source Release Audit Guard
# Fails (exit 1) if any personal VIN, license plate, email, private domain,
# homelab LAN/Tailscale IP, personal bank/dealer data, secret, or .env leaks.
# ==============================================================================
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
FAIL=0

check_pattern() {
  local label="$1"
  local regex="$2"
  local exclude_re="${3:-}"
  local hits
  hits="$(grep -rnEI \
    --exclude-dir=.git \
    --exclude-dir=node_modules \
    --exclude-dir=.next \
    --exclude='audit-public.sh' \
    --exclude='*.png' --exclude='*.jpg' --exclude='*.webp' --exclude='*.ico' --exclude='*.woff2' \
    "$regex" "$ROOT" 2>/dev/null || true)"
  if [[ -n "$exclude_re" && -n "$hits" ]]; then
    hits="$(printf '%s\n' "$hits" | grep -Ev "$exclude_re" || true)"
  fi
  if [[ -n "$hits" ]]; then
    echo "[FAIL] ${label}:"
    printf '%s\n' "$hits" | head -n 20
    FAIL=1
  else
    echo "[PASS] ${label}"
  fi
}

echo "==> Running public open-source PII & secret audit on ${ROOT}"

# 1. Real BMW VINs (allow only synthetic WBA00000000000000 and regex pattern definitions)
check_pattern "No real BMW VINs" 'WBA[A-Z0-9]{14}' 'WBA00000000000000|WBA\[A-Z0-9\]'

# 2. Private domains, personal emails, plates, dealers, bank accounts, home/work addresses
check_pattern "No private domains/emails" 'andisa\.win|andreiboestean|@gmail\.com'
check_pattern "No personal license plate" '\bNXV ?767\b'
check_pattern "No personal dealer/invoices/bank data" 'AutoSpace|#IN0000|RO000024807|Moldincombank|Home Euro|Home USD|Columna 170|Garaj \(Acas'

# 3. Private homelab LAN & Tailscale IPs (allow RFC6598 doc example 100.64.0.10)
check_pattern "No private homelab LAN IPs (10.10.10.x)" '10\.10\.10\.[0-9]{1,3}'
check_pattern "No real Tailscale CGNAT IPs" '100\.(6[4-9]|[7-9][0-9]|1[01][0-9]|12[0-7])\.[0-9]{1,3}\.[0-9]{1,3}' '100\.64\.0\.10|100\.\\\(6'

# 4. Private keys, local developer paths & hardcoded tokens
check_pattern "No hardcoded /home/dev paths" '/home/dev/'
check_pattern "No private keys or tokens" 'BEGIN (RSA|OPENSSH|EC|PRIVATE) KEY|ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|sk-[A-Za-z0-9]{20,}' 'build-release\.py'

# 5. Forbidden files (.env, *.db, *.bak-*, public/nav.js)
BAD_FILES="$(find "$ROOT" \
  -not -path '*/.git/*' -not -path '*/node_modules/*' -not -path '*/.next/*' \
  \( -name '.env' -o \( -name '.env.*' ! -name '.env.example' \) -o -name '*.db' -o -name '*.sqlite' -o -name '*.bak-*' -o -name 'nav.js' \) \
  2>/dev/null || true)"
if [[ -n "$BAD_FILES" ]]; then
  echo "[FAIL] Forbidden runtime/secret/backup files found:"
  printf '%s\n' "$BAD_FILES"
  FAIL=1
else
  echo "[PASS] No forbidden .env / .db / .bak / nav.js files"
fi

if [[ "$FAIL" -ne 0 ]]; then
  echo "❌ Public release audit FAILED — fix every finding above before publishing!"
  exit 1
fi
echo "✅ Public release audit PASSED (0 PII/secret leaks detected)."
