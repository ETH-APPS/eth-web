import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { Prisma } from '../generated/prisma/client.js';
import { fieldValidationException } from '../http/validation-exception.js';
import {
  lockRemittanceBill,
  newTransferDeadline,
  RemittanceClock,
  sumVerifiedAmounts,
} from '../remittance-requests/remittance-bill.js';
import {
  paymentDocument,
  proofSelect,
  RemittancePaymentService,
} from './remittance-payment.service.js';
import type {
  RecordIncomingProofDto,
  RecordRefundDto,
  TransferAccountSnapshotDto,
} from './remittance-refund.dto.js';
import {
  canRefund,
  ensureRefundEnabled,
  refundDocument,
  refundProofSelect,
  refundSelect,
  refundState,
  refundSummary,
} from './remittance-refund-state.js';

function accountSnapshot(input: TransferAccountSnapshotDto) {
  const { bankName, accountNumber, accountHolderName } = input;
  return { bankName, accountNumber, accountHolderName };
}

@Injectable()
export class RemittanceRefundService {
  constructor(
    private readonly db: PrismaService,
    private readonly clock: RemittanceClock,
    private readonly payments: RemittancePaymentService,
  ) {}

  private async bill(
    db: Prisma.TransactionClient,
    id: string,
    version: number,
    requestId?: string,
  ) {
    const bill = await db.remittanceBill.findUnique({
      where: { id },
      select: {
        id: true,
        requestId: true,
        status: true,
        version: true,
        totalPayableIdr: true,
        expiresAt: true,
        topUpDueAt: true,
        request: { select: { status: true } },
      },
    });
    if (!bill) throw new NotFoundException('Bill not found');
    if (bill.version !== version || (requestId && bill.requestId !== requestId))
      throw new ConflictException('Bill version has changed');
    return bill;
  }

  private async lockedBill(
    db: Prisma.TransactionClient,
    id: string,
    version: number,
  ) {
    const location = await db.remittanceBill.findUnique({
      where: { id },
      select: { requestId: true },
    });
    if (!location) throw new NotFoundException('Bill not found');
    await lockRemittanceBill(db, location.requestId, id);
    ensureRefundEnabled();
    return this.bill(db, id, version, location.requestId);
  }

  record(
    actorId: string,
    billId: string,
    key: string,
    input: RecordRefundDto,
    files: Express.Multer.File[],
  ) {
    const snapshot = accountSnapshot(input);
    const amount = new Prisma.Decimal(input.amountIdr);
    return this.payments.uploadProofs({
      actorId,
      key,
      scope: `refund-record:${billId}`,
      resourceType: 'RemittanceRefund',
      files,
      receiptFields: [
        input.expectedVersion,
        input.amountIdr,
        input.reason,
        input.refundReference,
        ...Object.values(snapshot),
      ],
      prepare: async () => {
        ensureRefundEnabled();
        const bill = await this.bill(this.db, billId, input.expectedVersion);
        if (!canRefund(bill.request.status, bill.status))
          throw new ConflictException('Bill is not eligible for refund');
      },
      finalize: async (db, proofs) => {
        const bill = await this.lockedBill(db, billId, input.expectedVersion);
        if (!canRefund(bill.request.status, bill.status))
          throw new ConflictException('Bill is not eligible for refund');
        const where = { billId, refundReference: input.refundReference };
        if (
          await db.remittanceRefund.findUnique({
            where: { billId_refundReference: where },
            select: { id: true },
          })
        )
          throw new ConflictException(
            'Refund reference already recorded for Bill',
          );
        const funds = await db.remittancePayment.aggregate({
          where: { billId, status: 'VERIFIED' },
          _sum: { verifiedAmountIdr: true },
        });
        const prior = await db.remittanceRefund.aggregate({
          where: { billId },
          _sum: { amountIdr: true },
        });
        const zero = new Prisma.Decimal(0);
        const verified = funds._sum.verifiedAmountIdr ?? zero;
        const refunded = prior._sum.amountIdr ?? zero;
        const cancelled = bill.request.status === 'CANCELLED';
        const previous = refundSummary(
          verified,
          bill.totalPayableIdr,
          refunded,
          cancelled,
        );
        if (amount.gt(previous.remainingIdr))
          throw new ConflictException({
            code: 'REMITTANCE_REFUND_EXCEEDS_REMAINING',
            message: 'Refund exceeds remaining verified funds owed',
          });
        const now = this.clock.now();
        const row = await db.remittanceRefund.create({
          data: {
            ...where,
            amountIdr: amount,
            reason: input.reason,
            destinationAccountSnapshot: snapshot,
            processedById: actorId,
            refundedAt: now,
            createdAt: now,
            proofs: {
              create: proofs.map((proof) => ({
                ...proof,
                uploadedById: actorId,
                uploadedAt: now,
              })),
            },
          },
          select: {
            ...refundSelect,
            proofs: { select: refundProofSelect, orderBy: { id: 'asc' } },
          },
        });
        const { version } = await db.remittanceBill.update({
          where: { id: billId },
          data: { version: { increment: 1 } },
          select: { version: true },
        });
        const summary = refundSummary(
          verified,
          bill.totalPayableIdr,
          sumVerifiedAmounts([refunded, amount]),
          cancelled,
        );
        const { proofs: saved, ...refund } = row;
        return {
          requestId: bill.requestId,
          audit: {
            action: 'REFUND_RECORDED',
            createdAt: now,
            metadata: {
              billId,
              refundId: row.id,
              amountIdr: input.amountIdr,
              refundReference: input.refundReference,
              reason: input.reason,
              previousBillVersion: bill.version,
              billVersion: version,
              proofCount: saved.length,
              refundSummary: summary,
            },
          },
          response: {
            ...refundState(refund, true),
            billVersion: version,
            refundSummary: summary,
            proofs: saved.map(refundDocument),
          },
        };
      },
    });
  }

