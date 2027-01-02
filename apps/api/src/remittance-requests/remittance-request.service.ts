import { createHash, randomUUID } from 'node:crypto';
import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { Prisma } from '../generated/prisma/client.js';
import { RemittanceProviderCategory } from '../generated/prisma/enums.js';
import { SpacesStorage } from '../media/spaces-storage.js';
import {
  lockProviderForSelection,
  providerResponse,
} from '../remittance-providers/remittance-provider-record.js';
import {
  mergeRecipient,
  recipientFields,
  recipientSnapshot,
  validateRecipient,
  type RecipientFields,
} from '../remittance-services/remittance-recipient.js';
import { fieldValidationException } from '../http/validation-exception.js';
import { RmbRateService } from '../rmb-rate/rmb-rate.service.js';
import {
  paymentReviewSelect,
  paymentReviewState,
} from '../remittance-payments/remittance-payment-review.service.js';
import { calculateRemittanceEstimate } from './remittance-estimate.js';
import {
  billAdminFeeCny,
  billPrice,
  billPaymentSummary,
  billReadStatus,
  initialPaymentWindowMs,
  liveBillStatuses,
  lockRemittanceBill,
  lockRemittanceRequest,
  newTransferDeadline,
  pendingPayment,
  RemittanceClock,
  replacementWindow,
  sumVerifiedAmounts,
  topUpWindow,
  withinPaymentWindow,
} from './remittance-bill.js';
import {
  remittanceMutation,
  requireRemittanceKey,
} from './remittance-mutation.js';
import {
  canRefund,
  canReviewCancelledPayment,
  refundSelect,
  refundState,
  refundSummary,
} from '../remittance-payments/remittance-refund-state.js';
import {
  payoutBlocking,
  payoutSelect,
  payoutState,
  payoutSuccess,
} from '../remittance-payments/remittance-payout-state.js';
import type {
  CancelRemittanceRequestDto,
  CreateRemittanceRequestDto,
  CrmRemittanceRequestQueryDto,
  RemittanceRequestQueryDto,
  RemittanceCustomerStatus,
  UpdateRemittanceRequestDto,
} from './remittance-request.dto.js';

const cardSelect = {
  id: true,
  reference: true,
  status: true,
  providerId: true,
  receiveAmountCny: true,
  estimatedTotalPayableIdr: true,
  createdAt: true,
} satisfies Prisma.RemittanceRequestSelect;

const detailSelect = {
  ...cardSelect,
  serviceId: true,
  recipientData: true,
  estimatedRate: true,
  estimatedRateSourceAt: true,
  estimatedRateVersion: true,
  adminFeeCny: true,
  version: true,
  updatedAt: true,
} satisfies Prisma.RemittanceRequestSelect;

const billCardSelect = {
  id: true,
  billNumber: true,
  status: true,
  issuedAt: true,
  expiresAt: true,
  totalPayableIdr: true,
  topUpDueAt: true,
  topUpOpenedAt: true,
  _count: { select: { payments: { where: pendingPayment } } },
  payments: { select: { id: true }, take: 1 },
} satisfies Prisma.RemittanceBillSelect;

const liveBill = {
  status: { in: [...liveBillStatuses] },
} satisfies Prisma.RemittanceBillWhereInput;
const billOrder = [
  { issuedAt: 'desc' },
  { id: 'desc' },
] satisfies Prisma.RemittanceBillOrderByWithRelationInput[];

const readCardSelect = {
  ...cardSelect,
  _count: {
    select: { bills: { where: { payoutAttempts: { some: payoutSuccess } } } },
  },
  bills: { where: liveBill, select: billCardSelect, take: 1 },
} satisfies Prisma.RemittanceRequestSelect;

const readDetailSelect = {
  ...detailSelect,
  service: { select: { providerId: true, ...recipientFields } },
  _count: readCardSelect._count,
  cancelledAt: true,
  cancellationReason: true,
  bills: {
    orderBy: billOrder,
    select: {
      ...billCardSelect,
      payoutAttempts: { select: payoutSelect, orderBy: { attemptNo: 'desc' } },
      refunds: {
        select: refundSelect,
        orderBy: [{ refundedAt: 'asc' }, { id: 'asc' }],
      },
      payments: {
        select: paymentReviewSelect,
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      },
      recipientSnapshot: true,
      receiveAmountCny: true,
      confirmedRate: true,
      adminFeeCny: true,
      resubmissionDueAt: true,
      version: true,
    },
  },
} satisfies Prisma.RemittanceRequestSelect;

const crmDetailSelect = {
  ...readDetailSelect,
  customerId: true,
  confirmedRate: true,
  cancelledById: true,
  activities: {
    select: {
      id: true,
      actorId: true,
      action: true,
      metadata: true,
      createdAt: true,
    },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  },
} satisfies Prisma.RemittanceRequestSelect;

