#!/usr/bin/env bash
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
for scenario in bootstrap upgrade legacy_running legacy_stopped moved_revision \
  wrong_helper wrong_compose build_failure bootstrap_failure rollback \
  unsafe_alias missing_route missing_article_network article_homepage_failure \
  article_page_failure missing_api_url wrong_api_network cross_environment_network \
  article_rollback article_redirect network_inspect_failure managed_payload \
  insufficient_disk insufficient_inodes cache_prune_failure missing_ducking_env \
  unsafe_ducking_env_mode invalid_ducking_env; do
  docker run --rm --network none \
    --mount "type=bind,src=${REPO_ROOT},dst=/work,readonly" \
    --env "SCENARIO=${scenario}" \
    --entrypoint node node:24-slim \
    /work/deploy/tests/web-staging-sandbox.mjs
done
