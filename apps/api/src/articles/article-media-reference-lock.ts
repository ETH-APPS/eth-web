import type { Prisma } from '../generated/prisma/client.js';

// Article HTML and draft JSON do not have foreign keys to each image. Shared
// locks let normal writes run concurrently; deletion takes the exclusive lock.
export async function lockArticleMediaReferences(
  db: Prisma.TransactionClient,
  mode: 'write-reference' | 'delete-asset',
) {
  if (mode === 'delete-asset') {
    await db.$queryRaw`SELECT pg_advisory_xact_lock(68541, 1)::text`;
  } else {
    await db.$queryRaw`SELECT pg_advisory_xact_lock_shared(68541, 1)::text`;
  }
}
