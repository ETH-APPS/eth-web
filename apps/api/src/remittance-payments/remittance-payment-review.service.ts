import { createHash } from 'node:crypto';
import {
  ConflictException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { Prisma } from '../generated/prisma/client.js';
import {
  billPaymentSummary,
  extendPaymentWindow,
  initialPaymentWindowMs,
  lockRemittanceBill,
  lockRemittancePayment,
  maxBillVerifiedTotal,
  paymentLifecycleEnabled,
  RemittanceClock,
  sumVerifiedAmounts,
  topUpWindow,
} from '../remittance-requests/remittance-bill.js';
import {
  canReviewCancelledPayment,
  refundEnabled,
} from './remittance-refund-state.js';

export const paymentVerified = 'PAYMENT_VERIFIED';
export const paymentRejected = 'PAYMENT_REJECTED';

export const paymentReviewSelect = {
  id: true,
  paymentBankAccountId: true,
  status: true,
  version: true,
  verifiedAmountIdr: true,
  reviewedAt: true,
  rejectionReason: true,
  replacementOpenedAt: true,
  replacementDueAt: true,
  proofs: {
    select: { submissionNo: true },
    orderBy: { submissionNo: 'desc' },
    take: 1,
  },
} satisfies Prisma.RemittancePaymentSelect;

export function paymentReviewState(
  row: Prisma.RemittancePaymentGetPayload<{
    select: typeof paymentReviewSelect;
  }>,
) {
  const latestProof = row.proofs[0];
  if (!latestProof) throw new Error('Payment is missing proof metadata');
  return {
    id: row.id,
    paymentBankAccountId: row.paymentBankAccountId,
    status: row.status,
    version: row.version,
    submissionNo: latestProof.submissionNo,
    verifiedAmountIdr: row.verifiedAmountIdr?.toFixed(0) ?? null,
    reviewedAt: row.reviewedAt?.toISOString() ?? null,
    rejectionReason: row.rejectionReason,
  };
}

type ReviewDecision = { verifiedAmountIdr: string } | { reason: string };

@Injectable()
export class RemittancePaymentReviewService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: RemittanceClock,
  ) {}

  async decide(
    actorId: string,
    id: string,
    key: string,
    expectedVersion: number,
    submissionNo: number,
    decision: ReviewDecision,
  ) {
    const verify = 'verifiedAmountIdr' in decision;
    const scope = `payment-${verify ? 'verify' : 'reject'}:${id}`;
    const requestFingerprint = createHash('sha256')
      .update(JSON.stringify([expectedVersion, submissionNo, decision]))
      .digest('hex');
    const scopeKey = { actorId, scope, key };
    return this.prisma.$transaction(
      async (db) => {
        await db.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended(${JSON.stringify([actorId, scope, key])}, 0))`;
        const replay = await db.remittanceIdempotency.findUnique({
          where: { actorId_scope_key: scopeKey },
        });
        if (replay) {
          if (replay.requestFingerprint !== requestFingerprint)
            throw new ConflictException({
              code: 'REMITTANCE_IDEMPOTENCY_CONFLICT',
              message:
                'Idempotency-Key is already used with a different payload',
            });
          return replay.response;
        }
        if (process.env.REMITTANCE_PAYMENT_REVIEW_ENABLED !== 'true')
          throw new ServiceUnavailableException('Payment review is disabled');
        const location = await db.remittancePayment.findUnique({
          where: { id },
          select: { billId: true, bill: { select: { requestId: true } } },
        });
        if (!location)
          throw new NotFoundException('Remittance payment not found');
        await lockRemittanceBill(db, location.bill.requestId, location.billId);
        await lockRemittancePayment(db, id);
        const row = await db.remittancePayment.findUnique({
          where: { id },
          select: {
            ...paymentReviewSelect,
            bill: {
              select: {
                id: true,
                requestId: true,
                status: true,
                totalPayableIdr: true,
                topUpDueAt: true,
                topUpOpenedAt: true,
                resubmissionDueAt: true,
                request: { select: { status: true } },
              },
            },
          },
        });
        if (!row) throw new NotFoundException('Remittance payment not found');
        const { bill } = row;
        const cancelled = canReviewCancelledPayment(
          bill.request.status,
          bill.status,
        );
        if (
          bill.id !== location.billId ||
          bill.requestId !== location.bill.requestId ||
          (!cancelled &&
            (bill.request.status !== 'APPROVED' ||
              (bill.status !== 'AWAITING_PAYMENT' && bill.status !== 'PAID')))
        )
          throw new ConflictException('Payment is not reviewable');
        if (
          row.version !== expectedVersion ||
          row.proofs[0]?.submissionNo !== submissionNo ||
          row.status !== 'PENDING_REVIEW'
        )
          throw new ConflictException({
            code: 'REMITTANCE_PAYMENT_REVIEW_CONFLICT',
            message: 'Payment version, submission, or review state has changed',
          });

        const amount = verify
          ? new Prisma.Decimal(decision.verifiedAmountIdr)
          : null;
        const current = await db.remittancePayment.aggregate({
          where: { billId: bill.id, status: 'VERIFIED' },
          _sum: { verifiedAmountIdr: true },
        });
        const total = sumVerifiedAmounts([
          current._sum.verifiedAmountIdr ?? new Prisma.Decimal(0),
          ...(amount ? [amount] : []),
        ]);
        if (total.gt(maxBillVerifiedTotal))
          throw new ConflictException({
            code: 'REMITTANCE_VERIFIED_TOTAL_OVERFLOW',
            message: 'Verified total would exceed the supported IDR range',
          });

        const reviewedAt = this.clock.now();
        const dueAt = new Date(reviewedAt.getTime() + initialPaymentWindowMs);
        const paid = bill.status === 'PAID' || total.gte(bill.totalPayableIdr);
        const billStatus = cancelled
          ? bill.status
          : paid
            ? 'PAID'
            : 'AWAITING_PAYMENT';
        // A reject window is for the same transfer, not authorization for a new one.
        const topUpDueAt =
          cancelled || paid ? null : verify ? dueAt : bill.topUpDueAt;
        const topUpOpenedAt =
          cancelled || paid
            ? null
            : verify && (paymentLifecycleEnabled() || bill.topUpOpenedAt)
              ? extendPaymentWindow(topUpWindow(bill), reviewedAt).openedAt
              : bill.topUpOpenedAt;
        const resubmissionDueAt =
          cancelled || paid ? null : verify ? bill.resubmissionDueAt : dueAt;
        const updated = await db.remittancePayment.update({
          where: { id },
          data: {
            status: verify ? 'VERIFIED' : 'REJECTED',
            verifiedAmountIdr: amount,
            reviewedById: actorId,
            reviewedAt,
            rejectionReason: verify ? null : decision.reason,
            replacementOpenedAt: null,
            replacementDueAt: null,
            version: { increment: 1 },
          },
          select: paymentReviewSelect,
        });
        if (
          cancelled ||
          bill.status !== billStatus ||
          !paid ||
          (verify && refundEnabled())
        )
          await db.remittanceBill.update({
            where: { id: bill.id },
            data: {
              status: billStatus,
              topUpDueAt,
              topUpOpenedAt,
              resubmissionDueAt,
              version: { increment: 1 },
            },
          });

        const response = {
          ...paymentReviewState(updated),
          reviewedById: actorId,
          billId: bill.id,
          billStatus,
          topUpDueAt: topUpDueAt?.toISOString() ?? null,
          resubmissionDueAt: resubmissionDueAt?.toISOString() ?? null,
          paymentSummary: billPaymentSummary(bill.totalPayableIdr, total),
        };
        await db.remittanceActivityLog.create({
          data: {
            requestId: bill.requestId,
            actorId,
            action: verify ? paymentVerified : paymentRejected,
            createdAt: reviewedAt,
            metadata: {
              paymentId: id,
              billId: bill.id,
              submissionNo,
              previousVersion: expectedVersion,
              version: response.version,
              reviewedAt: reviewedAt.toISOString(),
              verifiedAmountIdr: response.verifiedAmountIdr,
              rejectionReason: response.rejectionReason,
              billStatus,
              topUpDueAt: response.topUpDueAt,
              resubmissionDueAt: response.resubmissionDueAt,
              paymentSummary: response.paymentSummary,
            },
          },
        });
        await db.remittanceIdempotency.create({
          data: {
            ...scopeKey,
            requestFingerprint,
            resourceType: 'RemittancePayment',
            resourceId: id,
            response,
          },
        });
        return response;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
    );
  }
}
