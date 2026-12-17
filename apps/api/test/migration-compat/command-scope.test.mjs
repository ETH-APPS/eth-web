import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import {
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rm,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { createCommandScope } from './command-scope.mjs';

// Parent stays alive to reap its child, including after escalation. Neither
// process depends on the runner's pipes, and both have a self-expiry as a backstop.
const parent = ({ ready, scratch, stubborn }) => `
  const { spawn } = require('node:child_process');
  const fs = require('node:fs');
  const child = spawn(process.execPath, ['-e', ${JSON.stringify(`
    process.on('SIGTERM', () => {
      if (!${stubborn}) process.exit(0);
    });
    require('node:fs').writeFileSync(${JSON.stringify(ready + '.child')}, String(process.pid));
    setTimeout(() => process.exit(2), 15000);
  `)}], { stdio: 'ignore' });
  process.on('SIGTERM', () => {});
  child.once('exit', () => process.exit(0));
  fs.writeFileSync(${JSON.stringify(ready + '.parent')}, JSON.stringify({
    pid: process.pid, scratch: ${scratch ? JSON.stringify(scratch) : "require('node:path').dirname(process.env.TMPDIR)"}
  }));
`;

async function fixture(t) {
  const dir = await mkdtemp(join(tmpdir(), 'compat-process-test-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const control = spawn(
    process.execPath,
    ['-e', 'setTimeout(() => {}, 15000)'],
    { stdio: 'ignore' },
  );
  const controlExited = once(control, 'exit');
  t.after(async () => {
    control.kill();
    await controlExited;
  });
  return { dir, control, ready: join(dir, 'ready') };
}

async function readyPids(ready) {
  for (let i = 0; i < 250; i++) {
    try {
      return {
        ...JSON.parse(await readFile(ready + '.parent', 'utf8')),
        child: Number(await readFile(ready + '.child', 'utf8')),
      };
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      await delay(20);
    }
  }
  throw new Error('Fixture never became ready');
}

function assertStopped({ pid, child }, control) {
  for (const id of [pid, child]) {
    assert.ok(Number.isSafeInteger(id) && id > 1);
    assert.throws(() => process.kill(id, 0), { code: 'ESRCH' });
  }
  assert.throws(() => process.kill(-pid, 0), { code: 'ESRCH' });
  assert.equal(control.exitCode, null);
  assert.doesNotThrow(() => process.kill(control.pid, 0));
}

for (const stubborn of [false, true]) {
  test(
    stubborn
      ? 'timeout escalates for a SIGTERM-resistant child'
      : 'timeout stops parent and child',
    async (t) => {
      const { dir, ready, control } = await fixture(t);
      const scope = createCommandScope();
      const scratch = join(dir, 'snapshot');
      await mkdir(scratch);
      await assert.rejects(
        scope.run(
          process.execPath,
          ['-e', parent({ ready, scratch, stubborn })],
          {
            cwd: scratch,
            timeout: 800,
            maxBuffer: 1024,
          },
        ),
        stubborn
          ? /timed out.*stopped after SIGKILL/
          : /^Error: .*timed out after 800 ms$/,
      );
      scope.assertStopped();
      assertStopped(await readyPids(ready), control);
      await rm(scratch, { recursive: true });
      assert.deepEqual(await readdir(dir), ['ready.child', 'ready.parent']);
    },
  );
}

for (const signal of ['SIGINT', 'SIGTERM']) {
  test(`${signal} cancels the real runner and removes its snapshot before exit`, async (t) => {
    const { dir, ready, control } = await fixture(t);
    const bin = join(dir, 'bin');
    await mkdir(bin);
    // Only the first, read-only git command is replaced. It blocks until
    // cancellation, so this regression never invokes Docker, pnpm, or a DB.
    await writeFile(
      join(bin, 'git'),
      `#!/bin/sh\nexec ${quote(process.execPath)} -e ${quote(parent({ ready, stubborn: false }))}\n`,
      { mode: 0o700 },
    );
    const runner = spawn(
      process.execPath,
      [
        fileURLToPath(new URL('./run.mjs', import.meta.url)),
        'a'.repeat(40),
        'b'.repeat(40),
      ],
      {
        env: { PATH: `${bin}:/usr/bin:/bin`, TMPDIR: dir },
        stdio: ['ignore', 'pipe', 'pipe'],
      },
    );
    let output = '';
    for (const stream of [runner.stdout, runner.stderr]) {
      stream.setEncoding('utf8').on('data', (chunk) => {
        output += chunk;
      });
    }
    const exited = once(runner, 'close');
    t.after(async () => {
      runner.kill('SIGTERM');
      await exited;
    });
    const pids = await readyPids(ready);
    runner.kill(signal);
    runner.kill(signal);
    assert.deepEqual(await exited, [1, null], output);
    assert.match(output, new RegExp(`Cancelled by ${signal}`));
    assert.ok(
      output.includes(`Removed source snapshots: ${pids.scratch}`),
      output,
    );
    await assert.rejects(readdir(pids.scratch), { code: 'ENOENT' });
    assertStopped(pids, control);
  });
}

function quote(value) {
  return `'${value.replaceAll("'", "'\\''")}'`;
}
