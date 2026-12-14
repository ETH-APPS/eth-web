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
  deploy-eth-crm-staging deploy-eth-crm-production deploy-eth-staging deploy-eth-production github-runner-deploy-eth-stack)
restore_id=''
if [[ "$#" -eq 2 && "$1" == --restore && "$2" =~ ^[0-9]{8}T[0-9]{6}Z-[[:alnum:]]{8}$ ]]; then
  restore_id="$2"
elif [[ "$#" -ne 1 || ! "$1" =~ ^[0-9a-f]{40}$ ]]; then
  fail 'usage: release.sh REVIEWED_SHA | --restore SNAPSHOT_ID'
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
safe_dir /etc
safe_dir /etc/sudoers.d
destination() {
  case "$1" in github-runner-deploy-eth-stack) printf '/etc/sudoers.d/%s\n' "$1" ;; *) printf '%s/%s\n' "$bin" "$1" ;; esac
}
mode_for() { if [[ "$1" == github-runner-deploy-eth-stack ]]; then echo 440; else echo 755; fi; }
safe_target() {
  [[ -f "$1" && ! -L "$1" && "$(stat -c '%u:%g %a %h' "$1")" == "0:0 $2 1" ]] || fail "unsafe install target: $1"
}
snapshot_manifest() {
  local name
  for name in "${targets[@]}"; do
    if [[ -e "$name" || -L "$name" ]]; then
      safe_target "$name" "$(mode_for "$name")"
      sha256sum -- "$name"
    else
      printf 'absent %s\n' "$name"
    fi
  done
}
write_target() {
  local name="$1" source="$2" target mode
  target="$(destination "$name")"; mode="$(mode_for "$name")"
  if [[ ! -e "$source" ]]; then
    rm -f -- "$target"
    [[ ! -e "$target" && ! -L "$target" ]]
    return
  fi
  temporary="$(mktemp "${target%/*}/.eth-release-install.XXXXXXXX")" || return 1
  install -o root -g root -m "0$mode" "$source" "$temporary" &&
    cmp -s "$source" "$temporary" && mv -fT -- "$temporary" "$target" &&
    cmp -s "$source" "$target" || return 1
  safe_target "$target" "$mode"
}

workspace="$(mktemp -d "${bin}/.eth-release-install.XXXXXXXX")"
changed=false temporary=''
cleanup() {
  local code=$? name restore_failed=false
  trap - EXIT
  trap '' HUP INT TERM
  [[ -z "$temporary" ]] || rm -f -- "$temporary"
  if [[ "$code" -ne 0 && "$changed" == true ]]; then
    for name in "${targets[@]}"; do
      if ! (write_target "$name" "$backup/$name"); then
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
  safe_target "$source_dir/SHA256SUMS" 600
  (cd "$source_dir" && snapshot_manifest > "$workspace/check")
  cmp -s "$source_dir/SHA256SUMS" "$workspace/check" || fail 'snapshot checksum mismatch'
else
  source_dir="$workspace"
  read_source() {
    runuser -u ethapps -- env -i HOME=/home/ethapps PATH=/usr/bin:/bin \
      git -C /opt/eth-web show "$revision:$1"
  }
  revision="$1"
  read_source deploy/release/launcher.sh > "$workspace/launcher"
  bash -n "$workspace/launcher"
  read_source deploy/sudoers/github-runner-stack.sudoers > "$workspace/github-runner-deploy-eth-stack"
  for name in "${targets[@]:0:8}"; do cp -- "$workspace/launcher" "$workspace/$name"; done
fi
if [[ -f "$source_dir/github-runner-deploy-eth-stack" ]]; then
  visudo -cf "$source_dir/github-runner-deploy-eth-stack"
fi
backup="$(mktemp -d "${backup_root}/$(date -u +%Y%m%dT%H%M%SZ)-XXXXXXXX")"
for name in "${targets[@]}"; do
  target="$(destination "$name")"
  if [[ -e "$target" || -L "$target" ]]; then
    safe_target "$target" "$(mode_for "$name")"
    cp -p -- "$target" "$backup/$name"
  fi
  if [[ "$name" != github-runner-deploy-eth-stack && -f "$source_dir/$name" ]]; then bash -n "$source_dir/$name"; fi
done
(cd "$backup" && snapshot_manifest > SHA256SUMS)
printf 'Pre-update snapshot: %s\n' "$backup"
changed=true
for name in "${targets[@]}"; do
  write_target "$name" "$source_dir/$name"
  target="$(destination "$name")"
  if [[ -f "$target" ]]; then
    sha256sum "$target"
    stat -c '%U:%G %a %n' "$target"
  else
    printf 'Absent: %s\n' "$target"
  fi
done
changed=false
printf 'Release entry points and stack sudoers updated. No application deployment was run.\n'