type Card = Prisma.RemittanceRequestGetPayload<{ select: typeof cardSelect }>;
type Detail = Prisma.RemittanceRequestGetPayload<{
  select: typeof detailSelect;
}>;
type ReadCard = Prisma.RemittanceRequestGetPayload<{
  select: typeof readCardSelect;
}>;
type ReadDetail = Prisma.RemittanceRequestGetPayload<{
  select: typeof readDetailSelect;
}>;
type CrmDetail = Prisma.RemittanceRequestGetPayload<{
  select: typeof crmDetailSelect;
}>;
type RecipientSnapshot = Partial<RecipientFields> & {
  schemaVersion?: 2;
  provider: {
    id: string;
    code: string;
    name: string;
    category: RemittanceProviderCategory;
  };
};

function jsonRecord(value: Prisma.JsonValue | undefined) {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value
    : undefined;
}

function snapshotProvider(snapshot: Prisma.JsonValue | undefined) {
  const provider = jsonRecord(jsonRecord(snapshot)?.provider);
  if (!provider) return null;
  const { id, code, name, category } = provider;
  if (
    typeof id !== 'string' ||
    typeof code !== 'string' ||
    typeof name !== 'string' ||
    (category !== RemittanceProviderCategory.BANK &&
      category !== RemittanceProviderCategory.E_WALLET &&
      category !== RemittanceProviderCategory.PLATFORM)
  )
    return null;
  return { id, code, name, category };
}

function recreateServiceId(row: ReadDetail, snapshot: RecipientSnapshot) {
  if (snapshot?.schemaVersion !== 2) return row.serviceId;
  if (!row.service || row.service.providerId !== snapshot.provider?.id)
    return null;
  return Object.keys(recipientFields).every((field) => {
    const key = field as keyof RecipientFields;
    return row.service?.[key] === (snapshot[key] ?? null);
  })
    ? row.serviceId
    : null;
}

function toCard(row: Card) {
  return {
    id: row.id,
    reference: row.reference,
    status: row.status,
    providerId: row.providerId,
    receiveAmountCny: row.receiveAmountCny.toFixed(2),
    estimatedTotalPayableIdr: row.estimatedTotalPayableIdr.toFixed(0),
    createdAt: row.createdAt.toISOString(),
  };
}

function toBillCard(row: ReadCard['bills'][number], now: Date) {
  return {
    id: row.id,
    billNumber: row.billNumber,
    status: billReadStatus(row, now),
    issuedAt: row.issuedAt.toISOString(),
    expiresAt: row.expiresAt.toISOString(),
    totalPayableIdr: row.totalPayableIdr.toFixed(0),
  };
}

function customerStatus(row: ReadCard, now: Date): RemittanceCustomerStatus {
  if (row.status !== 'APPROVED') return row.status;
  if (row._count.bills) return 'SUCCESS';
  const bill = row.bills.find(
    (item) => item.status === 'AWAITING_PAYMENT' || item.status === 'PAID',
  );
  if (!bill) throw new Error('Approved remittance has no live Bill');
  if (bill.status === 'PAID') return 'PROCESSING';
  if (bill._count.payments) return 'WAITING_PAYMENT_REVIEW';
  if (bill.payments.length) return 'NEEDS_ACTION';
  return billReadStatus(bill, now) === 'EXPIRED'
    ? 'EXPIRED'
    : 'WAITING_PAYMENT';
}

function toReadCard(row: ReadCard, now: Date) {
  return {
    ...toCard(row),
    customerStatus: customerStatus(row, now),
    bill: row.bills[0] ? toBillCard(row.bills[0], now) : null,
  };
}

