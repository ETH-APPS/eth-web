#!/usr/bin/env bash
set -euo pipefail
root="$(cd "$(dirname "$0")/../.." && pwd)"
docker run --rm --pull never --network none --interactive \
  --mount "type=bind,src=$root/deploy,dst=/source,readonly" python:3.12-slim bash -s <<'FIXTURE'
set -euo pipefail
[[ -e /usr/bin/python3 ]] || ln -s /usr/local/bin/python3 /usr/bin/python3
mkdir -p /run/lock /etc/sudoers.d /etc/systemd/system /etc/eth-release
printf 'operator policy\n' > /etc/eth-release/storage-policy.json
cat > /usr/local/bin/runuser <<'STUB'
#!/bin/sh
for arg do ref="$arg"; done
case "${ref#*:deploy/}" in
  ops/storage/*|sudoers/github-runner-storage.sudoers|systemd/eth-storage-maintenance.*)
    cat "/source/${ref#*:deploy/}" ;;
  *) exit 89 ;;
esac
STUB
cat > /usr/local/bin/systemctl <<'STUB'
#!/bin/sh
printf '%s\n' "$*" >> /tmp/systemctl.calls
test "$*" = daemon-reload
STUB
cat > /usr/local/bin/visudo <<'STUB'
#!/bin/sh
test "$1" = -cf && cmp -s "$2" /source/sudoers/github-runner-storage.sudoers
STUB
chmod 0755 /usr/local/bin/{runuser,systemctl,visudo}
bash /source/install/storage.sh aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa
cmp /source/ops/storage/lifecycle.py /usr/local/lib/eth-release/storage-lifecycle.py
cmp /source/ops/storage/run.sh /usr/local/sbin/maintain-eth-storage
cmp /source/systemd/eth-storage-maintenance.timer /etc/systemd/system/eth-storage-maintenance.timer
[[ "$(cat /etc/eth-release/storage-policy.json)" == 'operator policy' ]]
[[ "$(cat /tmp/systemctl.calls)" == daemon-reload ]]
echo 'PASS storage installer preserved policy and did not activate the timer (systemd stub)'
FIXTURE