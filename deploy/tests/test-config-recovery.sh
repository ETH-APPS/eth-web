#!/usr/bin/env bash
set -euo pipefail
umask 077
root="$(cd "$(dirname "$0")/../.." && pwd)"
tmp="$(mktemp -d)"
unset DOCKER_CONTEXT DOCKER_HOST
export DOCKER_HOST=unix:///var/run/docker.sock
run="eth-config-test-$(date +%s)-$$"
node_container=''
cleanup() {
  if [[ -n "$node_container" ]]; then docker rm "$node_container" >/dev/null; fi
  rm -rf -- "$tmp"
}
trap cleanup EXIT
git -C "$root" archive ca986495bacf9709ac8afc24260f84301a9c8223 deploy | tar -x -C "$tmp"
node_container="$(docker create --name "$run-node" --pull never --network none node:24-slim)"
docker cp "$node_container:/usr/local/bin/node" "$tmp/node" >/dev/null
docker rm "$node_container" >/dev/null
node_container=''
for scope in staging stack; do
  for scenario in api cms web crm rotate mismatch invalid replay_fail bootstrap missing_image drift success bootstrap_success avatar_remove avatar_wrong_scope avatar_invalid avatar_non_api spaces_rotate spaces_unknown name_transition name_wrong_scope name_duplicate name_invalid name_migration \
    api_config_replay api_config_prefix_scope api_config_logo_scope api_config_prefix_invalid api_config_logo_invalid api_config_google_invalid api_config_google_empty api_config_non_api; do
    docker run --rm --name "$run-$scope-$scenario" --pull never --network none \
      --mount "type=bind,src=$tmp/node,dst=/usr/local/bin/node,readonly" \
      --mount "type=bind,src=$tmp/deploy,dst=/baseline,readonly" \
      --mount "type=bind,src=$root/deploy,dst=/work/deploy,readonly" \
      -e V2=1 -e "SCENARIO=${scope}_recovery_${scenario}" \
      --entrypoint bash python:3.12-slim -euc \
      'node /work/deploy/tests/cms-production-sandbox.mjs; python3 -B /work/deploy/tests/config-recovery-sandbox.py --storage-history'
  done
done
for scope in staging stack; do
  for scenario in recovery_success recovery_crm recovery_api_probe recovery_crm_replay_fail \
    recovery_no_approval recovery_wrong_approval recovery_rotate_crm missing_env empty_env short_env unsafe_mode unsafe_owner \
    wrong_path bad_origin bad_api cross_env unknown_crm legacy_no_recovery; do
    docker run --rm --name "$run-$scope-crm-$scenario" --pull never --network none \
      --mount "type=bind,src=$tmp/node,dst=/usr/local/bin/node,readonly" \
      --mount "type=bind,src=$tmp/deploy,dst=/baseline,readonly" \
      --mount "type=bind,src=$root/deploy,dst=/work/deploy,readonly" \
      -e V2=1 -e "SCENARIO=${scope}_crm_only_${scenario}" \
      --entrypoint node python:3.12-slim /work/deploy/tests/cms-production-sandbox.mjs
  done
done
docker run --rm --name "$run-package" --pull never --network none \
  --mount "type=bind,src=$root/deploy,dst=/work/deploy,readonly" \
  python:3.12-slim python3 /work/deploy/tests/config-recovery-sandbox.py
python3 "$root/deploy/tests/config-recovery-sandbox.py" --compose "$run"
