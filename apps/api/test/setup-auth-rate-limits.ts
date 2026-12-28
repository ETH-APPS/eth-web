import { Pool } from 'pg';
import { afterAll, beforeEach } from 'vitest';

const url = process.env.DATABASE_URL;
if (!url || !new URL(url).pathname.endsWith('_test')) {
  throw new Error('API tests require a dedicated *_test database');
}
const pool = new Pool({ connectionString: url });

// Suites share a sequential database and loopback IP. Each use case gets its
// own budgets while retaining the real guard, storage and production limits.
beforeEach(async () => {
  await pool.query('DELETE FROM "AuthRateLimit"');
});

afterAll(async () => {
  try {
    await pool.query('DELETE FROM "AuthRateLimit"');
  } finally {
    await pool.end();
  }
});
