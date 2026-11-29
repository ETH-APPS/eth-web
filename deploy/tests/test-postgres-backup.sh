#!/usr/bin/env bash
set -euo pipefail

test_container="eth-cms-backup-check-$(date +%s)-$$"
test_directory="$(mktemp -d)"
container_created=false
cleanup() {
  if [[ "$container_created" == true ]]; then
    docker rm --force --volumes "$test_container" > /dev/null 2>&1 || true
  fi
  rm -rf "$test_directory"
}
trap cleanup EXIT

docker run --detach --rm --network none --name "$test_container" \
  --env POSTGRES_USER=backup_check \
  --env POSTGRES_PASSWORD=isolated-backup-check-only \
  --env POSTGRES_DB=eth_cms_backup_check_test \
  postgres:17-bookworm > /dev/null
container_created=true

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

docker exec "$test_container" sh -c \
  'exec pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --format=custom --no-owner --no-privileges' \
  > "$test_directory/database.dump"
[[ -s "$test_directory/database.dump" ]]
docker exec -i "$test_container" pg_restore --list < "$test_directory/database.dump" > /dev/null
docker exec "$test_container" createdb -U backup_check eth_cms_restore_check_test
docker exec -i "$test_container" pg_restore -U backup_check \
  --dbname eth_cms_restore_check_test --no-owner --no-privileges --exit-on-error \
  < "$test_directory/database.dump"
restored_note="$(docker exec "$test_container" psql -U backup_check \
  -d eth_cms_restore_check_test --tuples-only --no-align \
  -c 'SELECT note FROM backup_probe WHERE id = 1')"
[[ "$restored_note" == 'backup-restore-sentinel' ]]
printf 'PASS PostgreSQL 17 custom dump/restore to a separate test database\n'
