#!/usr/bin/env bash
set -euo pipefail
REPO_ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
baseline="$(mktemp -d)"
trap 'rm -rf -- "$baseline"' EXIT
git -C "$REPO_ROOT" archive ca986495bacf9709ac8afc24260f84301a9c8223 deploy | tar -x -C "$baseline"

for scenario in bootstrap upgrade reuse bootstrap_failure rollback route_fallback \
  alias_failure redirect moved_head wrong_helper invalid_sha extra_input arguments \
  low_disk cache_failure build_failure production_promote production_rollback \
  production_tree_mismatch production_tree_failure production_history \
  production_missing production_unhealthy; do
  docker run --rm --pull never --mount "type=bind,src=$baseline/deploy,dst=/baseline,readonly" --network none --mount "type=bind,src=${REPO_ROOT},dst=/work,readonly" \
    --env "SCENARIO=$scenario" --entrypoint node node:24-slim /work/deploy/tests/crm-sandbox.mjs
done
