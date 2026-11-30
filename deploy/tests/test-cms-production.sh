#!/usr/bin/env bash
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
for scenario in bootstrap upgrade merge_commit merge_upgrade merge_rollback \
  staging_advanced_same_tree source_tree_mismatch tree_lookup_failure \
  not_in_production_history invalid_artifact_revision missing_artifact_commit \
  mixed_staging_revision wrong_migration_revision wrong_staging_tag wrong_helper \
  moved_revision missing_artifact wrong_revision \
  different_staging_artifact invalid_environment shared_secret wrong_compose \
  backup_failure migration_failure bootstrap_failure rollback staging_unhealthy \
  not_in_staging_history staging_lock invalid_revision arguments missing_rollback_artifact managed_payload; do
  docker run --rm --network none \
    --mount "type=bind,src=${REPO_ROOT},dst=/work,readonly" \
    --env "SCENARIO=${scenario}" \
    --entrypoint node node:24-slim \
    /work/deploy/tests/cms-production-sandbox.mjs
done
bash "${REPO_ROOT}/deploy/tests/test-postgres-backup.sh"
