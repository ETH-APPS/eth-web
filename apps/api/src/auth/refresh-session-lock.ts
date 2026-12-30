import type { Prisma } from '../generated/prisma/client.js';

export async function lockRefreshFamily(
  db: Prisma.TransactionClient,
  familyId: string,
) {
  await db.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${familyId}, 0))::text`;
}
