#!/usr/bin/env bash
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
baseline="$(mktemp -d)"
trap 'rm -rf -- "$baseline"' EXIT
git -C "$REPO_ROOT" archive ca986495bacf9709ac8afc24260f84301a9c8223 deploy | tar -x -C "$baseline"

for scenario in upgrade build_upgrade already_deployed same_missing_api_url same_wrong_network \
  same_config_changed same_articles_fail missing_article_network \
  article_homepage_failure article_page_failure invalid_api_url wrong_api_network \
  cross_environment_network article_redirect network_inspect_failure moved_revision \
  build_no_space missing_gateway_secret wrong_gateway_secret_mode; do
  docker run --rm --pull never --mount "type=bind,src=$baseline/deploy,dst=/baseline,readonly" --network none \
    --mount "type=bind,src=${REPO_ROOT},dst=/work,readonly" \
    --env "SCENARIO=${scenario}" \
    --entrypoint node node:24-slim \
    /work/deploy/tests/web-production-sandbox.mjs
done
