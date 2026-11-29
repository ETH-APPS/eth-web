#!/usr/bin/env bash
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
for scenario in bootstrap upgrade moved_revision missing_artifact wrong_revision \
  different_staging_artifact invalid_environment shared_secret wrong_compose \
  backup_failure migration_failure bootstrap_failure rollback staging_unhealthy \
  not_in_staging_history staging_lock invalid_revision arguments missing_rollback_artifact; do
  docker run --rm --network none \
    --mount "type=bind,src=${REPO_ROOT},dst=/work,readonly" \
    --env "SCENARIO=${scenario}" \
    --entrypoint node node:24-slim \
    /work/deploy/tests/cms-production-sandbox.mjs
done
bash "${REPO_ROOT}/deploy/tests/test-postgres-backup.sh"
