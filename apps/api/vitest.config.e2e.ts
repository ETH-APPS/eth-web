import { defineConfig } from 'vitest/config';
import { config } from 'dotenv';

config({ path: process.env.API_TEST_ENV_FILE ?? '.env.test', override: true });
// Never allow a shell or dotenv file to start live provider requests in tests.
process.env.RMB_RATE_SCHEDULER_ENABLED = 'false';
process.env.RMB_RATE_DEPLOYMENT_ENV = 'development';
delete process.env.API_CO_ID_KEY;

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    setupFiles: ['./test/setup-auth-rate-limits.ts'],
    // RMB HTTP and scheduler suites exercise the same migrated singleton.
    fileParallelism: false,
    root: './',
    include: ['**/*.e2e-spec.ts'],
  },
});