function toReadDetail(row: ReadDetail, now: Date, crm = false) {
  const bill =
    row.bills.find(
      (item) => item.status === 'AWAITING_PAYMENT' || item.status === 'PAID',
    ) ??
    (row.status === 'CANCELLED'
      ? row.bills.find(
          (item) => item.status === 'CANCELLED' && item.payments.length > 0,
        )
      : undefined);
  const approved =
    row.status === 'APPROVED' && bill?.status === 'AWAITING_PAYMENT';
  const empty = approved && !bill.payments.length;
  const hasVerified = bill?.payments.some(
    (payment) => payment.status === 'VERIFIED',
  );
  const availableActions: string[] = [];
  const status = customerStatus(row, now);
  const verifiedTotal = (bill: ReadDetail['bills'][number]) =>
    sumVerifiedAmounts(
      bill.payments.flatMap((payment) =>
        payment.status === 'VERIFIED' && payment.verifiedAmountIdr
          ? [payment.verifiedAmountIdr]
          : [],
      ),
    );
  const payoutLocked = row.bills.some((item) =>
    item.payoutAttempts.some(({ status }) => status !== 'FAILED'),
  );
  if (
    crm &&
    !payoutLocked &&
    (row.status === 'PENDING_REVIEW' || (row.status === 'APPROVED' && bill))
  )
    availableActions.push('CANCEL_REQUEST');
  if (crm && row.status === 'APPROVED' && bill)
    availableActions.push('RECORD_ACTUAL_PAYMENT');
  const billRefundSummary = (item: ReadDetail['bills'][number]) =>
    refundSummary(
      verifiedTotal(item),
      item.totalPayableIdr,
      sumVerifiedAmounts(item.refunds.map(({ amountIdr }) => amountIdr)),
      row.status === 'CANCELLED',
    );
  if (
    crm &&
    bill &&
    canRefund(row.status, bill.status) &&
    billRefundSummary(bill).remainingIdr !== '0'
  )
    availableActions.push('RECORD_REFUND');
  if (
    crm &&
    row.status === 'APPROVED' &&
    bill?.status === 'PAID' &&
    !payoutLocked &&
    verifiedTotal(bill).gte(bill.totalPayableIdr)
  )
    availableActions.push('START_PAYOUT');
  const recreateRemit =
    bill &&
    !crm &&
    (status === 'WAITING_PAYMENT_REVIEW' ||
      status === 'PROCESSING' ||
      status === 'SUCCESS')
      ? {
          serviceId: recreateServiceId(
            row,
            bill.recipientSnapshot as RecipientSnapshot,
          ),
          recipientSnapshot: bill.recipientSnapshot,
          inputCurrency: 'CNY' as const,
          inputAmount: bill.receiveAmountCny.toFixed(2),
        }
      : null;
  if (recreateRemit) availableActions.push('RECREATE_REMIT');
  if (!payoutLocked && !crm && (row.status === 'PENDING_REVIEW' || empty))
    availableActions.push('CANCEL');
  if (
    !payoutLocked &&
    empty &&
    (crm || billReadStatus(bill, now) === 'EXPIRED')
  )
    availableActions.push('REOPEN_REVIEW');
  if (approved && crm && hasVerified) availableActions.push('REOPEN_TOP_UP');
  if (
    approved &&
    crm &&
    bill.payments.some((payment) => payment.status === 'REJECTED')
  )
    availableActions.push('REOPEN_REPLACEMENT');
  if (
    approved &&
    !crm &&
    (now < bill.expiresAt || withinPaymentWindow(topUpWindow(bill), now))
  )
    availableActions.push('SUBMIT_PAYMENT');
  const mapBill = (bill: ReadDetail['bills'][number]) => ({
    ...toBillCard(bill, now),
    refunds: bill.refunds.map((refund) => refundState(refund, crm)),
    refundSummary: billRefundSummary(bill),
    payoutAttempts: bill.payoutAttempts.map((attempt) =>
      payoutState(
        attempt,
        crm,
        row.status === 'APPROVED' && bill.status === 'PAID',
      ),
    ),
    recipientSnapshot: bill.recipientSnapshot,
    receiveAmountCny: bill.receiveAmountCny.toFixed(2),
    confirmedRate: bill.confirmedRate.toFixed(2),
    adminFeeCny: bill.adminFeeCny.toFixed(2),
    ratesRecordAt: bill.issuedAt.toISOString(),
    resubmissionDueAt: bill.resubmissionDueAt?.toISOString() ?? null,
    topUpDueAt: bill.topUpDueAt?.toISOString() ?? null,
    paymentDueAt:
      billReadStatus(bill, now) !== 'AWAITING_PAYMENT'
        ? null
        : newTransferDeadline(bill).toISOString(),
    paymentSummary: billPaymentSummary(
      bill.totalPayableIdr,
      verifiedTotal(bill),
    ),
    payments: bill.payments.map((payment) => {
      const window = replacementWindow(payment);
      const actions: string[] = [];
      if (approved && payment.status === 'REJECTED') {
        if (crm) actions.push('REOPEN_REPLACEMENT');
        else if (withinPaymentWindow(window, now))
          actions.push('RESUBMIT_PROOF');
      }
      if (
        crm &&
        ((row.status === 'APPROVED' &&
          (bill.status === 'AWAITING_PAYMENT' || bill.status === 'PAID')) ||
          canReviewCancelledPayment(row.status, bill.status)) &&
        payment.status === 'PENDING_REVIEW'
      )
        actions.push('VERIFY_PAYMENT', 'REJECT_PAYMENT');
      if (
        actions.includes('RESUBMIT_PROOF') &&
        !availableActions.includes('RESUBMIT_PROOF')
      )
        availableActions.push('RESUBMIT_PROOF');
      return {
        ...paymentReviewState(payment),
        replacementDueAt:
          bill.status === 'AWAITING_PAYMENT'
            ? (window?.dueAt.toISOString() ?? null)
            : null,
        availableActions: actions,
      };
    }),
    version: bill.version,
  });
  const current = bill ? mapBill(bill) : null;
  return {
    ...toDetail(row),
    customerStatus: status,
    recreateRemit,
    cancellationReason: row.cancellationReason,
    cancelledAt: row.cancelledAt?.toISOString() ?? null,
    serverTime: now.toISOString(),
    availableActions,
    bill: current,
    historicalBills: row.bills
      .filter((item) => item.id !== bill?.id)
      .map(mapBill),
  };
}

function toCrmDetail(row: CrmDetail, now: Date) {
  return {
    ...toReadDetail(row, now, true),
    customerId: row.customerId,
    cancelledById: row.cancelledById,
    confirmedRate: row.confirmedRate?.toFixed(2) ?? null,
    previewTotalPayableIdr: row.confirmedRate
      ? billPrice(row.receiveAmountCny, row.confirmedRate)
      : null,
    activities: row.activities.map((activity) => ({
      ...activity,
      createdAt: activity.createdAt.toISOString(),
    })),
  };
}

