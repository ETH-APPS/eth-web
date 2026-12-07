#!/usr/bin/env bash
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
for scenario in upgrade build_upgrade already_deployed same_missing_api_url same_wrong_network \
  same_config_changed same_articles_fail missing_article_network \
  article_homepage_failure article_page_failure invalid_api_url wrong_api_network \
  cross_environment_network article_redirect network_inspect_failure moved_revision \
  build_no_space missing_gateway_secret wrong_gateway_secret_mode; do
  docker run --rm --network none \
    --mount "type=bind,src=${REPO_ROOT},dst=/work,readonly" \
    --env "SCENARIO=${scenario}" \
    --entrypoint node node:24-slim \
    /work/deploy/tests/web-production-sandbox.mjs
done
