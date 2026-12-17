import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';

const grace = 2_000;

export function runCancellation() {
  const controller = new AbortController();
  // Keep handling repeated signals while shutdown and cleanup are in progress.
  process.on('SIGINT', () =>
    controller.abort(new Error('Cancelled by SIGINT')),
  );
  process.on('SIGTERM', () =>
    controller.abort(new Error('Cancelled by SIGTERM')),
  );
  return controller.signal;
}

function signalGroup(pgid, signal) {
  try {
    process.kill(-pgid, signal);
    return true;
  } catch (error) {
    if (error.code === 'ESRCH') return false;
    throw error;
  }
}

async function waitForGroup(pgid, leaderExited) {
  const deadline = performance.now() + grace;
  while (true) {
    if (leaderExited() && !signalGroup(pgid, 0)) return true;
    if (performance.now() >= deadline) return false;
    await delay(25);
  }
}

export function createCommandScope() {
  if (!['darwin', 'linux'].includes(process.platform)) {
    throw new Error('Rehearsal process groups require macOS or Linux');
  }
  // Keep unconfirmed groups recorded for the lifetime of the run. Don't retry
  // signalling those IDs later, when the OS may have recycled them.
  const groups = new Set();
  return {
    assertStopped() {
      if (groups.size) {
        throw new Error(
          `Cannot confirm command groups stopped: ${[...groups].join(', ')}`,
        );
      }
    },

    async run(bin, args, { cwd, env, signal, timeout, maxBuffer }) {
      signal?.throwIfAborted();
      const child = spawn(bin, args, {
        cwd,
        env,
        detached: true,
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      // POSIX detached spawn creates a new session with PGID equal to the child PID.
      const pgid = child.pid;
      if (pgid) groups.add(pgid);

      let exited = false;
      let spawnError;
      child.once('exit', () => {
        exited = true;
      });
      child.once('error', (error) => {
        spawnError = error;
      });
      const closed = new Promise((resolve) =>
        child.once('close', (code, sig) => resolve({ code, sig })),
      );
      const { promise: interrupted, resolve: interrupt } =
        Promise.withResolvers();
      const abort = () => interrupt({ failure: signal.reason.message });
      signal?.addEventListener('abort', abort, { once: true });
      const timer = setTimeout(
        () => interrupt({ failure: `timed out after ${timeout} ms` }),
        timeout,
      );

      const output = { stdout: [], stderr: [] };
      for (const name of ['stdout', 'stderr']) {
        let bytes = 0;
        child[name].on('data', (chunk) => {
          bytes += chunk.length;
          if (bytes <= maxBuffer) output[name].push(chunk);
          else interrupt({ failure: `${name} exceeded output limit` });
        });
        child[name].on('error', () =>
          interrupt({ failure: `could not read ${name}` }),
        );
      }

      try {
        let { code, sig, failure } = await Promise.race([closed, interrupted]);
        if (pgid) {
          try {
            if (!exited || signalGroup(pgid, 0)) {
              failure ??= 'left processes running after command exit';
              signalGroup(pgid, 'SIGTERM');
              if (!(await waitForGroup(pgid, () => exited))) {
                signalGroup(pgid, 'SIGKILL');
                if (!(await waitForGroup(pgid, () => exited))) {
                  throw new Error('group still present after SIGKILL');
                }
                failure += `; group ${pgid} stopped after SIGKILL`;
              }
            }
            groups.delete(pgid);
          } catch (error) {
            failure = `${failure ?? 'command shutdown failed'}; cannot confirm group ${pgid} stopped (${error.code ?? error.message})`;
          }
        }
        const stdout = Buffer.concat(output.stdout).toString();
        const stderr = Buffer.concat(output.stderr).toString();
        if (failure || spawnError || code !== 0) {
          throw Object.assign(
            new Error(
              `${bin}: ${failure ?? `exit ${sig ?? spawnError?.code ?? code}`}`,
            ),
            {
              code: spawnError?.code ?? code,
              stdout,
              stderr,
            },
          );
        }
        return { stdout, stderr };
      } finally {
        clearTimeout(timer);
        signal?.removeEventListener('abort', abort);
        // Do not let unconfirmed processes or inherited pipes keep the runner
        // alive indefinitely. The cleanup gate still retains their resources.
        child.stdout.destroy();
        child.stderr.destroy();
        child.unref();
      }
    },
  };
}
