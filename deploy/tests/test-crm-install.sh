#!/usr/bin/env bash
set -euo pipefail
REPO_ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
for scenario in bootstrap upgrade rollback first_failure storage_mismatch ready \
  unsafe_target invalid_sudoers invalid_compose lock_busy; do
  docker run --rm --network none --mount "type=bind,src=${REPO_ROOT},dst=/work,readonly" \
    --env "SCENARIO=$scenario" --entrypoint node node:24-slim /work/deploy/tests/crm-install-sandbox.mjs
done
