#!/usr/bin/env bash
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
baseline="$(mktemp -d)"
node_container=''
trap 'if [[ -n "$node_container" ]]; then docker rm "$node_container" >/dev/null; fi; rm -rf -- "$baseline"' EXIT
git -C "$REPO_ROOT" archive ca986495bacf9709ac8afc24260f84301a9c8223 deploy | tar -x -C "$baseline"

for scenario in bootstrap upgrade merge_commit merge_upgrade merge_rollback \
  staging_advanced_same_tree source_tree_mismatch tree_lookup_failure \
  not_in_production_history invalid_artifact_revision missing_artifact_commit \
  mixed_staging_revision wrong_migration_revision wrong_staging_tag wrong_helper \
  moved_revision missing_artifact wrong_revision \
  different_staging_artifact invalid_environment shared_secret wrong_compose \
  backup_failure migration_failure bootstrap_failure rollback staging_unhealthy \
  not_in_staging_history staging_lock invalid_revision arguments missing_rollback_artifact managed_payload; do
  docker run --rm --pull never --mount "type=bind,src=$baseline/deploy,dst=/baseline,readonly" --network none \
    --mount "type=bind,src=$REPO_ROOT/deploy,dst=/work/deploy,readonly" \
    --env "SCENARIO=${scenario}" \
    --entrypoint node node:24-slim \
    /work/deploy/tests/cms-production-sandbox.mjs
done
node_container="$(docker create --pull never --network none node:24-slim)"
docker cp "$node_container:/usr/local/bin/node" "$baseline/node"
docker rm "$node_container" >/dev/null
node_container=''
for scenario in bootstrap upgrade merge_commit source_tree_mismatch not_in_production_history \
  different_staging_artifact invalid_environment shared_secret backup_failure migration_failure bootstrap_failure rollback \
  stack_success stack_build_web stack_partial stack_missing_crm stack_wrong_scope mixed_staging_v2 \
  staging_build staging_reuse staging_missing_crm staging_build_failure staging_migration_failure \
  staging_api_health staging_web_health staging_web_probe staging_web_api_url staging_web_wrong_network \
  staging_web_cross_environment staging_web_alias staging_crm_probe staging_crm_alias; do
  docker run --rm --pull never --network none \
    --mount "type=bind,src=$baseline/deploy,dst=/baseline,readonly" \
    --mount "type=bind,src=$REPO_ROOT/deploy,dst=/work/deploy,readonly" \
    --mount "type=bind,src=$baseline/node,dst=/usr/local/bin/node,readonly" \
    --env "SCENARIO=$scenario" --env V2=1 --entrypoint node python:3.12-slim \
    /work/deploy/tests/cms-production-sandbox.mjs
done
bash "${REPO_ROOT}/deploy/tests/test-postgres-backup.sh"
