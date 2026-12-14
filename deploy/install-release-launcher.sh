#!/usr/bin/env bash
# Operator-only update of existing entry points; never provisions an app.
set -Eeuo pipefail
umask 077
export PATH='/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin'
unset BASH_ENV CDPATH ENV GIT_CONFIG_COUNT GIT_DIR GIT_INDEX_FILE GIT_WORK_TREE
fail() { printf '[eth-launcher-install] ERROR: %s\n' "$*" >&2; exit 1; }
[[ "$EUID" -eq 0 ]] || fail 'root required'
readonly backup_root='/var/lib/eth-release/bootstrap-backups'
readonly bin='/usr/local/sbin'
readonly -a targets=(deploy-eth-cms-staging deploy-eth-web-staging deploy-eth-cms-production deploy-eth-web
  deploy-eth-crm-staging deploy-eth-crm-production)
restore_id=''
if [[ "$#" -eq 2 && "$1" == --restore && "$2" =~ ^[0-9]{8}T[0-9]{6}Z-[[:alnum:]]{8}$ ]]; then
  restore_id="$2"
elif [[ "$#" -ne 1 || ! "$1" =~ ^[0-9a-f]{40}$ ]]; then
  fail 'usage: install-release-launcher.sh REVIEWED_SHA | --restore SNAPSHOT_ID'
fi

# Drain managed and legacy deploy entry points before replacing any of them.
for name in eth-release-deploy eth-cms-production-deploy eth-cms-staging-deploy \
  eth-web-deploy eth-web-staging-deploy eth-crm-staging-deploy eth-crm-production-deploy \
  eth-crm-staging-promotion; do
  # Each descriptor stays open until process exit.
  exec {lock_fd}>>"/run/lock/${name}.lock"
  flock -n "$lock_fd" || fail "lock unavailable: ${name}"
done

safe_dir() {
  [[ -d "$1" && ! -L "$1" && "$(stat -c '%u:%g %a' "$1")" =~ ^0:0\ (700|750|755)$ ]] \
    || fail "unsafe directory: $1"
}
safe_launcher() {
  [[ -f "$1" && ! -L "$1" && "$(stat -c '%u:%g %a %h' "$1")" == '0:0 755 1' ]] \
    || fail "unsafe launcher: $1"
}
for dir in /usr /usr/local "$bin" /var /var/lib; do safe_dir "$dir"; done
if [[ ! -e /var/lib/eth-release && ! -L /var/lib/eth-release ]]; then
  install -d -o root -g root -m 0750 /var/lib/eth-release
fi
safe_dir /var/lib/eth-release
if [[ ! -e "$backup_root" && ! -L "$backup_root" ]]; then
  install -d -o root -g root -m 0700 "$backup_root"
fi
safe_dir "$backup_root"
[[ "$(stat -c '%a' "$backup_root")" == 700 ]] || fail 'snapshot root must be private'
for name in "${targets[@]}"; do safe_launcher "${bin}/${name}"; done

workspace="$(mktemp -d "${bin}/.eth-release-install.XXXXXXXX")"
changed=false
cleanup() {
  local code=$? name restore_failed=false
  trap - EXIT
  trap '' HUP INT TERM
  if [[ "$code" -ne 0 && "$changed" == true ]]; then
    for name in "${targets[@]}"; do
      if ! mv -fT -- "${workspace}/old-${name}" "${bin}/${name}" \
        || ! cmp --silent "${backup}/${name}" "${bin}/${name}"; then
        printf 'Automatic restore failed: %s\n' "$name" >&2
        restore_failed=true
      fi
    done
    if [[ "$restore_failed" == true ]]; then
      printf 'Keep runners paused; recover using --restore %s\n' "${backup##*/}" >&2
    else
      printf 'Update failed; all previous entry points restored. Snapshot: %s\n' "$backup" >&2
    fi
  fi
  rm -rf -- "$workspace"
  exit "$code"
}
trap cleanup EXIT
trap 'exit 129' HUP
trap 'exit 130' INT
trap 'exit 143' TERM
if [[ -n "$restore_id" ]]; then
  source_dir="${backup_root}/${restore_id}"
  safe_dir "$source_dir"
  for name in "${targets[@]}"; do safe_launcher "${source_dir}/${name}"; done
  sums="${source_dir}/SHA256SUMS"
  [[ -f "$sums" && ! -L "$sums" && "$(stat -c '%u:%g %a %h' "$sums")" == '0:0 600 1' ]] \
    || fail 'unsafe snapshot manifest'
  (cd "$source_dir" && sha256sum "${targets[@]}" | cmp -s -- SHA256SUMS -) \
    || fail 'snapshot checksum mismatch'
else
  source_dir="$workspace"
  runuser -u ethapps -- env -i HOME=/home/ethapps PATH=/usr/bin:/bin \
    git -C /opt/eth-web show "$1:deploy/release-launcher.sh" > "${workspace}/candidate"
  bash -n "${workspace}/candidate"
fi
backup="$(mktemp -d "${backup_root}/$(date -u +%Y%m%dT%H%M%SZ)-XXXXXXXX")"
for name in "${targets[@]}"; do
  source="${source_dir}/${name}"
  if [[ -n "$restore_id" ]]; then
    bash -n "$source"
  else
    source="${workspace}/candidate"
  fi
  cp -p -- "${bin}/${name}" "${backup}/${name}"
  cp -p -- "${backup}/${name}" "${workspace}/old-${name}"
  install -o root -g root -m 0755 "$source" "${workspace}/new-${name}"
  cmp --silent "$source" "${workspace}/new-${name}"
done
(cd "$backup" && sha256sum "${targets[@]}" > SHA256SUMS)
printf 'Pre-update snapshot: %s\n' "$backup"
changed=true
for name in "${targets[@]}"; do
  mv -fT -- "${workspace}/new-${name}" "${bin}/${name}"
  safe_launcher "${bin}/${name}"
  if [[ -n "$restore_id" ]]; then
    cmp --silent "${source_dir}/${name}" "${bin}/${name}"
  else
    cmp --silent "${workspace}/candidate" "${bin}/${name}"
  fi
  sha256sum "${bin}/${name}"
  stat -c '%U:%G %a %n' "${bin}/${name}"
done
changed=false
printf 'All six entry points updated. No application deployment was run.\n'
