#!/usr/bin/env bash
set -euo pipefail
REPO_ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
for scenario in bootstrap upgrade reuse bootstrap_failure rollback route_fallback \
  alias_failure redirect moved_head wrong_helper invalid_sha extra_input arguments \
  low_disk cache_failure build_failure production_promote production_rollback \
  production_tree_mismatch production_tree_failure production_history \
  production_missing production_unhealthy; do
  docker run --rm --network none --mount "type=bind,src=${REPO_ROOT},dst=/work,readonly" \
    --env "SCENARIO=$scenario" --entrypoint node node:24-slim /work/deploy/tests/crm-sandbox.mjs
done
