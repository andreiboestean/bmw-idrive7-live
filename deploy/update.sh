#!/usr/bin/env bash
# update.sh — Pull latest bmw-idrive7-live code + SHA-256 verified GitHub Release MGU assets
# and rebuild/refresh bmw-portal, bmw-car-ingest, and x5-sim containers cleanly.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DEFAULT_REPO_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"

BASE_DIR="${BMW_LIVE_DIR:-$(dirname "${DEFAULT_REPO_DIR}")}"
REPO_DIR="${BMW_REPO_DIR:-${DEFAULT_REPO_DIR}}"
ENV_FILE="${BMW_ENV_FILE:-${BASE_DIR}/deploy/.env}"
if [ ! -f "${ENV_FILE}" ] && [ -f "${SCRIPT_DIR}/.env" ]; then
  ENV_FILE="${SCRIPT_DIR}/.env"
fi
REL_DIR="${BMW_RELEASES_DIR:-${BASE_DIR}/releases}"

echo "==> [1/4] Pulling latest repository in ${REPO_DIR}..."
if [ ! -d "${REPO_DIR}/.git" ]; then
  echo "ERR: ${REPO_DIR} is not a git clone." >&2
  exit 1
fi
GITHUB_REPO="${GITHUB_REPO:-$(git -C "${REPO_DIR}" remote get-url origin | sed -E 's#.*github\.com[:/]([^/]+/[^/.]+)(\.git)?$#\1#')}"
git -C "${REPO_DIR}" pull --ff-only

echo "==> [2/4] Downloading latest MGU Store release assets from GitHub (${GITHUB_REPO})..."
mkdir -p "${REL_DIR}"
TMP_REL="$(mktemp -d "${REL_DIR}/.tmp.XXXXXX")"
trap 'rm -rf "${TMP_REL}"' EXIT

RELEASE_JSON="$(curl -fsSL --max-time 20 "https://api.github.com/repos/${GITHUB_REPO}/releases/latest")"
URLS="$(printf '%s' "${RELEASE_JSON}" | python3 -c '
import json, sys
data = json.load(sys.stdin)
for a in data.get("assets", []):
    name = a.get("name", "")
    url = a.get("browser_download_url", "")
    if url and (name.endswith(".tgz") or name.endswith(".png") or name in ("mgu-store.json", "SHA256SUMS.txt")):
        print(name + "\t" + url)
')"

if [ -n "${URLS}" ]; then
  while IFS=$'\t' read -r name url; do
    [ -n "${name}" ] || continue
    curl -fsSL --max-time 60 -o "${TMP_REL}/${name}" "${url}"
  done <<< "${URLS}"
  if [ -f "${TMP_REL}/SHA256SUMS.txt" ]; then
    (cd "${TMP_REL}" && sha256sum -c SHA256SUMS.txt)
  fi
  find "${REL_DIR}" -maxdepth 1 -type f -delete
  mv "${TMP_REL}/"* "${REL_DIR}/"
  chmod 644 "${REL_DIR}/"*
  echo "OK: synced $(ls -1 "${REL_DIR}" | wc -l) release files to ${REL_DIR}"
else
  echo "WARN: no release assets found on latest GitHub release; keeping existing ${REL_DIR}"
fi

echo "==> [3/4] Ensuring RELEASES_DIR is configured in ${ENV_FILE}..."
if [ -f "${ENV_FILE}" ]; then
  umask 077
  if ! grep -q '^RELEASES_DIR=' "${ENV_FILE}"; then
    printf '\nRELEASES_DIR=%s\n' "${REL_DIR}" >> "${ENV_FILE}"
  fi
  chmod 600 "${ENV_FILE}"
else
  echo "ERR: ${ENV_FILE} not found. Copy deploy/.env.example to ${ENV_FILE} first." >&2
  exit 1
fi

echo "==> [4/4] Rebuilding & restarting Docker services..."
cd "${REPO_DIR}/deploy"
COMPOSE_ARGS=(--env-file "${ENV_FILE}" -f docker-compose.yml)
if [ -f docker-compose.car-ingest.yml ] && grep -q '^TAILSCALE_IP=100\.' "${ENV_FILE}" 2>/dev/null; then
  COMPOSE_ARGS+=(-f docker-compose.car-ingest.yml)
fi
if [ -d "${BASE_DIR}/idrive7-apps" ] || [ "${ENABLE_SIM:-false}" = "true" ]; then
  COMPOSE_ARGS+=(--profile sim)
fi
docker compose "${COMPOSE_ARGS[@]}" up -d --build
if docker ps --format '{{.Names}}' | grep -qx 'x5-sim'; then
  docker restart x5-sim >/dev/null
fi
docker ps --format "table {{.Names}}\t{{.Status}}"
ls -lh "${REL_DIR}"
