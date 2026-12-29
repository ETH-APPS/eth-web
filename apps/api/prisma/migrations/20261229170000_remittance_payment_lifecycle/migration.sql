BEGIN;

ALTER TYPE "RemittanceBillStatus" ADD VALUE 'EXPIRED';
ALTER TYPE "RemittanceBillStatus" ADD VALUE 'CANCELLED';

ALTER TABLE "RemittanceBill" ADD COLUMN "topUpOpenedAt" TIMESTAMPTZ(6);
ALTER TABLE "RemittancePayment"
  ADD COLUMN "replacementOpenedAt" TIMESTAMPTZ(6),
  ADD COLUMN "replacementDueAt" TIMESTAMPTZ(6);

-- Keep the old uniqueness in force until the replacement constraint exists.
-- PAID also occupies the live slot: a settled Request cannot be reissued.
CREATE UNIQUE INDEX "RemittanceBill_live_request_key" ON "RemittanceBill"("requestId")
  WHERE "status" IN ('AWAITING_PAYMENT', 'PAID');
CREATE INDEX "RemittanceBill_requestId_status_idx" ON "RemittanceBill"("requestId", "status");
DROP INDEX "RemittanceBill_requestId_key";

COMMIT;