function customerStatusFilter(
  status: RemittanceCustomerStatus,
  now: Date,
): Prisma.RemittanceRequestWhereInput {
  if (status === 'PENDING_REVIEW' || status === 'CANCELLED') return { status };
  const successful = { payoutAttempts: { some: payoutSuccess } };
  if (status === 'SUCCESS')
    return { status: 'APPROVED', bills: { some: successful } };
  let bill: Prisma.RemittanceBillWhereInput = { status: 'AWAITING_PAYMENT' };
  switch (status) {
    case 'PROCESSING':
      bill = { status: 'PAID' };
      break;
    case 'WAITING_PAYMENT_REVIEW':
      bill.payments = { some: pendingPayment };
      break;
    case 'NEEDS_ACTION':
      bill.payments = { some: {}, none: pendingPayment };
      break;
    case 'EXPIRED':
      bill.payments = { none: {} };
      bill.expiresAt = { lte: now };
      bill.OR = [{ topUpDueAt: null }, { topUpDueAt: { lte: now } }];
      break;
    case 'WAITING_PAYMENT':
      bill.payments = { none: {} };
      bill.OR = [{ expiresAt: { gt: now } }, { topUpDueAt: { gt: now } }];
      break;
  }
  return {
    status: 'APPROVED',
    bills: { some: bill, none: successful },
  };
}

function toDetail(row: Detail) {
  return {
    ...toCard(row),
    serviceId: row.serviceId,
    recipientData: row.recipientData,
    estimatedRate: row.estimatedRate.toFixed(2),
    estimatedRateSourceAt: row.estimatedRateSourceAt.toISOString(),
    estimatedRateVersion: row.estimatedRateVersion,
    adminFeeCny: row.adminFeeCny.toFixed(2),
    version: row.version,
    updatedAt: row.updatedAt.toISOString(),
  };
}

const submitScope = 'request:create';