  recordIncoming(
    actorId: string,
    billId: string,
    key: string,
    input: RecordIncomingProofDto,
    files: Express.Multer.File[],
  ) {
    const accountId = input.paymentBankAccountId.toLowerCase();
    const snapshot = accountSnapshot(input);
    const now = this.clock.now();
    const eligible = (
      bill: Awaited<ReturnType<RemittanceRefundService['bill']>>,
      isActive: boolean,
    ) => {
      if (
        bill.request.status !== 'APPROVED' ||
        !['AWAITING_PAYMENT', 'PAID'].includes(bill.status) ||
        (isActive && bill.status !== 'PAID' && now < newTransferDeadline(bill))
      )
        throw new ConflictException(
          'Use this action only for actual transfers to inactive accounts, after the deadline, or after the Bill is paid',
        );
    };
    const account = async (db: Prisma.TransactionClient) => {
      const row = await db.paymentBankAccount.findUnique({
        where: { id: accountId },
        select: { isActive: true, bankName: true, accountNumber: true },
      });
      if (
        !row ||
        row.bankName !== snapshot.bankName ||
        row.accountNumber !== snapshot.accountNumber
      )
        throw fieldValidationException({
          paymentBankAccountId: ['INVALID_ACTUAL_DESTINATION'],
        });
      return row;
    };
    return this.payments.uploadProofs({
      actorId,
      key,
      scope: `payment-staff-record:${billId}`,
      files,
      receiptFields: [
        input.expectedVersion,
        accountId,
        input.reason,
        ...Object.values(snapshot),
      ],
      prepare: async () => {
        ensureRefundEnabled();
        eligible(
          await this.bill(this.db, billId, input.expectedVersion),
          (await account(this.db)).isActive,
        );
      },
      finalize: async (db, proofs) => {
        const bill = await this.lockedBill(db, billId, input.expectedVersion);
        await db.$queryRaw`SELECT id FROM "PaymentBankAccount" WHERE id = ${accountId}::uuid FOR SHARE`;
        const { isActive } = await account(db);
        eligible(bill, isActive);
        const payment = await db.remittancePayment.create({
          data: {
            billId,
            paymentBankAccountId: accountId,
            bankAccountSnapshot: snapshot,
            createdAt: now,
            proofs: {
              create: proofs.map((proof) => ({
                ...proof,
                submissionNo: 1,
                uploadedById: actorId,
                uploadedAt: now,
              })),
            },
          },
          select: {
            id: true,
            proofs: { select: proofSelect, orderBy: { id: 'asc' } },
          },
        });
        const { version } = await db.remittanceBill.update({
          where: { id: billId },
          data: { version: { increment: 1 } },
          select: { version: true },
        });
        return {
          requestId: bill.requestId,
          audit: {
            action: 'PAYMENT_PROOF_RECORDED_BY_CRM',
            createdAt: now,
            metadata: {
              billId,
              paymentId: payment.id,
              submissionNo: 1,
              paymentBankAccountId: accountId,
              accountWasActive: isActive,
              reason: input.reason,
              proofCount: proofs.length,
              billVersion: version,
            },
          },
          response: {
            id: payment.id,
            billId,
            paymentBankAccountId: accountId,
            bankAccountSnapshot: snapshot,
            status: 'PENDING_REVIEW',
            receivedAt: now.toISOString(),
            proofs: payment.proofs.map(paymentDocument),
            billVersion: version,
          },
        };
      },
    });
  }
}
