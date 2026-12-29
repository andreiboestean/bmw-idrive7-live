#!/usr/bin/env bash
# Backwards-compatible wrapper for deploy/update.sh
set -euo pipefail
exec "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/update.sh" "$@"
