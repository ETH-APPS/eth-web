import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import {
  lockRemittanceBill,
  RemittanceClock,
} from '../remittance-requests/remittance-bill.js';
import { remittanceMutation } from '../remittance-requests/remittance-mutation.js';
import { RemittancePaymentService } from './remittance-payment.service.js';
import {
  ensurePayoutEnabled,
  payoutBlocking,
  payoutDocument,
  payoutProofSelect,
  payoutSelect,
  payoutState,
} from './remittance-payout-state.js';

const billSelect = {
  id: true,
  requestId: true,
  status: true,
  version: true,
  totalPayableIdr: true,
  request: { select: { status: true } },
} satisfies Prisma.RemittanceBillSelect;

@Injectable()
export class RemittancePayoutService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: RemittanceClock,
    private readonly payments: RemittancePaymentService,
  ) {}

  start(actorId: string, billId: string, key: string, expectedVersion: number) {
    return remittanceMutation(
      this.prisma,
      { actorId, scope: `payout-start:${billId}`, key },
      { resourceType: 'RemittanceBill', resourceId: billId },
      [expectedVersion],
      async (db) => {
        const location = await db.remittanceBill.findUnique({
          where: { id: billId },
          select: { requestId: true },
        });
        if (!location) throw new NotFoundException('Bill not found');
        await lockRemittanceBill(db, location.requestId, billId);
        const bill = await db.remittanceBill.findUniqueOrThrow({
          where: { id: billId },
          select: billSelect,
        });
        if (
          bill.requestId !== location.requestId ||
          bill.status !== 'PAID' ||
          bill.request.status !== 'APPROVED' ||
          bill.version !== expectedVersion
        )
          throw new ConflictException(
            'Bill is not eligible for payout or its version has changed',
          );
        const funds = await db.remittancePayment.aggregate({
          where: { billId, status: 'VERIFIED' },
          _sum: { verifiedAmountIdr: true },
        });
        if (!funds._sum.verifiedAmountIdr?.gte(bill.totalPayableIdr))
          throw new ConflictException('Verified funds are insufficient');
        if (
          await db.remittancePayoutAttempt.findFirst({
            where: { requestId: bill.requestId, ...payoutBlocking },
            select: { id: true },
          })
        )
          throw new ConflictException(
            'Request already has an open, unknown or successful payout',
          );
        const previous = await db.remittancePayoutAttempt.aggregate({
          where: { billId },
          _max: { attemptNo: true },
        });
        const now = this.clock.now();
        await db.remittanceBill.update({
          where: { id: billId },
          data: { version: { increment: 1 } },
        });
        const attempt = await db.remittancePayoutAttempt.create({
          data: {
            billId,
            requestId: bill.requestId,
            attemptNo: (previous._max.attemptNo ?? 0) + 1,
            processedById: actorId,
            createdAt: now,
            updatedAt: now,
          },
          select: payoutSelect,
        });
        await db.remittanceActivityLog.create({
          data: {
            requestId: bill.requestId,
            actorId,
            createdAt: now,
            action: 'PAYOUT_STARTED',
            metadata: {
              billId,
              payoutAttemptId: attempt.id,
              attemptNo: attempt.attemptNo,
              billVersion: attempt.bill.version,
            },
          },
        });
        return { ...payoutState(attempt, true, true), proofs: [] };
      },
      ensurePayoutEnabled,
    );
  }

  private async location(db: Prisma.TransactionClient, id: string) {
    const row = await db.remittancePayoutAttempt.findUnique({
      where: { id },
      select: { billId: true, requestId: true },
    });
    if (!row) throw new NotFoundException('Payout attempt not found');
    return row;
  }

  private async eligible(
    db: Prisma.TransactionClient,
    id: string,
    version: number,
    unknown = false,
  ) {
    const row = await db.remittancePayoutAttempt.findUnique({
      where: { id },
      select: {
        requestId: true,
        version: true,
        status: true,
        bill: { select: billSelect },
      },
    });
    if (!row) throw new NotFoundException('Payout attempt not found');
    if (
      row.version !== version ||
      !(
        row.status === 'PROCESSING' ||
        (!unknown && row.status === 'UNKNOWN')
      ) ||
      row.bill.status !== 'PAID' ||
      row.bill.request.status !== 'APPROVED'
    )
      throw new ConflictException(
        'Payout attempt state or version has changed',
      );
    return row;
  }

  private async lock(
    db: Prisma.TransactionClient,
    id: string,
    location: { billId: string; requestId: string },
    version: number,
    unknown = false,
  ) {
    await lockRemittanceBill(db, location.requestId, location.billId);
    await db.$queryRaw`SELECT id FROM "RemittancePayoutAttempt" WHERE id = ${id}::uuid FOR NO KEY UPDATE`;
    const row = await this.eligible(db, id, version, unknown);
    if (row.requestId !== location.requestId || row.bill.id !== location.billId)
      throw new ConflictException('Payout attempt changed Bills');
    return row;
  }

  resolve(
    actorId: string,
    id: string,
    key: string,
    expectedVersion: number,
    status: 'FAILED' | 'UNKNOWN',
    reason: string,
  ) {
    return remittanceMutation(
      this.prisma,
      { actorId, scope: `payout-${status}:${id}`, key },
      { resourceType: 'RemittancePayoutAttempt', resourceId: id },
      [expectedVersion, reason],
      async (db) => {
        const location = await this.location(db, id);
        const previous = await this.lock(
          db,
          id,
          location,
          expectedVersion,
          status === 'UNKNOWN',
        );
        const now = this.clock.now();
        const row = await db.remittancePayoutAttempt.update({
          where: { id },
          data: {
            status,
            failureReason: reason,
            completedAt: status === 'FAILED' ? now : null,
            processedById: actorId,
            version: { increment: 1 },
            updatedAt: now,
          },
          select: payoutSelect,
        });
        await db.remittanceActivityLog.create({
          data: {
            requestId: location.requestId,
            actorId,
            createdAt: now,
            action:
              status === 'FAILED' ? 'PAYOUT_FAILED' : 'PAYOUT_MARKED_UNKNOWN',
            metadata: {
              payoutAttemptId: id,
              billId: location.billId,
              attemptNo: row.attemptNo,
              previousStatus: previous.status,
              previousVersion: expectedVersion,
              version: row.version,
              reason,
            },
          },
        });
        return { ...payoutState(row, true, true), proofs: [] };
      },
      ensurePayoutEnabled,
    );
  }

  async succeed(
    actorId: string,
    id: string,
    key: string,
    input: { expectedVersion: number; transferReference: string },
    files: Express.Multer.File[],
    receivedAt: Date,
  ) {
    const location = await this.location(this.prisma, id);
    return this.payments.uploadProofs({
      actorId,
      key,
      scope: `payout-succeed:${id}`,
      files,
      receiptFields: [input.expectedVersion, input.transferReference],
      resourceType: 'RemittancePayoutAttempt',
      prepare: async () => {
        ensurePayoutEnabled();
        await this.eligible(this.prisma, id, input.expectedVersion);
      },
      finalize: async (db, proofs) => {
        ensurePayoutEnabled();
        const previous = await this.lock(
          db,
          id,
          location,
          input.expectedVersion,
        );
        const now = this.clock.now();
        const row = await db.remittancePayoutAttempt.update({
          where: { id },
          data: {
            status: 'SUCCEEDED',
            transferReference: input.transferReference,
            failureReason: null,
            processedById: actorId,
            completedAt: now,
            updatedAt: now,
            version: { increment: 1 },
            proofs: {
              create: proofs.map((proof) => ({
                ...proof,
                uploadedAt: receivedAt,
                uploadedById: actorId,
              })),
            },
          },
          select: {
            ...payoutSelect,
            proofs: { select: payoutProofSelect, orderBy: { id: 'asc' } },
          },
        });
        const { proofs: saved, ...attempt } = row;
        return {
          requestId: location.requestId,
          audit: {
            action: 'PAYOUT_SUCCEEDED',
            createdAt: now,
            metadata: {
              payoutAttemptId: id,
              billId: location.billId,
              attemptNo: row.attemptNo,
              previousStatus: previous.status,
              previousVersion: input.expectedVersion,
              version: row.version,
              transferReference: input.transferReference,
              proofCount: saved.length,
            },
          },
          response: {
            ...payoutState(attempt, true),
            proofs: saved.map((proof) =>
              payoutDocument(proof, row.attemptNo, row.status),
            ),
          },
        };
      },
    });
  }
}
