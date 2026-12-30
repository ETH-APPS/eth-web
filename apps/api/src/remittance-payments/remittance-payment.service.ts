import { createHash, randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import { PrismaService } from '../database/prisma.service.js';
import { Prisma } from '../generated/prisma/client.js';
import { fieldValidationException } from '../http/validation-exception.js';
import { MAX_IMAGE_BYTES, validateImage } from '../media/validate-image.js';
import {
  ensurePaymentLifecycleEnabled,
  lockRemittanceBill,
  lockRemittancePayment,
  replacementWindow,
  topUpWindow,
  withinPaymentWindow,
} from '../remittance-requests/remittance-bill.js';
import {
  paymentRejected,
  paymentReviewSelect,
  paymentVerified,
} from './remittance-payment-review.service.js';
import {
  RemittanceProofStorage,
  remittanceStoragePrefix,
} from './remittance-proof-storage.js';
import {
  refundDocument,
  refundProofSelect,
} from './remittance-refund-state.js';
import {
  payoutDocument,
  payoutProofSelect,
} from './remittance-payout-state.js';

const billSelect = {
  requestId: true,
  status: true,
  expiresAt: true,
  topUpDueAt: true,
  topUpOpenedAt: true,
  request: { select: { status: true } },
} satisfies Prisma.RemittanceBillSelect;
type Bill = Prisma.RemittanceBillGetPayload<{ select: typeof billSelect }>;

export const proofSelect = {
  id: true,
  paymentId: true,
  submissionNo: true,
  mimeType: true,
  sizeBytes: true,
  uploadedAt: true,
} satisfies Prisma.RemittancePaymentProofSelect;

export function paymentDocument(
  proof: Prisma.RemittancePaymentProofGetPayload<{
    select: typeof proofSelect;
  }>,
) {
  return {
    ...proof,
    direction: 'CUSTOMER_TO_COMPANY' as const,
    uploadedAt: proof.uploadedAt.toISOString(),
    contentPath: `/remittance/documents/payment-proof/${proof.id}/content`,
  };
}

function ensurePayable(bill: Bill) {
  if (bill.request.status !== 'APPROVED' || bill.status !== 'AWAITING_PAYMENT')
    throw new ConflictException('Bill is not accepting payment');
}

function ensureReceiptInPaymentWindow(bill: Bill, receivedAt: Date) {
  if (
    receivedAt >= bill.expiresAt &&
    !withinPaymentWindow(topUpWindow(bill), receivedAt)
  )
    throw new ConflictException(
      'Payment proof was received outside the payment window',
    );
}

@Injectable()
export class RemittancePaymentService {
  private readonly logger = new Logger(RemittancePaymentService.name);

  constructor(
    private readonly db: PrismaService,
    private readonly storage: RemittanceProofStorage,
  ) {}

  private async ownedBill(
    db: Prisma.TransactionClient,
    actorId: string,
    billId: string,
  ) {
    const bill = await db.remittanceBill.findFirst({
      where: { id: billId, request: { customerId: actorId } },
      select: billSelect,
    });
    if (!bill) throw new NotFoundException('Bill not found');
    return bill;
  }

  async beforeUpload(actorId: string, billId: string, key: string) {
    const bill = await this.ownedBill(this.db, actorId, billId);
    // Replays must not be gated by the current Bill state or the write flag.
    if (
      await this.idempotency(this.db, actorId, `payment-submit:${billId}`, key)
    )
      return;
    this.ensureSubmitEnabled();
    ensurePayable(bill);
  }

  private idempotency(
    db: Prisma.TransactionClient,
    actorId: string,
    scope: string,
    key: string,
  ) {
    return db.remittanceIdempotency.findUnique({
      where: { actorId_scope_key: { actorId, scope, key } },
    });
  }

  private replay(
    existing: { requestFingerprint: string; response: Prisma.JsonValue },
    fingerprint: string,
  ) {
    if (existing.requestFingerprint !== fingerprint)
      throw new ConflictException({
        code: 'REMITTANCE_IDEMPOTENCY_CONFLICT',
        message: 'Idempotency-Key is already used with a different payload',
      });
    return existing.response;
  }

  private ensureSubmitEnabled() {
    if (process.env.REMITTANCE_PAYMENT_SUBMIT_ENABLED !== 'true')
      throw new ServiceUnavailableException(
        'Payment proof submission is disabled',
      );
  }

  private async activeAccount(db: Prisma.TransactionClient, id: string) {
    const account = await db.paymentBankAccount.findFirst({
      where: { id, isActive: true },
      select: { bankName: true, accountNumber: true, accountHolderName: true },
    });
    if (!account)
      throw fieldValidationException({
        paymentBankAccountId: ['INVALID_REFERENCE'],
      });
    return account;
  }

  async submit(
    actorId: string,
    billId: string,
    key: string,
    accountId: string,
    files: Express.Multer.File[],
    receivedAt: Date,
  ) {
    const bill = await this.ownedBill(this.db, actorId, billId);
    return this.uploadProofs({
      actorId,
      key,
      scope: `payment-submit:${billId}`,
      files,
      receiptFields: [accountId],
      prepare: async () => {
        this.ensureSubmitEnabled();
        ensurePayable(bill);
        ensureReceiptInPaymentWindow(bill, receivedAt);
        await this.activeAccount(this.db, accountId);
      },
      finalize: async (db, newProofs) => {
        await lockRemittanceBill(db, bill.requestId, billId);
        const current = await this.ownedBill(db, actorId, billId);
        if (current.requestId !== bill.requestId)
          throw new ConflictException('Bill changed during submission');
        // Do not recalculate receipt eligibility after a concurrent window extension.
        this.ensureSubmitEnabled();
        ensurePayable(current);
        await db.$queryRaw`SELECT id FROM "PaymentBankAccount" WHERE id = ${accountId}::uuid FOR SHARE`;
        const snapshot = await this.activeAccount(db, accountId);
        const payment = await db.remittancePayment.create({
          data: {
            billId,
            paymentBankAccountId: accountId,
            bankAccountSnapshot: snapshot,
            status: 'PENDING_REVIEW',
            createdAt: receivedAt,
            proofs: {
              create: newProofs.map((proof) => ({
                ...proof,
                submissionNo: 1,
                uploadedAt: receivedAt,
                uploadedById: actorId,
              })),
            },
          },
          select: { id: true, proofs: { select: proofSelect } },
        });
        return {
          requestId: current.requestId,
          submissionNo: 1,
          response: {
            id: payment.id,
            billId,
            paymentBankAccountId: accountId,
            bankAccountSnapshot: snapshot,
            status: 'PENDING_REVIEW',
            receivedAt: receivedAt.toISOString(),
            proofs: payment.proofs
              .map(paymentDocument)
              .sort((a, b) => a.id.localeCompare(b.id)),
          },
        };
      },
    });
  }

  private async ownedPayment(
    db: Prisma.TransactionClient,
    actorId: string,
    id: string,
  ) {
    const row = await db.remittancePayment.findFirst({
      where: { id, bill: { request: { customerId: actorId } } },
      select: {
        ...paymentReviewSelect,
        billId: true,
        bankAccountSnapshot: true,
        bill: { select: billSelect },
      },
    });
    if (!row) throw new NotFoundException('Payment not found');
    return row;
  }

  async beforeReplacement(actorId: string, id: string, key: string) {
    const payment = await this.ownedPayment(this.db, actorId, id);
    if (await this.idempotency(this.db, actorId, `payment-resubmit:${id}`, key))
      return;
    ensurePaymentLifecycleEnabled();
    this.ensureSubmitEnabled();
    ensurePayable(payment.bill);
    if (payment.status !== 'REJECTED')
      throw new ConflictException(
        'Only rejected payments accept replacement proof',
      );
  }

  async replace(
    actorId: string,
    id: string,
    key: string,
    input: { expectedVersion: number; submissionNo: number },
    files: Express.Multer.File[],
    receivedAt: Date,
  ) {
    const payment = await this.ownedPayment(this.db, actorId, id);
    const ensureReplaceable = (row: typeof payment) => {
      ensurePaymentLifecycleEnabled();
      this.ensureSubmitEnabled();
      ensurePayable(row.bill);
      if (
        row.status !== 'REJECTED' ||
        row.version !== input.expectedVersion ||
        row.proofs[0]?.submissionNo !== input.submissionNo
      )
        throw new ConflictException(
          'Payment version, submission, or review state has changed',
        );
    };
    return this.uploadProofs({
      actorId,
      key,
      scope: `payment-resubmit:${id}`,
      files,
      receiptFields: [input.expectedVersion, input.submissionNo],
      prepare: () => {
        ensureReplaceable(payment);
        if (!withinPaymentWindow(replacementWindow(payment), receivedAt))
          throw new ConflictException(
            'Payment proof was received outside the replacement window',
          );
      },
      finalize: async (db, newProofs) => {
        await lockRemittanceBill(db, payment.bill.requestId, payment.billId);
        await lockRemittancePayment(db, id);
        const current = await this.ownedPayment(db, actorId, id);
        if (
          current.billId !== payment.billId ||
          current.bill.requestId !== payment.bill.requestId
        )
          throw new ConflictException('Payment changed during submission');
        ensureReplaceable(current);
        const submissionNo = input.submissionNo + 1;
        const updated = await db.remittancePayment.update({
          where: { id },
          data: {
            status: 'PENDING_REVIEW',
            version: { increment: 1 },
            reviewedAt: null,
            reviewedById: null,
            rejectionReason: null,
            verifiedAmountIdr: null,
            replacementOpenedAt: null,
            replacementDueAt: null,
            proofs: {
              create: newProofs.map((proof) => ({
                ...proof,
                submissionNo,
                uploadedAt: receivedAt,
                uploadedById: actorId,
              })),
            },
          },
          select: {
            version: true,
            proofs: {
              where: { submissionNo },
              select: proofSelect,
              orderBy: { id: 'asc' },
            },
          },
        });
        return {
          requestId: current.bill.requestId,
          submissionNo,
          response: {
            id,
            billId: current.billId,
            paymentBankAccountId: current.paymentBankAccountId,
            bankAccountSnapshot: current.bankAccountSnapshot,
            status: 'PENDING_REVIEW',
            version: updated.version,
            submissionNo,
            receivedAt: receivedAt.toISOString(),
            proofs: updated.proofs.map(paymentDocument),
          },
        };
      },
    });
  }

  async uploadProofs({
    actorId,
    key,
    scope,
    receiptFields,
    files,
    prepare,
    finalize,
    resourceType = 'RemittancePayment',
  }: {
    actorId: string;
    key: string;
    scope: string;
    receiptFields: (number | string)[];
    files: Express.Multer.File[];
    prepare: () => void | Promise<void>;
    resourceType?:
      'RemittancePayment' | 'RemittancePayoutAttempt' | 'RemittanceRefund';
    finalize: (
      db: Prisma.TransactionClient,
      proofs: { storageKey: string; mimeType: string; sizeBytes: number }[],
    ) => Promise<{
      requestId: string;
      submissionNo?: number;
      audit?: {
        action: string;
        metadata: Prisma.InputJsonObject;
        createdAt: Date;
      };
      response: Prisma.InputJsonObject & { id: string; receivedAt?: string };
    }>;
  }) {
    if (!files.length || files.length > 5)
      throw fieldValidationException({ proofs: ['INVALID_COUNT'] });
    // Multipart ordering is preserved by Multer; names/boundaries are not data.
    const fingerprint = createHash('sha256')
      .update(
        JSON.stringify([
          ...receiptFields,
          files.map((file) =>
            createHash('sha256').update(file.buffer).digest('hex'),
          ),
        ]),
      )
      .digest('hex');
    const existing = await this.idempotency(this.db, actorId, scope, key);
    if (existing) return this.replay(existing, fingerprint);
    await prepare();

    const images: Awaited<ReturnType<typeof validateImage>>[] = [];
    for (const file of files)
      images.push(await validateImage(file, 'proofs', { strictStill: true }));
    const attemptedKeys: string[] = [];
    try {
      const prefix = remittanceStoragePrefix();
      const folder = {
        RemittancePayment: 'payment-proofs',
        RemittancePayoutAttempt: 'payout-proofs',
        RemittanceRefund: 'refund-proofs',
      }[resourceType];
      for (const image of images) {
        const storageKey = `${prefix}/${folder}/${randomUUID()}`;
        // Include the attempted key even if PUT times out after storing it.
        attemptedKeys.push(storageKey);
        await this.storage.put(storageKey, image.file.buffer, image.mimeType);
      }
    } catch {
      await this.cleanup(attemptedKeys);
      throw new ServiceUnavailableException(
        'Payment proof storage unavailable',
      );
    }

    let commitPossible = false;
    try {
      const result = await this.db.$transaction(
        async (db) => {
          await db.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended(${JSON.stringify([actorId, scope, key])}, 0))`;
          const winner = await this.idempotency(db, actorId, scope, key);
          if (winner)
            return {
              replayed: true,
              response: this.replay(winner, fingerprint),
            };
          const { requestId, submissionNo, response, audit } = await finalize(
            db,
            images.map((image, i) => ({
              storageKey: attemptedKeys[i],
              mimeType: image.mimeType,
              sizeBytes: image.file.size,
            })),
          );
          await db.remittanceActivityLog.create({
            data: {
              requestId,
              actorId,
              action:
                audit?.action ??
                (submissionNo === 1
                  ? 'PAYMENT_PROOF_SUBMITTED'
                  : 'PAYMENT_PROOF_RESUBMITTED'),
              createdAt: audit?.createdAt,
              metadata: audit?.metadata ?? {
                paymentId: response.id,
                submissionNo,
                proofCount: images.length,
                receivedAt: response.receivedAt,
              },
            },
          });
          await db.remittanceIdempotency.create({
            data: {
              actorId,
              scope,
              key,
              requestFingerprint: fingerprint,
              resourceType,
              resourceId: response.id,
              response,
            },
          });
          // Prisma can only attempt COMMIT after the callback returns successfully.
          commitPossible = true;
          return { replayed: false, response };
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
      );
      if (result.replayed) await this.cleanup(attemptedKeys);
      return result.response;
    } catch (error) {
      if (commitPossible) {
        this.logger.error({
          event: 'payment_proof_commit_uncertain',
          storageKeys: attemptedKeys,
        });
      } else {
        await this.cleanup(attemptedKeys);
      }
      if (
        error instanceof ConflictException ||
        error instanceof NotFoundException ||
        error instanceof ServiceUnavailableException ||
        error instanceof BadRequestException
      )
        throw error;
      // Do not propagate DB errors with potential private row data to HTTP logging.
      throw new InternalServerErrorException('Payment finalization failed');
    }
  }

  private async cleanup(keys: string[]) {
    await Promise.all(
      keys.map(async (key) => {
        try {
          await this.storage.remove(key);
        } catch {
          this.logger.error({
            event: 'payment_proof_cleanup_failed',
            storageKey: key,
          });
        }
      }),
    );
  }

  private visibility(user: AuthUser) {
    if (user.permissions.includes('CRM_ACCESS')) return {};
    if (user.role === 'CUSTOMER') return { customerId: user.id };
    throw new ForbiddenException('Insufficient access');
  }

  async listDocuments(user: AuthUser, requestId: string) {
    const visibility = this.visibility(user);
    return this.db.$transaction(
      async (db) => {
        const request = await db.remittanceRequest.findFirst({
          where: { id: requestId, ...visibility },
          select: { id: true },
        });
        if (!request)
          throw new NotFoundException('Remittance request not found');
        const proofs = await db.remittancePaymentProof.findMany({
          where: { payment: { bill: { request: { id: requestId } } } },
          select: {
            ...proofSelect,
            payment: {
              select: {
                status: true,
                proofs: {
                  select: { submissionNo: true },
                  orderBy: { submissionNo: 'desc' },
                  take: 1,
                },
              },
            },
          },
          orderBy: [{ uploadedAt: 'asc' }, { id: 'asc' }],
        });
        const decisions = await db.remittanceActivityLog.findMany({
          where: {
            requestId,
            action: { in: [paymentRejected, paymentVerified] },
          },
          select: { action: true, metadata: true },
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        });
        const reviewed = new Map<string, 'REJECTED' | 'VERIFIED'>();
        for (const { action, metadata } of decisions) {
          if (
            metadata &&
            typeof metadata === 'object' &&
            !Array.isArray(metadata) &&
            typeof metadata.paymentId === 'string' &&
            typeof metadata.submissionNo === 'number'
          )
            reviewed.set(
              `${metadata.paymentId}:${metadata.submissionNo}`,
              action === paymentVerified ? 'VERIFIED' : 'REJECTED',
            );
        }
        const incoming = proofs.map(({ payment, ...proof }) => ({
          ...paymentDocument(proof),
          reviewStatus:
            reviewed.get(`${proof.paymentId}:${proof.submissionNo}`) ??
            (payment.proofs[0]?.submissionNo === proof.submissionNo &&
            payment.status === 'PENDING_REVIEW'
              ? 'PENDING_REVIEW'
              : null),
        }));
        const outgoing = await db.remittancePayoutProof.findMany({
          where: { payoutAttempt: { requestId } },
          select: {
            ...payoutProofSelect,
            payoutAttempt: { select: { attemptNo: true, status: true } },
          },
        });
        const refunds = await db.remittanceRefundProof.findMany({
          where: { refund: { bill: { requestId } } },
          select: refundProofSelect,
        });
        return [
          ...incoming,
          ...refunds.map(refundDocument),
          ...outgoing.map(({ payoutAttempt, ...proof }) =>
            payoutDocument(
              proof,
              payoutAttempt.attemptNo,
              payoutAttempt.status,
            ),
          ),
        ].sort(
          (a, b) =>
            a.uploadedAt.localeCompare(b.uploadedAt) ||
            a.id.localeCompare(b.id),
        );
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  async readDocument(
    user: AuthUser,
    id: string,
    kind: 'payment' | 'payout' | 'refund',
  ) {
    const request = this.visibility(user);
    const select = {
      storageKey: true,
      sizeBytes: true,
      mimeType: true,
    } as const;
    const proof =
      kind === 'payment'
        ? await this.db.remittancePaymentProof.findFirst({
            where: { id, payment: { bill: { request } } },
            select,
          })
        : kind === 'payout'
          ? await this.db.remittancePayoutProof.findFirst({
              where: { id, payoutAttempt: { bill: { request } } },
              select,
            })
          : await this.db.remittanceRefundProof.findFirst({
              where: { id, refund: { bill: { request } } },
              select,
            });
    if (!proof) throw new NotFoundException('Transfer proof not found');
    const extension = {
      'image/jpeg': 'jpg',
      'image/png': 'png',
      'image/webp': 'webp',
    }[proof.mimeType];
    if (!extension || proof.sizeBytes < 1 || proof.sizeBytes > MAX_IMAGE_BYTES)
      throw new InternalServerErrorException('Invalid stored proof metadata');
    try {
      const body = await this.storage.read(proof.storageKey, proof.sizeBytes);
      return { body, mimeType: proof.mimeType, extension };
    } catch {
      throw new ServiceUnavailableException(
        'Payment proof storage unavailable',
      );
    }
  }
}
