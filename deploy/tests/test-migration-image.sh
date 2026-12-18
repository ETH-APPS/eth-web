#!/usr/bin/env bash
# Local disposable resources only; never accepts a database URL or an env file.
set -euo pipefail
umask 077
root="$(cd "$(dirname "$0")/../.." && pwd)"
docker=(docker --host unix:///var/run/docker.sock)
candidate="${1:?Usage: test-migration-image.sh CANDIDATE_IMAGE BASELINE_IMAGE}"
baseline="${2:?Provide the previous migration image for the upgrade fixture}"
[[ "$#" == 2 ]]
node --input-type=module - "$root" <<'JS'
import assert from 'node:assert/strict';
import fs from 'node:fs';
const root = process.argv[2];
const api = JSON.parse(fs.readFileSync(root + '/apps/api/package.json', 'utf8'));
const migration = JSON.parse(fs.readFileSync(root + '/packages/api-migration/package.json', 'utf8'));
for (const name of ['prisma', 'dotenv']) {
  assert.equal(migration.dependencies[name], api.devDependencies[name], name + ' must follow the API tooling version');
}
JS
candidate_id="$("${docker[@]}" image inspect --format '{{.Id}}' "$candidate")"
baseline_id="$("${docker[@]}" image inspect --format '{{.Id}}' "$baseline")"
[[ "$candidate_id" =~ ^sha256:[0-9a-f]{64}$ && "$baseline_id" =~ ^sha256:[0-9a-f]{64}$ ]]
run="eth-migration-check-$(date +%s)-$$"
tmp="$(mktemp -d)"
network=''
database=''
cleanup() {
  local code=$?
  trap - EXIT
  if [[ -n "$database" ]]; then
    [[ "$("${docker[@]}" inspect --format '{{index .Config.Labels "io.ethcargo.migration-test"}}' "$database")" == "$run" ]] || exit 1
    "${docker[@]}" rm --force --volumes "$database" >/dev/null || code=1
  fi
  if [[ -n "$network" ]]; then
    [[ "$("${docker[@]}" network inspect --format '{{index .Labels "io.ethcargo.migration-test"}}' "$network")" == "$run" ]] || exit 1
    "${docker[@]}" network rm "$network" >/dev/null || code=1
  fi
  rm -rf -- "$tmp"
  exit "$code"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

network="$("${docker[@]}" network create --internal --label "io.ethcargo.migration-test=$run" "$run")"
database="$("${docker[@]}" run --detach --pull never --network "$network" --network-alias fixture-db \
  --name "$run-pg" --label "io.ethcargo.migration-test=$run" \
  --tmpfs /var/lib/postgresql/data:rw,size=256m \
  --env POSTGRES_USER=migration_check --env POSTGRES_PASSWORD=synthetic-migration-test-only \
  --env POSTGRES_DB=postgres postgres:17-bookworm)"
ready=false
for attempt in {1..100}; do
  if "${docker[@]}" exec "$database" pg_isready -h 127.0.0.1 -U migration_check >/dev/null 2>&1; then
    ready=true
    break
  fi
  sleep 0.25
done
[[ "$ready" == true ]] || { printf 'FAIL disposable PostgreSQL startup\n'; exit 1; }
[[ "$("${docker[@]}" network inspect --format '{{.Internal}}' "$network")" == true ]]
sql() {
  "${docker[@]}" exec -i "$database" psql -X -w -v ON_ERROR_STOP=1 -A -t \
    -U migration_check -d "$1" "${@:2}"
}
migrate() {
  local image="$1" db="$2"
  shift 2
  "${docker[@]}" run --rm --pull never --network "$network" \
    --label "io.ethcargo.migration-test=$run" \
    --env "DATABASE_URL=postgresql://migration_check:synthetic-migration-test-only@fixture-db:5432/$db" \
    --env DOTENV_CONFIG_PATH=/dev/null "$image" "$@"
}
ledger() {
  sql "$1" -c 'SELECT migration_name FROM public._prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL ORDER BY migration_name;'
}
ledger_identity() {
  sql "$1" -c "SELECT md5(string_agg(id || checksum || finished_at::text, ',' ORDER BY migration_name)) FROM public._prisma_migrations;"
}
find "$root/apps/api/prisma/migrations" -name migration.sql -print \
  | sed 's@/migration.sql$@@; s@.*/@@' | sort > "$tmp/expected-ledger"

"${docker[@]}" run --rm --pull never --network none --entrypoint node "$candidate_id" --input-type=module -e '
import assert from "node:assert/strict";
import fs from "node:fs";
assert.equal(process.getuid(), 1000);
for (const path of ["/repo", "/root/.local/share/pnpm", "src", "dist", "node_modules/typescript", "node_modules/@nestjs/core"]) {
  assert.equal(fs.existsSync(path), false, path);
}
const manifest = JSON.parse(fs.readFileSync("package.json", "utf8"));
assert.deepEqual(Object.keys(manifest.dependencies).sort(), ["dotenv", "prisma"]);
assert.ok(fs.existsSync("prisma.config.ts"));
assert.ok(fs.existsSync("prisma/schema.prisma"));
console.log("PASS migration image: non-root, CLI-only dependency package, no build tree");
'

"${docker[@]}" run --rm --pull never --network none --entrypoint node "$candidate_id" --input-type=module -e '
import fs from "node:fs";
import crypto from "node:crypto";
function files(path) {
  return fs.statSync(path).isDirectory()
    ? fs.readdirSync(path).sort().flatMap(name => files(path + "/" + name)) : [path];
}
const paths = ["prisma.config.ts", ...files("prisma")];
console.log(JSON.stringify(Object.fromEntries(paths.map(path =>
  [path, crypto.createHash("sha256").update(fs.readFileSync(path)).digest("hex")]))));
' > "$tmp/image-inputs.json"
node --input-type=module - "$root" "$tmp/image-inputs.json" <<'JS'
import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
const root = process.argv[2] + '/apps/api/';
function files(path) {
  return fs.statSync(root + path).isDirectory()
    ? fs.readdirSync(root + path).sort().flatMap(name => files(path + '/' + name)) : [path];
}
const expected = Object.fromEntries(['prisma.config.ts', ...files('prisma')].map(path =>
  [path, crypto.createHash('sha256').update(fs.readFileSync(root + path)).digest('hex')]));
assert.deepEqual(JSON.parse(fs.readFileSync(process.argv[3], 'utf8')), expected);
console.log('PASS schema, migration SQL and config bytes match source');
JS

for db in eth_migration_fresh_test eth_migration_upgrade_test; do
  "${docker[@]}" exec "$database" createdb -U migration_check "$db"
done
migrate "$candidate_id" eth_migration_fresh_test
ledger eth_migration_fresh_test > "$tmp/fresh-ledger"
diff -u "$tmp/expected-ledger" "$tmp/fresh-ledger"
identity="$(ledger_identity eth_migration_fresh_test)"
migrate "$candidate_id" eth_migration_fresh_test
[[ "$(ledger_identity eth_migration_fresh_test)" == "$identity" ]]
printf 'PASS clean database and idempotent migration deploy\n'

# Historical baseline CMD may invoke Corepack; use its already-installed CLI
# without registry access. Candidate runs above/below still exercise its own CMD.
migrate "$baseline_id" eth_migration_upgrade_test node node_modules/prisma/build/index.js migrate deploy
sql eth_migration_upgrade_test <<'SQL'
INSERT INTO "ArticleTag" (id, name, "normalizedName", slug)
VALUES ('a1000000-0000-4000-8000-000000000001', 'Migration fixture', 'migration fixture', 'migration-fixture');
SQL
migrate "$candidate_id" eth_migration_upgrade_test
ledger eth_migration_upgrade_test > "$tmp/upgrade-ledger"
diff -u "$tmp/expected-ledger" "$tmp/upgrade-ledger"
[[ "$(sql eth_migration_upgrade_test -c "SELECT name || ':' || slug FROM \"ArticleTag\" WHERE id='a1000000-0000-4000-8000-000000000001';")" == 'Migration fixture:migration-fixture' ]]
[[ "$(sql eth_migration_upgrade_test -c 'SELECT count(*) FROM "CargoShippingRate";')" == 3 ]]
identity="$(ledger_identity eth_migration_upgrade_test)"
migrate "$candidate_id" eth_migration_upgrade_test
[[ "$(ledger_identity eth_migration_upgrade_test)" == "$identity" ]]
printf 'PASS upgrade from baseline image, synthetic data preserved and repeat deploy unchanged\n'

if "${docker[@]}" run --rm --pull never --network none \
  --env DOTENV_CONFIG_PATH=/dev/null \
  --env 'DATABASE_URL=postgresql://synthetic:synthetic@127.0.0.1:1/eth_migration_unreachable_test?connect_timeout=1' \
  "$candidate_id" > "$tmp/failure.log" 2>&1; then
  printf 'FAIL migration succeeded against unreachable database\n'
  exit 1
fi
grep -Fq 'P1001' "$tmp/failure.log" || {
  printf 'FAIL expected Prisma connection error P1001\n'
  exit 1
}
printf 'PASS unreachable database produces nonzero migration exit\n'
printf 'MIGRATION_IMAGE_ACCEPTED — disposable fixture cleanup follows\n'
