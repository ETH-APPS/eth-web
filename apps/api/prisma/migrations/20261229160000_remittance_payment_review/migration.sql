BEGIN;

ALTER TYPE "RemittanceBillStatus" ADD VALUE 'PAID';
ALTER TABLE "RemittanceBill" ADD COLUMN "topUpDueAt" TIMESTAMPTZ(6);

ALTER TABLE "RemittancePayment" ADD CONSTRAINT "RemittancePayment_verified_amount_check" CHECK (
    ("status" = 'VERIFIED' AND "verifiedAmountIdr" IS NOT NULL AND "verifiedAmountIdr" > 0) OR
    ("status" <> 'VERIFIED' AND "verifiedAmountIdr" IS NULL)
);

COMMIT;