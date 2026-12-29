import { createHash } from 'node:crypto';
import { ConflictException } from '@nestjs/common';
import type { PrismaService } from '../database/prisma.service.js';
import { Prisma } from '../generated/prisma/client.js';
import { fieldValidationException } from '../http/validation-exception.js';
import { idempotencyKeyPattern } from './remittance-request.dto.js';
import { ensurePaymentLifecycleEnabled } from './remittance-bill.js';

export function requireRemittanceKey(key: unknown) {
  if (typeof key !== 'string' || !idempotencyKeyPattern.test(key))
    throw fieldValidationException({
      'Idempotency-Key': [
        key === undefined || key === '' ? 'REQUIRED' : 'INVALID_FORMAT',
      ],
    });
  return key;
}

export { remittanceMutation as lifecycleMutation };

export function remittanceMutation(
  prisma: PrismaService,
  key: { actorId: string; scope: string; key: string },
  resource: { resourceType: string; resourceId: string },
  payload: Prisma.InputJsonValue,
  apply: (db: Prisma.TransactionClient) => Promise<Prisma.InputJsonObject>,
  ensureEnabled = ensurePaymentLifecycleEnabled,
) {
  const requestFingerprint = createHash('sha256')
    .update(JSON.stringify(payload))
    .digest('hex');
  return prisma.$transaction(
    async (db) => {
      await db.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended(${JSON.stringify([key.actorId, key.scope, key.key])}, 0))`;
      const replay = await db.remittanceIdempotency.findUnique({
        where: { actorId_scope_key: key },
      });
      if (replay) {
        if (replay.requestFingerprint !== requestFingerprint)
          throw new ConflictException({
            code: 'REMITTANCE_IDEMPOTENCY_CONFLICT',
            message: 'Idempotency-Key is already used with a different payload',
          });
        return replay.response;
      }
      ensureEnabled();
      const response = await apply(db);
      await db.remittanceIdempotency.create({
        data: { ...key, ...resource, requestFingerprint, response },
      });
      return response;
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
  );
}
