#!/usr/bin/env bash
set -euo pipefail

fail() {
  printf 'API CI: %s\n' "$1" >&2
  exit 1
}

cd "$(dirname "$0")/../../.."
for file in .env* apps/api/.env*; do
  [[ -e "$file" || -L "$file" ]] || continue
  case "$file" in
    *.env.example|*.env.test.example) ;;
    *) fail 'use a clean source copy without application dotenv files' ;;
  esac
done

container=${API_CI_DB_CONTAINER:-}
port=${API_CI_DB_PORT:-}
[[ "$container" =~ ^[0-9a-f]{64}$ ]] || fail 'expected the fixture container ID'
[[ "$port" =~ ^[1-9][0-9]{0,4}$ ]] && (( port <= 65535 )) || fail 'invalid fixture port'

fixture=$(docker inspect --type container --format \
  '{{index .Config.Labels "io.ethcargo.api-ci"}} {{.Config.Image}} {{.State.Health.Status}} {{index .HostConfig.Tmpfs "/var/lib/postgresql/data"}}' \
  "$container")
[[ "$fixture" == 'true postgres:17-bookworm healthy rw,size=256m' ]] ||
  fail 'expected a healthy PostgreSQL 17 CI fixture with tmpfs data'
docker port "$container" 5432/tcp | grep -Ex "(127\.0\.0\.1|0\.0\.0\.0):${port}" >/dev/null ||
  fail 'host port does not belong to the fixture container'

# Do not inherit DATABASE_URL, provider credentials, or dotenv overrides.
# Both Prisma and the e2e config are pointed at an empty file explicitly.
exec env -i PATH="$PATH" HOME="$HOME" TMPDIR="${TMPDIR:-/tmp}" CI=true \
  DATABASE_URL="postgresql://eth_api_ci:api-ci-fixture-only@127.0.0.1:${port}/eth_api_ci_test" \
  DOTENV_CONFIG_PATH=/dev/null API_TEST_ENV_FILE=/dev/null \
  JWT_ACCESS_SECRET=api-ci-only-synthetic-jwt-secret-not-for-runtime \
  RMB_RATE_DEPLOYMENT_ENV=development RMB_RATE_SCHEDULER_ENABLED=false \
  pnpm --filter api "$@"