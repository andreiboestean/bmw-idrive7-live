#!/usr/bin/env bash
# auto-update.sh — Zero-Trust automatic updater for bmw-idrive7-live.
# Polls the latest published GitHub Release (using ETag / If-None-Match so 304 checks
# consume zero GitHub API rate limit) and invokes deploy/update.sh ONLY when a new
# stable v* release with SHA256SUMS.txt is published.
#
# Safe to run from a 5-minute systemd timer (serialized with flock).
# Usage:
#   bash deploy/auto-update.sh            # check & update if a newer v* release exists
#   bash deploy/auto-update.sh --check    # check only, do not run update.sh
set -euo pipefail

CHECK_ONLY=0
if [ "${1:-}" = "--check" ]; then
  CHECK_ONLY=1
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DEFAULT_REPO_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
BASE_DIR="${BMW_LIVE_DIR:-$(dirname "${DEFAULT_REPO_DIR}")}"
REPO_DIR="${BMW_REPO_DIR:-${DEFAULT_REPO_DIR}}"
STATE_DIR="${BMW_STATE_DIR:-${BASE_DIR}/.state}"

mkdir -p "${STATE_DIR}"
chmod 700 "${STATE_DIR}"

LOCK_FILE="${STATE_DIR}/auto-update.lock"
ETAG_FILE="${STATE_DIR}/latest-release.etag"
TAG_FILE="${STATE_DIR}/deployed-release.tag"

exec 9>"${LOCK_FILE}"
if ! flock -n 9; then
  echo "INFO: another auto-update run is already in progress; skipping."
  exit 0
fi

if [ ! -d "${REPO_DIR}/.git" ]; then
  echo "ERR: ${REPO_DIR} is not a git clone." >&2
  exit 1
fi

GITHUB_REPO="${GITHUB_REPO:-$(git -C "${REPO_DIR}" remote get-url origin | sed -E 's#.*github\.com[:/]([^/]+/[^/.]+)(\.git)?$#\1#')}"
if [[ ! "${GITHUB_REPO}" =~ ^[A-Za-z0-9._-]+/[A-Za-z0-9._-]+$ ]]; then
  echo "ERR: invalid GITHUB_REPO '${GITHUB_REPO}'." >&2
  exit 1
fi

# Seed deployed tag from current git HEAD on first run (avoids redundant rebuild on initial install)
if [ ! -f "${TAG_FILE}" ]; then
  CUR_TAG="$(git -C "${REPO_DIR}" describe --tags --exact-match HEAD 2>/dev/null || true)"
  if [[ "${CUR_TAG}" =~ ^v[0-9]+\.[0-9]+\.[0-9]+([-.][A-Za-z0-9]+)?$ ]]; then
    printf '%s\n' "${CUR_TAG}" > "${TAG_FILE}"
  fi
fi
DEPLOYED_TAG="$(cat "${TAG_FILE}" 2>/dev/null | tr -d '[:space:]' || true)"

TMP_DIR="$(mktemp -d "${STATE_DIR}/.check.XXXXXX")"
trap 'rm -rf "${TMP_DIR}"' EXIT
HDR_FILE="${TMP_DIR}/headers.txt"
BODY_FILE="${TMP_DIR}/body.json"

CURL_ARGS=(
  -sS --max-time 20
  -H "Accept: application/vnd.github+json"
  -H "User-Agent: bmw-idrive7-live-autoupdate"
  -D "${HDR_FILE}"
  -o "${BODY_FILE}"
  -w "%{http_code}"
)
# Only use cached ETag when we already have a recorded deployed tag
if [ -n "${DEPLOYED_TAG}" ] && [ -f "${ETAG_FILE}" ]; then
  SAVED_ETAG="$(tr -d '\r\n' < "${ETAG_FILE}")"
  if [ -n "${SAVED_ETAG}" ]; then
    CURL_ARGS+=(-H "If-None-Match: ${SAVED_ETAG}")
  fi
fi

HTTP_CODE="$(curl "${CURL_ARGS[@]}" "https://api.github.com/repos/${GITHUB_REPO}/releases/latest")"

if [ "${HTTP_CODE}" = "304" ]; then
  echo "OK: up to date (${DEPLOYED_TAG:-unknown}, HTTP 304)."
  exit 0
fi

if [ "${HTTP_CODE}" != "200" ]; then
  echo "WARN: GitHub API returned HTTP ${HTTP_CODE} for ${GITHUB_REPO}; will retry on next timer tick." >&2
  exit 0
fi

NEW_ETAG="$(awk 'tolower($1)=="etag:" {print $2}' "${HDR_FILE}" | tr -d '\r\n' | tail -n 1 || true)"

PARSED="$(python3 - "${BODY_FILE}" <<'PY'
import json, re, sys
with open(sys.argv[1], "r", encoding="utf-8") as f:
    d = json.load(f)
tag = str(d.get("tag_name") or "").strip()
draft = bool(d.get("draft"))
pre = bool(d.get("prerelease"))
assets = [str(a.get("name") or "") for a in (d.get("assets") or [])]
has_sums = "SHA256SUMS.txt" in assets
valid_tag = bool(re.match(r"^v[0-9]+\.[0-9]+\.[0-9]+([-.][A-Za-z0-9]+)?$", tag))
print(f"{tag}\t{int(valid_tag)}\t{int(draft)}\t{int(pre)}\t{int(has_sums)}")
PY
)"

IFS=$'\t' read -r LATEST_TAG VALID_TAG IS_DRAFT IS_PRE HAS_SUMS <<< "${PARSED}"

if [ "${VALID_TAG}" != "1" ] || [ "${IS_DRAFT}" = "1" ] || [ "${IS_PRE}" = "1" ]; then
  echo "INFO: skipping release '${LATEST_TAG}' (valid=${VALID_TAG} draft=${IS_DRAFT} pre=${IS_PRE})."
  exit 0
fi

if [ "${HAS_SUMS}" != "1" ]; then
  echo "INFO: release ${LATEST_TAG} does not have SHA256SUMS.txt attached yet; waiting for Release workflow."
  exit 0
fi

if [ "${LATEST_TAG}" = "${DEPLOYED_TAG}" ]; then
  [ -n "${NEW_ETAG}" ] && printf '%s\n' "${NEW_ETAG}" > "${ETAG_FILE}"
  echo "OK: already on latest release ${LATEST_TAG}."
  exit 0
fi

echo "==> New verified GitHub Release detected: ${DEPLOYED_TAG:-none} -> ${LATEST_TAG}"
if [ "${CHECK_ONLY}" = "1" ]; then
  echo "INFO: --check mode enabled; skipping deploy/update.sh."
  exit 0
fi

bash "${SCRIPT_DIR}/update.sh"

# Record deployed tag and ETag ONLY after update.sh succeeded
printf '%s\n' "${LATEST_TAG}" > "${TAG_FILE}"
[ -n "${NEW_ETAG}" ] && printf '%s\n' "${NEW_ETAG}" > "${ETAG_FILE}"
echo "==> Auto-update complete: now running ${LATEST_TAG}."
