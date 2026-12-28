import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import {
  copyFile,
  mkdir,
  mkdtemp,
  realpath,
  readdir,
  rm,
} from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { createCommandScope, runCancellation } from './command-scope.mjs';

const commands = createCommandScope();
const repo = fileURLToPath(new URL('../../../../', import.meta.url));
const harness = fileURLToPath(new URL('.', import.meta.url));
const image = 'postgres:17-bookworm';
const label = 'io.ethcargo.migration-compat';
const user = 'compat_fixture';
const database = 'migration_compat_test';
const dataPath = '/var/lib/postgresql/data';
const tmpfs = 'rw,size=256m';
const run = randomUUID();
const password = randomUUID();
const jwt = `${randomUUID()}${randomUUID()}`;
const signal = runCancellation();

function sanitized(text = '') {
  return text
    .replaceAll(password, '[redacted]')
    .replaceAll(jwt, '[redacted]')
    .replace(/postgres(?:ql)?:\/\/[^\s"'`]+/gi, '[database URL]')
    .replace(/[\w-]{16,}\.[\w-]{16,}\.[\w-]{16,}/g, '[token]');
}

const [baseline, candidate, ...flags] = process.argv.slice(2);
const checkApi = flags.includes('--check-api');
const offline = flags.includes('--offline-verified-lockfile');
const scenarioFile = flags.includes('--auth')
  ? 'auth.compat-spec.ts'
  : flags.includes('--sidebar-cta')
    ? 'sidebar-cta.compat-spec.ts'
    : flags.includes('--banner-link')
      ? 'banner-link.compat-spec.ts'
      : flags.includes('--banner')
        ? 'banner.compat-spec.ts'
        : 'glossary.compat-spec.ts';
const sha = /^[0-9a-f]{40}$/;
assert.ok(
  sha.test(baseline) &&
    sha.test(candidate) &&
    flags.every((flag) =>
      [
        '--check-api',
        '--offline-verified-lockfile',
        '--banner',
        '--banner-link',
        '--sidebar-cta',
        '--auth',
      ].includes(flag),
    ) &&
    flags.filter((flag) =>
      ['--banner', '--banner-link', '--sidebar-cta', '--auth'].includes(flag),
    ).length <= 1 &&
    new Set(flags).size === flags.length,
  'Usage: node apps/api/test/migration-compat/run.mjs BASELINE_SHA CANDIDATE_SHA [--banner | --banner-link | --sidebar-cta | --auth] [--check-api] [--offline-verified-lockfile]',
);

const scratch = await realpath(
  await mkdtemp(join(tmpdir(), 'eth-migration-compat-')),
);
const home = join(scratch, 'home');
const env = {
  PATH: process.env.PATH,
  HOME: home,
  TMPDIR: join(scratch, 'tmp'),
  CI: 'true',
  COREPACK_HOME:
    process.env.COREPACK_HOME ?? join(homedir(), '.cache/node/corepack'),
  COREPACK_ENABLE_DOWNLOAD_PROMPT: '0',
  DOTENV_CONFIG_PATH: '/dev/null',
  API_TEST_ENV_FILE: '/dev/null',
  JWT_ACCESS_SECRET: jwt,
  RMB_RATE_DEPLOYMENT_ENV: 'development',
  RMB_RATE_SCHEDULER_ENABLED: 'false',
  LOG_HTTP_BODY: 'false',
  LOG_LEVEL: 'silent',
};

async function command(bin, args, options = {}) {
  return commands.run(bin, args, {
    cwd: repo,
    env,
    signal,
    timeout: 180_000,
    maxBuffer: 16 * 1024 * 1024,
    ...options,
  });
}

const git = async (...args) => (await command('git', args)).stdout.trim();
// Pin the daemon to the local Unix socket; never inherit DOCKER_HOST/context.
const docker = async (args, options) =>
  (
    await command(
      'docker',
      ['--host', 'unix:///var/run/docker.sock', ...args],
      options,
    )
  ).stdout.trim();
const fixtures = [];

async function version(role, revision) {
  const root = join(scratch, role);
  await mkdir(root);
  const archive = join(scratch, `${role}.tar`);
  await git('archive', '--format=tar', `--output=${archive}`, revision);
  await command('tar', ['-xf', archive, '-C', root]);
  await rm(archive);
  const api = join(root, 'apps/api');
  for (const directory of [root, api]) {
    for (const item of await readdir(directory)) {
      assert.ok(
        !item.startsWith('.env') ||
          ['.env.example', '.env.test.example'].includes(item),
        'Tracked operational dotenv files are not permitted in the fixture',
      );
    }
  }
  const testDir = join(api, 'test/migration-compat');
  await mkdir(testDir, { recursive: true });
  for (const file of ['vitest.config.ts', scenarioFile]) {
    await copyFile(join(harness, file), join(testDir, file));
  }
  const args = ['install', '--frozen-lockfile'];
  const store = process.env.API_COMPAT_PNPM_STORE;
  if (store || offline) {
    assert.ok(
      store?.startsWith('/'),
      'API_COMPAT_PNPM_STORE must be an absolute path',
    );
    args.push('--store-dir', store);
    args.push(
      ...(offline ? ['--offline', '--trust-lockfile'] : ['--prefer-offline']),
    );
  }
  await pnpm(root, `${role}: install frozen dependencies`, args);
  await pnpm(root, `${role}: validate schema`, ['db:validate']);
  await pnpm(root, `${role}: generate client`, ['db:generate']);
  const client = await realpath(join(api, 'src/generated/prisma/client.ts'));
  const dependencies = await realpath(join(api, 'node_modules/@prisma/client'));
  assert.ok(
    client.startsWith(`${root}/`) && dependencies.startsWith(`${root}/`),
    `${role}: generated client and dependency resolution must stay in its own snapshot`,
  );
  console.log(
    `${role}: ${revision}\n  generated client: ${client}\n  Prisma dependency: ${dependencies}`,
  );
  return root;
}

async function pnpm(cwd, title, args, extraEnv = {}) {
  console.log(`== ${title} ==`);
  const { stdout, stderr } = await command(
    'pnpm',
    ['--filter', 'api', ...args],
    {
      cwd,
      env: { ...env, ...extraEnv },
      timeout: args[0] === 'install' ? 600_000 : 180_000,
    },
  );
  if (stdout.trim()) console.log(sanitized(stdout.trim()));
  if (stderr.trim()) console.error(sanitized(stderr.trim()));
}

async function verify(fixture) {
  const [info] = JSON.parse(
    await docker(['inspect', '--type', 'container', fixture.id]),
  );
  const bindings = info.NetworkSettings.Ports['5432/tcp'];
  assert.ok(
    info.Id === fixture.id &&
      info.Name === `/${fixture.name}` &&
      info.Config.Labels[label] === fixture.name &&
      info.Image === fixture.imageId &&
      info.State.Running &&
      info.HostConfig.Tmpfs[dataPath] === tmpfs &&
      !info.Mounts.some((mount) => mount.Type !== 'tmpfs') &&
      Object.keys(info.NetworkSettings.Ports).length === 1 &&
      bindings?.length === 1 &&
      bindings[0].HostIp === '127.0.0.1' &&
      /^[1-9]\d{0,4}$/.test(bindings[0].HostPort) &&
      Number(bindings[0].HostPort) <= 65535,
    'Refusing database access: fixture identity or isolation mismatch',
  );
  return bindings[0].HostPort;
}

async function sql(fixture, query) {
  await verify(fixture);
  return docker([
    'exec',
    fixture.id,
    'psql',
    '-XAt',
    '-w',
    '-v',
    'ON_ERROR_STOP=1',
    '-U',
    user,
    '-d',
    database,
    '-c',
    query,
  ]);
}

const identityQuery = `SELECT system_identifier::text || ':' || oid::text
  FROM pg_control_system(), pg_database WHERE datname = current_database()`;

async function createFixture(suffix) {
  const name = `eth-compat-${run}-${suffix}`;
  const imageId = await docker([
    'image',
    'inspect',
    '--format',
    '{{.Id}}',
    image,
  ]);
  const fixture = { name, imageId };
  fixtures.push(fixture);
  fixture.id = await docker(
    [
      'run',
      '--detach',
      '--pull=never',
      '--name',
      name,
      '--label',
      `${label}=${name}`,
      '--tmpfs',
      `${dataPath}:${tmpfs}`,
      '--publish',
      '127.0.0.1::5432',
      '--env',
      'POSTGRES_USER',
      '--env',
      'POSTGRES_PASSWORD',
      '--env',
      'POSTGRES_DB',
      imageId,
    ],
    {
      env: {
        ...env,
        POSTGRES_USER: user,
        POSTGRES_PASSWORD: password,
        POSTGRES_DB: database,
      },
    },
  );
  assert.match(fixture.id, /^[a-f0-9]{64}$/);
  const port = await verify(fixture);
  // The image starts a temporary server without TCP during initdb. Wait for the final server.
  for (let attempt = 0; ; attempt++) {
    try {
      await docker([
        'exec',
        fixture.id,
        'pg_isready',
        '-h',
        '127.0.0.1',
        '-U',
        user,
        '-d',
        database,
      ]);
      break;
    } catch (error) {
      if (![1, 2].includes(error.code) || attempt >= 59) throw error;
      await delay(500, undefined, { signal });
    }
  }
  assert.equal(
    await sql(
      fixture,
      "SELECT count(*) FROM pg_tables WHERE schemaname='public'",
    ),
    '0',
  );
  assert.match(await sql(fixture, 'SHOW server_version_num'), /^17\d{4}$/);
  fixture.identity = await sql(fixture, identityQuery);
  assert.match(fixture.identity, /^\d+:\d+$/);
  console.log(
    `${suffix}: PG17 container ${fixture.id}, loopback port ${port}, DB identity ${fixture.identity}`,
  );
  fixture.port = port;
  return fixture;
}

async function withDatabase(fixture, root, title, args, extraEnv) {
  assert.equal(await verify(fixture), fixture.port);
  assert.equal(await sql(fixture, identityQuery), fixture.identity);
  await pnpm(root, title, args, {
    DATABASE_URL: `postgresql://${user}:${password}@127.0.0.1:${fixture.port}/${database}`,
    ...extraEnv,
  });
}

const migrationLedger = (fixture) =>
  sql(
    fixture,
    `SELECT concat_ws(':', id, migration_name,
  checksum, finished_at, rolled_back_at) FROM "_prisma_migrations" ORDER BY migration_name, id`,
  );

async function removeFixture(fixture) {
  // If docker run was interrupted before it returned an ID, find only this run's label.
  const ids = fixture.id
    ? [fixture.id]
    : (
        await docker(
          [
            'ps',
            '-aq',
            '--no-trunc',
            '--filter',
            `label=${label}=${fixture.name}`,
          ],
          { signal: undefined },
        )
      )
        .split(/\s+/)
        .filter(Boolean);
  for (const id of ids) {
    assert.match(id, /^[a-f0-9]{64}$/);
    const owner = await docker(
      [
        'inspect',
        '--type',
        'container',
        '--format',
        `{{index .Config.Labels "${label}"}}`,
        id,
      ],
      { signal: undefined },
    );
    assert.equal(
      owner,
      fixture.name,
      'Refusing cleanup of a container not owned by this run',
    );
    await docker(['rm', '-f', '-v', id], { signal: undefined });
    assert.equal(
      await docker(['ps', '-aq', '--no-trunc', '--filter', `id=${id}`], {
        signal: undefined,
      }),
      '',
      'Fixture container still exists after cleanup',
    );
    console.log(`Removed fixture ${id}`);
  }
}

try {
  await mkdir(env.TMPDIR);
  await mkdir(home);
  for (const revision of [baseline, candidate]) {
    assert.equal(
      await git('rev-parse', '--verify', `${revision}^{commit}`),
      revision,
    );
  }
  const changes = await git(
    'diff',
    '--name-status',
    baseline,
    candidate,
    '--',
    'apps/api/prisma.config.ts',
    'apps/api/prisma',
  );
  console.log(
    changes ||
      'Prisma config/schema/migrations identical: no-new-migration rehearsal',
  );
  const oldRoot = await version('baseline', baseline);
  const newRoot = await version('candidate', candidate);

  const fixture = await createFixture('rehearsal');
  const scenario = (root, phase) =>
    withDatabase(
      fixture,
      root,
      `HTTP ${phase}`,
      [
        'exec',
        'vitest',
        'run',
        '--config',
        'test/migration-compat/vitest.config.ts',
        `test/migration-compat/${scenarioFile}`,
      ],
      {
        COMPAT_PHASE: phase,
        COMPAT_DB_ID: fixture.identity,
        COMPAT_RECEIPT: join(scratch, 'candidate.json'),
      },
    );
  await withDatabase(fixture, oldRoot, 'A: baseline migrate deploy', [
    'db:migrate:deploy',
  ]);
  await scenario(oldRoot, 'baseline-write');
  const baselineLedger = await migrationLedger(fixture);
  assert.ok(baselineLedger, 'Expected a baseline migration history');
  await withDatabase(fixture, newRoot, 'D: candidate migrate deploy', [
    'db:migrate:deploy',
  ]);
  const upgradedLedger = await migrationLedger(fixture);
  assert.ok(
    baselineLedger
      .split('\n')
      .every((entry) => upgradedLedger.split('\n').includes(entry)),
    'Candidate deploy did not preserve recorded baseline migrations',
  );
  if (!changes) assert.equal(upgradedLedger, baselineLedger);
  console.log(
    `Migration ledger: ${baselineLedger.split('\n').length} → ${upgradedLedger.split('\n').length}`,
  );
  await scenario(newRoot, 'candidate-write');
  await scenario(oldRoot, 'baseline-return');
  assert.equal(
    await migrationLedger(fixture),
    upgradedLedger,
    'Unexpected migration ledger change after HTTP phases',
  );
  console.log(
    `Rehearsal PASS on DB identity ${fixture.identity}; no restore/down migration`,
  );

  if (checkApi) {
    await pnpm(newRoot, 'Candidate lint', ['lint']);
    await pnpm(newRoot, 'Candidate full typecheck', [
      'exec',
      'tsc',
      '--noEmit',
      '-p',
      'tsconfig.json',
    ]);
    await pnpm(newRoot, 'Candidate build', ['build']);
    await pnpm(newRoot, 'Candidate unit/spec tests', ['test']);
    const suite = await createFixture('existing-e2e');
    assert.notEqual(suite.identity, fixture.identity);
    await withDatabase(
      suite,
      newRoot,
      'Existing suite fixture migrate deploy',
      ['db:migrate:deploy'],
    );
    await withDatabase(suite, newRoot, 'Candidate existing e2e suite', [
      'test:e2e',
    ]);
  }
} catch (error) {
  console.error(sanitized(error.stdout));
  console.error(sanitized(error.stderr));
  console.error(sanitized(error.message));
  process.exitCode = 1;
} finally {
  try {
    for (const fixture of fixtures.reverse()) {
      commands.assertStopped();
      try {
        await removeFixture(fixture);
      } catch (error) {
        console.error(
          `Cleanup failed for fixture ${fixture.name}: ${sanitized(error.message)}`,
        );
        process.exitCode = 1;
      }
    }
    commands.assertStopped();
    await rm(scratch, { recursive: true, force: true });
    console.log(`Removed source snapshots: ${scratch}`);
  } catch (error) {
    console.error(`Cleanup incomplete: ${sanitized(error.message)}`);
    console.error(`Inspect source snapshots: ${scratch}`);
    if (fixtures.length) {
      console.error(
        `Inspect only containers with ${label} values: ${fixtures.map(({ name }) => name).join(', ')}`,
      );
    }
    process.exitCode = 1;
  }
  if (signal.aborted) process.exitCode = 1;
}
