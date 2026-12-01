#!/usr/bin/env bash
set -euo pipefail
REPO_ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
for scenario in enough_space space_reclaimed insufficient_disk runner_full \
  checkout_full low_inodes df_failure invalid_df unknown_docker_dir \
  cache_prune_failure post_prune_failure build_failure legacy_cli legacy_no_space \
  unsupported_cli; do
  docker run --rm --network none \
    --mount "type=bind,src=${REPO_ROOT},dst=/work,readonly" \
    --env "SCENARIO=${scenario}" --entrypoint node node:24-slim \
    /work/deploy/tests/build-storage-sandbox.mjs
done
