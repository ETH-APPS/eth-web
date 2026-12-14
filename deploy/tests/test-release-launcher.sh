#!/usr/bin/env bash
set -euo pipefail
REPO_ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
for scenario in staging_web production_web staging_cms production_cms staging_crm production_crm second_release \
  rerun moved_head invalid_sha extra_input arguments missing_source invalid_helper \
  old_protocol invalid_compose unsafe_compose unsafe_bundle tampered_bundle lock_busy queued_release queued_moved_head payload_failure \
  bootstrap_success bootstrap_install_failure bootstrap_unsafe_entry bootstrap_lock_busy bootstrap_crm_lock_busy \
  v2_staging v2_production v2_legacy_web v2_unknown v2_no_newline v2_extra_newline v2_nul v2_crlf \
  v2_symlink v2_missing_module v2_tampered v2_extra_entry; do
  docker run --rm --pull never --network none \
    --mount "type=bind,src=$REPO_ROOT/deploy,dst=/work/deploy,readonly" \
    --env "SCENARIO=${scenario}" --entrypoint node node:24-slim \
    /work/deploy/tests/release-launcher-sandbox.mjs
done
