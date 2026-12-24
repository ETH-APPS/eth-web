#!/usr/bin/env bash
set -euo pipefail

test_container="eth-cms-backup-check-$(date +%s)-$$"
test_directory="$(mktemp -d)"
container_id=''
cleanup() {
  local status=0
  if [[ -n "$container_id" ]]; then docker rm --force "$container_id" >/dev/null || status=1; fi
  rm -rf "$test_directory"
  [[ -z "$(docker ps -aq --filter "label=com.docker.compose.project=$test_container")" ]] || status=1
  return "$status"
}
trap cleanup EXIT

container_id="$(docker run --detach --rm --pull never --network none --name "$test_container" \
  --label "com.docker.compose.project=$test_container" \
  --label 'com.docker.compose.service=postgres' \
  --tmpfs /var/lib/postgresql/data:rw,nosuid,size=256m \
  --env POSTGRES_USER=backup_check \
  --env POSTGRES_PASSWORD=isolated-backup-check-only \
  --env POSTGRES_DB=eth_cms_backup_check_test \
  postgres:17-bookworm)"

database_ready=false
for attempt in {1..80}; do
  if docker exec "$test_container" sh -c \
    'pg_isready -h 127.0.0.1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" >/dev/null && exec psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" --tuples-only --no-align -v ON_ERROR_STOP=1 -c "SELECT 1"' \
    > /dev/null 2>&1; then
    database_ready=true
    break
  fi
  sleep 0.25
done
[[ "$database_ready" == true ]] || { printf 'Disposable PostgreSQL did not become ready\n' >&2; exit 1; }

docker exec -i "$test_container" psql -U backup_check -d eth_cms_backup_check_test \
  -v ON_ERROR_STOP=1 > /dev/null <<'SQL'
CREATE TABLE backup_probe (id integer PRIMARY KEY, note text);
INSERT INTO backup_probe VALUES (1, 'backup-restore-sentinel');
SQL

mount_state() {
  docker inspect --format '{{.Id}} {{json .Mounts}} {{json .HostConfig.Tmpfs}}' "$1"
}
before="$(mount_state "$container_id")"
[[ "$before" == *'/var/lib/postgresql/data'* ]]
docker rename "$container_id" "$test_container-renamed"
[[ "$(mount_state "$test_container-renamed")" == "$before" ]]
[[ "$(docker ps --no-trunc -q --filter "label=com.docker.compose.project=$test_container" \
      --filter 'label=com.docker.compose.service=postgres')" == "$container_id" ]]

docker exec "$container_id" sh -c \
  'exec pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --format=custom --no-owner --no-privileges' \
  > "$test_directory/database.dump"
[[ -s "$test_directory/database.dump" ]]
docker exec -i "$container_id" pg_restore --list < "$test_directory/database.dump" > /dev/null
docker exec "$container_id" createdb -U backup_check eth_cms_restore_check_test
docker exec -i "$container_id" pg_restore -U backup_check \
  --dbname eth_cms_restore_check_test --no-owner --no-privileges --exit-on-error \
  < "$test_directory/database.dump"
restored_note="$(docker exec "$container_id" psql -U backup_check \
  -d eth_cms_restore_check_test --tuples-only --no-align \
  -c 'SELECT note FROM backup_probe WHERE id = 1')"
[[ "$restored_note" == 'backup-restore-sentinel' ]]
printf 'PASS PostgreSQL 17 custom dump/restore to a separate test database\n'
