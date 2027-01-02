import type { Prisma } from '../generated/prisma/client.js';
import { sumVerifiedAmounts } from '../remittance-requests/remittance-bill.js';

export function canRefund(requestStatus: string, billStatus: string) {
  return (
    (requestStatus === 'APPROVED' && billStatus === 'PAID') ||
    canReviewCancelledPayment(requestStatus, billStatus)
  );
}

// Pending evidence can still be reviewed after cancellation to reconcile funds.
export function canReviewCancelledPayment(
  requestStatus: string,
  billStatus: string,
) {
  return (
    requestStatus === 'CANCELLED' &&
    (billStatus === 'PAID' || billStatus === 'CANCELLED')
  );
}

export function refundSummary(
  verified: Prisma.Decimal,
  price: Prisma.Decimal,
  refunded: Prisma.Decimal,
  cancelled: boolean,
) {
  const total = sumVerifiedAmounts([verified]);
  const due = cancelled ? total : total.minus(total.gte(price) ? price : total);
  return {
    dueIdr: due.toFixed(0),
    refundedIdr: refunded.toFixed(0),
    remainingIdr: due.minus(refunded).toFixed(0),
  };
}

export const refundSelect = {
  id: true,
  billId: true,
  amountIdr: true,
  reason: true,
  destinationAccountSnapshot: true,
  refundReference: true,
  refundedAt: true,
  createdAt: true,
  processedById: true,
} satisfies Prisma.RemittanceRefundSelect;

export function refundState(
  row: Prisma.RemittanceRefundGetPayload<{ select: typeof refundSelect }>,
  crm: boolean,
) {
  return {
    ...row,
    processedById: crm ? row.processedById : null,
    amountIdr: row.amountIdr.toFixed(0),
    refundedAt: row.refundedAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
  };
}

export const refundProofSelect = {
  id: true,
  refundId: true,
  mimeType: true,
  sizeBytes: true,
  uploadedAt: true,
} satisfies Prisma.RemittanceRefundProofSelect;

export function refundDocument(
  row: Prisma.RemittanceRefundProofGetPayload<{
    select: typeof refundProofSelect;
  }>,
) {
  return {
    ...row,
    direction: 'COMPANY_TO_CUSTOMER_REFUND' as const,
    uploadedAt: row.uploadedAt.toISOString(),
    contentPath: `/remittance/documents/refund-proof/${row.id}/content`,
  };
}