@Injectable()
export class RemittanceRequestService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly rates: RmbRateService,
    private readonly clock: RemittanceClock,
    private readonly storage: SpacesStorage,
  ) {}

  create(customerId: string, key: string, input: CreateRemittanceRequestDto) {
    const requestFingerprint = createHash('sha256')
      .update(
        JSON.stringify([
          input.serviceId.toLowerCase(),
          input.inputCurrency,
          input.inputAmount,
          input.snapshotVersion,
        ]),
      )
      .digest('hex');
    const scopeKey = { actorId: customerId, scope: submitScope, key };
    return this.prisma.$transaction(
      async (db) => {
        // All instances serialize the same scope/key; the unique constraint backs the durable record.
        await db.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended(${JSON.stringify([customerId, submitScope, key])}, 0))`;
        const existing = await db.remittanceIdempotency.findUnique({
          where: { actorId_scope_key: scopeKey },
        });
        if (existing) {
          if (existing.requestFingerprint !== requestFingerprint)
            throw new ConflictException({
              code: 'REMITTANCE_IDEMPOTENCY_CONFLICT',
              message:
                'Idempotency-Key is already used with a different payload',
            });
          return existing.response;
        }

        const [saved] = await db.$queryRaw<
          ({
            id: string;
            providerId: string;
          } & RecipientFields)[]
        >`
        SELECT id, "providerId", "accountIdentifier", "fullName", phone, "recipientMethod", "bankName", "accountNumber", "qrAssetId" FROM "RemittanceService"
        WHERE id = ${input.serviceId}::uuid AND "customerId" = ${customerId}::uuid FOR SHARE`;
        if (!saved)
          throw fieldValidationException({ serviceId: ['INVALID_REFERENCE'] });

        // Match Phase 2's lock order (service then provider); snapshot both while writes are blocked.
        const provider = await lockProviderForSelection(db, saved.providerId);
        if (!provider?.isActive)
          throw fieldValidationException({ serviceId: ['PROVIDER_INACTIVE'] });
        if (!saved.recipientMethod && provider.supportedRecipientMethods.length)
          throw new ConflictException({
            code: 'REMITTANCE_RECIPIENT_UPDATE_REQUIRED',
            message:
              'Update the saved recipient before submitting a new request',
          });
        await validateRecipient(db, customerId, saved, {
          supportedMethods: provider.supportedRecipientMethods,
        });

        const quote = await this.rates.getPublic(db);
        if (quote.snapshotVersion !== input.snapshotVersion)
          throw new ConflictException({
            code: 'REMITTANCE_ESTIMATE_CHANGED',
            message:
              'Remittance estimate has changed; reload the rate and confirm the estimate',
          });

        const estimate = calculateRemittanceEstimate(
          input.inputCurrency,
          input.inputAmount,
          quote,
        );
        const recipientData = recipientSnapshot(
          {
            id: provider.id,
            code: provider.code,
            name: provider.name,
            category: provider.category,
          },
          saved,
        );
        const row = await db.remittanceRequest.create({
          data: {
            reference: `RMT-${randomUUID().replaceAll('-', '').toUpperCase()}`,
            customerId,
            serviceId: saved.id,
            providerId: provider.id,
            recipientData,
            ...estimate,
            estimatedRateVersion: quote.snapshotVersion,
            estimatedRateSourceAt: new Date(quote.sourceFetchedAt),
          },
          select: detailSelect,
        });
        const response = {
          ...toDetail(row),
          customerStatus: 'PENDING_REVIEW',
        } as const;

        await db.remittanceActivityLog.create({
          data: {
            requestId: row.id,
            actorId: customerId,
            action: 'REQUEST_CREATED',
            metadata: {
              input: {
                serviceId: input.serviceId,
                inputCurrency: input.inputCurrency,
                inputAmount: input.inputAmount,
                snapshotVersion: input.snapshotVersion,
              },
              recipientData,
              estimate: { ...estimate, ...quote },
            },
          },
        });
        // Keep the original submit representation even if later phases change the Request.
        await db.remittanceIdempotency.create({
          data: {
            ...scopeKey,
            requestFingerprint,
            resourceType: 'RemittanceRequest',
            resourceId: row.id,
            response,
          },
        });
        return response;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
    );
  }

  listCustomer(customerId: string, query: RemittanceRequestQueryDto) {
    return this.list(query, { customerId }, readCardSelect, toReadCard);
  }

  listCrm(query: CrmRemittanceRequestQueryDto) {
    return this.list(
      query,
      { customerId: query.customerId, providerId: query.providerId },
      { ...readCardSelect, customerId: true },
      (row, now) => ({ ...toReadCard(row, now), customerId: row.customerId }),
    );
  }

  private async list<S extends Prisma.RemittanceRequestSelect, T>(
    query: RemittanceRequestQueryDto,
    scope: Prisma.RemittanceRequestWhereInput,
    select: S,
    map: (
      row: Prisma.RemittanceRequestGetPayload<{ select: S }>,
      now: Date,
    ) => T,
  ) {
    const {
      page,
      limit,
      status,
      customerStatus,
      reference,
      createdFrom,
      createdBefore,
    } = query;
    const gte = createdFrom ? new Date(createdFrom) : undefined;
    const lt = createdBefore ? new Date(createdBefore) : undefined;
    if (gte && lt && gte >= lt)
      throw fieldValidationException({ createdBefore: ['INVALID_RANGE'] });
    const now = this.clock.now();
    const where: Prisma.RemittanceRequestWhereInput = {
      ...scope,
      status,
      reference,
      AND: customerStatus
        ? [customerStatusFilter(customerStatus, now)]
        : undefined,
      createdAt: gte || lt ? { gte, lt } : undefined,
    };
    const [rows, total] = await this.prisma.$transaction(
      [
        this.prisma.remittanceRequest.findMany({
          where,
          select,
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          skip: (page - 1) * limit,
          take: limit,
        }),
        this.prisma.remittanceRequest.count({ where }),
      ],
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
    return {
      items: rows.map((row) => map(row, now)),
      serverTime: now.toISOString(),
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  async detailCustomer(customerId: string, id: string) {
    const [row] = await this.prisma.$transaction(
      [
        this.prisma.remittanceRequest.findUnique({
          where: { id, customerId },
          select: readDetailSelect,
        }),
      ],
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
    if (!row) throw new NotFoundException('Remittance request not found');
    return this.withProviderLogo(toReadDetail(row, this.clock.now()));
  }

  async detailCrm(id: string) {
    const [row] = await this.prisma.$transaction(
      [
        this.prisma.remittanceRequest.findUnique({
          where: { id },
          select: crmDetailSelect,
        }),
      ],
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
    if (!row) throw new NotFoundException('Remittance request not found');
    return this.withProviderLogo(toCrmDetail(row, this.clock.now()));
  }

  private async withProviderLogo<
    T extends Pick<
      ReturnType<typeof toReadDetail>,
      'recipientData' | 'providerId' | 'bill'
    >,
  >(detail: T) {
    const recipient = jsonRecord(detail.recipientData);
    const identity =
      snapshotProvider(detail.recipientData) ??
      snapshotProvider(detail.bill?.recipientSnapshot);
    // Use an optional lookup, not the required relation: an orphaned Request
    // can still show its snapshot. Never look up by mutable code or active state.
    const master =
      identity?.id === detail.providerId
        ? await this.prisma.remittanceProvider.findUnique({
            where: { id: detail.providerId },
            select: { logoStorageKey: true },
          })
        : null;
    return {
      ...detail,
      recipientData: {
        fullName: null,
        phone: null,
        ...recipient,
        provider: identity
          ? providerResponse(this.storage, {
              ...identity,
              logoStorageKey: master?.logoStorageKey ?? null,
            })
          : null,
      },
    };
  }

  update(actorId: string, id: string, input: UpdateRemittanceRequestDto) {
    return this.review(actorId, id, input.expectedVersion, async (db, row) => {
      const previous = row.recipientData as RecipientSnapshot;
      const providerId = input.providerId?.toLowerCase() ?? row.providerId;
      const destinationEdited = [
        input.providerId,
        input.accountIdentifier,
        input.phone,
        input.fullName,
        input.recipientMethod,
        input.bankName,
        input.accountNumber,
        input.qrAssetId,
      ].some((value) => value !== undefined);
      const recipient = mergeRecipient(
        input,
        previous,
        providerId !== row.providerId,
      );
      let origin: ({ providerId: string } & RecipientFields) | undefined;
      let provider = previous.provider;
      let canUpdateOrigin = true;
      if (destinationEdited) {
        if (row.serviceId) {
          [origin] = await db.$queryRaw<
            ({ providerId: string } & RecipientFields)[]
          >`
            SELECT "providerId", "accountIdentifier", "fullName", phone, "recipientMethod", "bankName", "accountNumber", "qrAssetId"
            FROM "RemittanceService" WHERE id = ${row.serviceId}::uuid AND "customerId" = ${row.customerId}::uuid FOR UPDATE`;
        }
        const current = await lockProviderForSelection(db, providerId);
        if (!current)
          throw fieldValidationException({ providerId: ['INVALID_REFERENCE'] });
        const { isActive, supportedRecipientMethods, ...identity } = current;
        const providerChanged = providerId !== row.providerId;
        if (providerChanged) provider = identity;
        const newSelection =
          providerChanged ||
          recipient.recipientMethod !== (previous.recipientMethod ?? null);
        if (newSelection && !isActive)
          throw fieldValidationException({ providerId: ['PROVIDER_INACTIVE'] });
        await validateRecipient(db, row.customerId, recipient, {
          supportedMethods: newSelection
            ? supportedRecipientMethods
            : undefined,
          requireMethod: Boolean(previous.recipientMethod) || providerChanged,
        });
        // A historical correction may use a removed method, but must not write it back into a saved recipient.
        canUpdateOrigin =
          !recipient.recipientMethod ||
          supportedRecipientMethods.includes(recipient.recipientMethod);
      }
      const recipientData = destinationEdited
        ? recipientSnapshot(provider, recipient)
        : (row.recipientData as RecipientSnapshot);
      const receiveAmountCny =
        input.receiveAmountCny === undefined
          ? row.receiveAmountCny
          : new Prisma.Decimal(input.receiveAmountCny);
      const confirmedRate =
        input.confirmedRate === undefined
          ? row.confirmedRate
          : new Prisma.Decimal(input.confirmedRate);
      if (!receiveAmountCny.gt(0))
        throw fieldValidationException({
          receiveAmountCny: ['INVALID_AMOUNT'],
        });
      if (confirmedRate) billPrice(receiveAmountCny, confirmedRate);

      const data = {
        providerId,
        recipientData,
        receiveAmountCny,
        confirmedRate,
      };
      let originUpdated = false;
      if (row.serviceId && canUpdateOrigin && destinationEdited) {
        // Swap the entire destination when methods/providers differ. Otherwise preserve
        // unrelated edits on the saved service, as for legacy corrections.
        const typed = Boolean(
          recipient.recipientMethod || previous.recipientMethod,
        );
        const changedDestination =
          typed &&
          origin &&
          (origin.providerId !== providerId ||
            origin.recipientMethod !== recipient.recipientMethod);
        const originRecipient =
          typed && origin
            ? changedDestination
              ? recipient
              : mergeRecipient(input, origin, false)
            : null;
        if (originRecipient)
          await validateRecipient(db, row.customerId, originRecipient);
        // A legacy correction can still finish its Request after the origin has
        // been upgraded; it must not downgrade or mix fields into the typed service.
        const result =
          origin &&
          (!origin.recipientMethod || typed) &&
          (await db.remittanceService.updateMany({
            where: { id: row.serviceId, customerId: row.customerId },
            data: originRecipient
              ? { providerId, ...originRecipient }
              : {
                  providerId:
                    input.providerId === undefined ? undefined : providerId,
                  accountIdentifier: input.accountIdentifier,
                  fullName: input.fullName,
                  phone: input.phone,
                },
          }));
        originUpdated = !!result && result.count === 1;
      }
      const working = (value: typeof data | typeof row) => ({
        providerId: value.providerId,
        recipientData: value.recipientData,
        receiveAmountCny: value.receiveAmountCny.toFixed(2),
        confirmedRate: value.confirmedRate?.toFixed(2) ?? null,
      });
      return {
        action: 'REQUEST_UPDATED',
        data,
        metadata: { before: working(row), after: working(data), originUpdated },
      };
    });
  }

  approve(actorId: string, id: string, expectedVersion: number) {
    return this.review(actorId, id, expectedVersion, async (db, row, now) => {
      const recipient = row.recipientData as RecipientSnapshot;
      const fields: Record<string, string[]> = {};
      if (recipient.recipientMethod) {
        await validateRecipient(
          db,
          row.customerId,
          mergeRecipient({}, recipient, false),
          { approve: true },
        );
      } else {
        if (!recipient.fullName?.trim()) fields.fullName = ['REQUIRED'];
        if (!recipient.accountIdentifier?.trim())
          fields.accountIdentifier = ['REQUIRED'];
        if (!recipient.phone?.trim()) fields.phone = ['REQUIRED'];
      }
      if (recipient.provider?.id !== row.providerId)
        fields.providerId = ['INVALID_REFERENCE'];
      if (Object.keys(fields).length) throw fieldValidationException(fields);
      const confirmedRate = row.confirmedRate ?? row.estimatedRate;
      const totalPayableIdr = billPrice(row.receiveAmountCny, confirmedRate);
      const bill = await db.remittanceBill.create({
        data: {
          requestId: id,
          billNumber: `BIL-${randomUUID().replaceAll('-', '').toUpperCase()}`,
          recipientSnapshot: recipient,
          receiveAmountCny: row.receiveAmountCny,
          confirmedRate,
          adminFeeCny: billAdminFeeCny,
          totalPayableIdr,
          issuedById: actorId,
          issuedAt: now,
          expiresAt: new Date(now.getTime() + initialPaymentWindowMs),
        },
      });
      return {
        action: 'REQUEST_APPROVED',
        data: { status: 'APPROVED', confirmedRate },
        metadata: {
          billId: bill.id,
          billNumber: bill.billNumber,
          confirmedRate: confirmedRate.toFixed(2),
          rateSource:
            row.confirmedRate === null ? 'estimatedRate' : 'confirmedRate',
          totalPayableIdr,
          issuedAt: bill.issuedAt.toISOString(),
          expiresAt: bill.expiresAt.toISOString(),
        },
      };
    });
  }

  cancel(
    actorId: string,
    id: string,
    input: CancelRemittanceRequestDto,
    key: unknown,
  ) {
    if (key !== undefined) {
      return remittanceMutation(
        this.prisma,
        {
          actorId,
          scope: `request-crm-cancel:${id}`,
          key: requireRemittanceKey(key),
        },
        { resourceType: 'RemittanceRequest', resourceId: id },
        [input.expectedVersion, input.reason],
        async (db) => {
          await lockRemittanceRequest(db, id);
          const row = await db.remittanceRequest.findUnique({
            where: { id },
            include: {
              bills: { where: liveBill, select: { id: true, status: true } },
            },
          });
          if (!row) throw new NotFoundException('Remittance request not found');
          if (
            row.version !== input.expectedVersion ||
            row.status === 'CANCELLED'
          )
            throw new ConflictException('Request state or version has changed');
          const bill = row.bills[0];
          if (bill) await lockRemittanceBill(db, id, bill.id);
          if (row.status === 'APPROVED' && !bill)
            throw new ConflictException('Approved Request has no live Bill');
          if (
            await db.remittancePayoutAttempt.findFirst({
              where: { requestId: id, ...payoutBlocking },
              select: { id: true },
            })
          )
            throw new ConflictException(
              'Reconcile open or unknown payouts before cancellation; successful payouts cannot be cancelled',
            );
          const now = this.clock.now();
          const billStatus = bill?.status === 'PAID' ? 'PAID' : 'CANCELLED';
          if (bill)
            await db.remittanceBill.update({
              where: { id: bill.id },
              data: {
                status: billStatus,
                topUpDueAt: null,
                topUpOpenedAt: null,
                resubmissionDueAt: null,
                version: { increment: 1 },
              },
            });
          await db.remittanceRequest.update({
            where: { id },
            data: {
              status: 'CANCELLED',
              cancelledAt: now,
              cancelledById: actorId,
              cancellationReason: input.reason,
              version: { increment: 1 },
            },
          });
          await db.remittanceActivityLog.create({
            data: {
              requestId: id,
              actorId,
              action: 'REQUEST_CANCELLED',
              createdAt: now,
              metadata: {
                reason: input.reason,
                cancelledAt: now.toISOString(),
                previousVersion: row.version,
                billId: bill?.id ?? null,
                previousBillStatus: bill?.status ?? null,
                billStatus: bill ? billStatus : null,
              },
            },
          });
          return toCrmDetail(
            await db.remittanceRequest.findUniqueOrThrow({
              where: { id },
              select: crmDetailSelect,
            }),
            now,
          );
        },
      );
    }
    // The legacy unkeyed path retains the pending-only review guards.
    return this.review(
      actorId,
      id,
      input.expectedVersion,
      (_db, _row, now) => ({
        action: 'REQUEST_CANCELLED',
        data: {
          status: 'CANCELLED',
          cancelledById: actorId,
          cancelledAt: now,
          cancellationReason: input.reason,
        },
        metadata: { reason: input.reason, cancelledAt: now.toISOString() },
      }),
    );
  }

  changeBeforePayment(
    actorId: string,
    id: string,
    key: string,
    expectedVersion: number,
    mode: 'cancel' | 'expired' | 'correction',
    reason?: string,
  ) {
    return remittanceMutation(
      this.prisma,
      { actorId, scope: `request-${mode}:${id}`, key },
      { resourceType: 'RemittanceRequest', resourceId: id },
      [expectedVersion, reason ?? null],
      async (db) => {
        await lockRemittanceRequest(db, id);
        const row = await db.remittanceRequest.findFirst({
          where: {
            id,
            ...(mode !== 'correction' ? { customerId: actorId } : {}),
          },
          include: { bills: { where: liveBill, select: { id: true } } },
        });
        if (!row) throw new NotFoundException('Remittance request not found');
        if (row.version !== expectedVersion)
          throw new ConflictException('Request version has changed');
        if (
          await db.remittancePayoutAttempt.findFirst({
            where: { requestId: id, ...payoutBlocking },
            select: { id: true },
          })
        )
          throw new ConflictException(
            'Request has an open, unknown or successful payout',
          );
        const live = row.bills[0];
        if (
          row.status !== 'APPROVED' &&
          !(mode === 'cancel' && row.status === 'PENDING_REVIEW')
        )
          throw new ConflictException(
            'Request is not eligible for this action',
          );
        const now = this.clock.now();
        const billStatus = mode === 'expired' ? 'EXPIRED' : 'CANCELLED';
        if (row.status === 'APPROVED') {
          if (!live) throw new ConflictException('Request has no live Bill');
          await lockRemittanceBill(db, id, live.id);
          const bill = await db.remittanceBill.findUniqueOrThrow({
            where: { id: live.id },
            select: billCardSelect,
          });
          if (bill.status !== 'AWAITING_PAYMENT' || bill.payments.length)
            throw new ConflictException('Payment already recorded; contact CS');
          if (mode === 'expired' && billReadStatus(bill, now) !== 'EXPIRED')
            throw new ConflictException('Bill has not expired');
          await db.remittanceBill.update({
            where: { id: live.id },
            data: { status: billStatus, version: { increment: 1 } },
          });
        }
        await db.remittanceRequest.update({
          where: { id },
          data: {
            version: { increment: 1 },
            ...(mode === 'cancel'
              ? {
                  status: 'CANCELLED',
                  cancelledAt: now,
                  cancelledById: actorId,
                  cancellationReason:
                    'Customer confirmed no transfer and cancelled the Request',
                }
              : { status: 'PENDING_REVIEW', confirmedRate: null }),
          },
        });
        await db.remittanceActivityLog.create({
          data: {
            requestId: id,
            actorId,
            createdAt: now,
            action:
              mode === 'cancel'
                ? 'REQUEST_CANCELLED'
                : 'REQUEST_REOPENED_FOR_REVIEW',
            metadata: {
              mode,
              billId: live?.id ?? null,
              billStatus: live ? billStatus : null,
              reason: reason ?? null,
              confirmedNoTransfer: mode !== 'expired',
              previousVersion: expectedVersion,
              version: expectedVersion + 1,
            },
          },
        });
        if (mode === 'correction')
          return toCrmDetail(
            await db.remittanceRequest.findUniqueOrThrow({
              where: { id },
              select: crmDetailSelect,
            }),
            now,
          );
        return toReadDetail(
          await db.remittanceRequest.findUniqueOrThrow({
            where: { id },
            select: readDetailSelect,
          }),
          now,
        );
      },
    );
  }

  private review(
    actorId: string,
    id: string,
    expectedVersion: number,
    apply: (
      db: Prisma.TransactionClient,
      row: Prisma.RemittanceRequestGetPayload<object>,
      now: Date,
    ) =>
      | {
          action: string;
          data: Prisma.RemittanceRequestUncheckedUpdateInput;
          metadata: Prisma.InputJsonObject;
        }
      | Promise<{
          action: string;
          data: Prisma.RemittanceRequestUncheckedUpdateInput;
          metadata: Prisma.InputJsonObject;
        }>,
  ) {
    return this.prisma.$transaction(
      async (db) => {
        // All actions lock the same Request before reading state or writing any side effects.
        await lockRemittanceRequest(db, id);
        const row = await db.remittanceRequest.findUnique({ where: { id } });
        if (!row) throw new NotFoundException('Remittance request not found');
        if (row.version !== expectedVersion)
          throw new ConflictException({
            code: 'REMITTANCE_REQUEST_VERSION_CONFLICT',
            message: 'Request version has changed; reload before reviewing',
          });
        if (row.status !== 'PENDING_REVIEW')
          throw new ConflictException({
            code: 'REMITTANCE_REQUEST_NOT_PENDING',
            message: 'Only pending Requests can be reviewed',
          });
        if (
          await db.remittancePayoutAttempt.findFirst({
            where: { requestId: id, ...payoutBlocking },
            select: { id: true },
          })
        )
          throw new ConflictException(
            'Request has an open, unknown or successful payout',
          );
        const now = this.clock.now();
        const change = await apply(db, row, now);
        await db.remittanceRequest.update({
          where: { id },
          data: { ...change.data, version: { increment: 1 } },
        });
        await db.remittanceActivityLog.create({
          data: {
            requestId: id,
            actorId,
            action: change.action,
            metadata: {
              ...change.metadata,
              previousVersion: row.version,
              version: row.version + 1,
            },
          },
        });
        return toCrmDetail(
          await db.remittanceRequest.findUniqueOrThrow({
            where: { id },
            select: crmDetailSelect,
          }),
          this.clock.now(),
        );
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
    );
  }
}
