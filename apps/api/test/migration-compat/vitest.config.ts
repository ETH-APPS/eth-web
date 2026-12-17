import { defineConfig } from 'vitest/config';

// Deliberately excluded from the regular unit/e2e globs: only the runner
// supplies a freshly created and verified database plus a rehearsal phase.
export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    include: ['test/migration-compat/glossary.compat-spec.ts'],
    fileParallelism: false,
    testTimeout: 30_000,
  },
});
