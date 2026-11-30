#!/usr/bin/env bash
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
for scenario in bootstrap upgrade legacy_running legacy_stopped moved_revision \
  wrong_helper wrong_compose build_failure bootstrap_failure rollback \
  unsafe_alias missing_route; do
  docker run --rm --network none \
    --mount "type=bind,src=${REPO_ROOT},dst=/work,readonly" \
    --env "SCENARIO=${scenario}" \
    --entrypoint node node:24-slim \
    /work/deploy/tests/web-staging-sandbox.mjs
done
