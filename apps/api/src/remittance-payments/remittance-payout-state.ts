import { ServiceUnavailableException } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client.js';
import type { RemittancePayoutStatus } from '../generated/prisma/enums.js';

export const payoutSuccess = { status: 'SUCCEEDED' } as const;
export const payoutBlocking = {
  status: { in: ['PROCESSING', 'UNKNOWN', 'SUCCEEDED'] },
} satisfies Prisma.RemittancePayoutAttemptWhereInput;

export function payoutEnabled() {
  return process.env.REMITTANCE_PAYOUT_ENABLED === 'true';
}

export function ensurePayoutEnabled() {
  if (!payoutEnabled())
    throw new ServiceUnavailableException(
      'Manual payout recording is disabled',
    );
}

export const payoutSelect = {
  id: true,
  billId: true,
  attemptNo: true,
  status: true,
  processedById: true,
  transferReference: true,
  failureReason: true,
  completedAt: true,
  version: true,
  createdAt: true,
  updatedAt: true,
  bill: {
    select: { recipientSnapshot: true, receiveAmountCny: true, version: true },
  },
} satisfies Prisma.RemittancePayoutAttemptSelect;

export function payoutState(
  row: Prisma.RemittancePayoutAttemptGetPayload<{
    select: typeof payoutSelect;
  }>,
  crm = false,
  actionable = false,
) {
  const { bill, processedById, failureReason, ...attempt } = row;
  const availableActions: string[] = [];
  if (crm && actionable && payoutEnabled()) {
    if (row.status === 'PROCESSING' || row.status === 'UNKNOWN')
      availableActions.push('SUCCEED_PAYOUT', 'FAIL_PAYOUT');
    if (row.status === 'PROCESSING')
      availableActions.push('MARK_PAYOUT_UNKNOWN');
  }
  return {
    ...attempt,
    processedById: crm ? processedById : null,
    failureReason: crm ? failureReason : null,
    recipientSnapshot: bill.recipientSnapshot,
    receiveAmountCny: bill.receiveAmountCny.toFixed(2),
    billVersion: bill.version,
    completedAt: row.completedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    availableActions,
  };
}

export const payoutProofSelect = {
  id: true,
  payoutAttemptId: true,
  uploadedAt: true,
  mimeType: true,
  sizeBytes: true,
} satisfies Prisma.RemittancePayoutProofSelect;

export function payoutDocument(
  proof: Prisma.RemittancePayoutProofGetPayload<{
    select: typeof payoutProofSelect;
  }>,
  attemptNo: number,
  attemptStatus: RemittancePayoutStatus,
) {
  return {
    ...proof,
    attemptNo,
    attemptStatus,
    direction: 'COMPANY_TO_RECIPIENT' as const,
    uploadedAt: proof.uploadedAt.toISOString(),
    contentPath: `/remittance/documents/payout-proof/${proof.id}/content`,
  };
}
