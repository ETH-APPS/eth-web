import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import type { RemittanceBillStatus } from '../generated/prisma/enums.js';
import { Prisma } from '../generated/prisma/client.js';
import { fieldValidationException } from '../http/validation-exception.js';

const Decimal = Prisma.Decimal.clone({ precision: 50 });
export const initialPaymentWindowMs = 24 * 60 * 60 * 1000;
export const billAdminFeeCny = '50.00';

@Injectable()
export class RemittanceClock {
  now() {
    return new Date();
  }
}

export const pendingPayment = { status: 'PENDING_REVIEW' } as const;
export const liveBillStatuses = ['AWAITING_PAYMENT', 'PAID'] as const;
export const maxBillVerifiedTotal = '999999999999999999999999';

export function paymentLifecycleEnabled() {
  return process.env.REMITTANCE_PAYMENT_LIFECYCLE_ENABLED === 'true';
}

export function ensurePaymentLifecycleEnabled() {
  if (!paymentLifecycleEnabled())
    throw new ServiceUnavailableException(
      'Payment lifecycle actions are disabled',
    );
}

export function newTransferDeadline(bill: {
  expiresAt: Date;
  topUpDueAt: Date | null;
}) {
  return bill.topUpDueAt && bill.topUpDueAt > bill.expiresAt
    ? bill.topUpDueAt
    : bill.expiresAt;
}

export function topUpWindow(bill: {
  topUpOpenedAt: Date | null;
  topUpDueAt: Date | null;
}) {
  return bill.topUpDueAt
    ? {
        openedAt:
          bill.topUpOpenedAt ??
          new Date(bill.topUpDueAt.getTime() - initialPaymentWindowMs),
        dueAt: bill.topUpDueAt,
      }
    : null;
}

export function replacementWindow(payment: {
  status: string;
  reviewedAt: Date | null;
  replacementOpenedAt: Date | null;
  replacementDueAt: Date | null;
}) {
  if (payment.status !== 'REJECTED' || !payment.reviewedAt) return null;
  return {
    openedAt: payment.replacementOpenedAt ?? payment.reviewedAt,
    dueAt:
      payment.replacementDueAt ??
      new Date(payment.reviewedAt.getTime() + initialPaymentWindowMs),
  };
}

type PaymentWindow = { openedAt: Date; dueAt: Date };

export function withinPaymentWindow(
  window: PaymentWindow | null,
  receipt: Date,
) {
  return (
    window !== null && receipt >= window.openedAt && receipt < window.dueAt
  );
}

export function extendPaymentWindow(previous: PaymentWindow | null, now: Date) {
  return {
    openedAt:
      previous && now >= previous.openedAt && now <= previous.dueAt
        ? previous.openedAt
        : now,
    dueAt: new Date(now.getTime() + initialPaymentWindowMs),
  };
}

export function billReadStatus(
  bill: {
    status: RemittanceBillStatus;
    expiresAt: Date;
    topUpDueAt: Date | null;
    payments: readonly unknown[];
  },
  now: Date,
) {
  if (bill.status !== 'AWAITING_PAYMENT' || bill.payments.length)
    return bill.status;
  return now >= newTransferDeadline(bill) ? 'EXPIRED' : 'AWAITING_PAYMENT';
}

export function billPaymentSummary(
  price: Prisma.Decimal,
  total: Prisma.Decimal,
) {
  const difference = new Decimal(price).minus(total);
  return {
    verifiedTotalIdr: total.toFixed(0),
    remainingIdr: difference.gt(0) ? difference.toFixed(0) : '0',
    overpaidIdr: difference.lt(0) ? difference.negated().toFixed(0) : '0',
  };
}

export function sumVerifiedAmounts(amounts: readonly Prisma.Decimal[]) {
  return amounts.reduce((total, amount) => total.plus(amount), new Decimal(0));
}

export async function lockRemittanceBill(
  db: Prisma.TransactionClient,
  requestId: string,
  billId: string,
) {
  // CRM Request review already takes this same Request lock first.
  await lockRemittanceRequest(db, requestId);
  await db.$queryRaw`SELECT id FROM "RemittanceBill" WHERE id = ${billId}::uuid FOR NO KEY UPDATE`;
}

export async function lockRemittanceRequest(
  db: Prisma.TransactionClient,
  id: string,
) {
  await db.$queryRaw`SELECT id FROM "RemittanceRequest" WHERE id = ${id}::uuid FOR NO KEY UPDATE`;
}

export async function lockRemittancePayment(
  db: Prisma.TransactionClient,
  id: string,
) {
  await db.$queryRaw`SELECT id FROM "RemittancePayment" WHERE id = ${id}::uuid FOR NO KEY UPDATE`;
}

export function billPrice(amount: Prisma.Decimal, rate: Prisma.Decimal) {
  if (
    !amount.isFinite() ||
    !amount.gt(0) ||
    amount.gte('1e18') ||
    amount.decimalPlaces() > 2
  )
    throw fieldValidationException({ receiveAmountCny: ['INVALID_AMOUNT'] });
  if (
    !rate.isFinite() ||
    !rate.gt(0) ||
    rate.gte('1e12') ||
    rate.decimalPlaces() > 2
  )
    throw fieldValidationException({ confirmedRate: ['INVALID_RATE'] });
  const total = new Decimal(amount)
    .plus(billAdminFeeCny)
    .mul(rate)
    .toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
  if (!total.gt(0) || total.gte('1e24'))
    throw fieldValidationException({ receiveAmountCny: ['AMOUNT_OVERFLOW'] });
  return total.toFixed(0);
}
