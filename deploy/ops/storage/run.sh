#!/usr/bin/env bash
# Root-owned no-argument entry point. Policy defaults to dry-run.
set -euo pipefail
[[ "$EUID" -eq 0 && "$#" -eq 0 ]] || { echo 'Root and no arguments required' >&2; exit 1; }
exec /usr/bin/python3 -I /usr/local/lib/eth-release/storage-lifecycle.py
