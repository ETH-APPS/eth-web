BEGIN;

ALTER TYPE "RemittanceRequestStatus" ADD VALUE 'APPROVED';
ALTER TYPE "RemittanceRequestStatus" ADD VALUE 'CANCELLED';
CREATE TYPE "RemittanceBillStatus" AS ENUM ('AWAITING_PAYMENT');

ALTER TABLE "RemittanceRequest"
    ADD COLUMN "confirmedRate" DECIMAL(14,2),
    ADD COLUMN "cancelledById" UUID,
    ADD COLUMN "cancelledAt" TIMESTAMPTZ(6),
    ADD COLUMN "cancellationReason" VARCHAR(500),
    ADD CONSTRAINT "RemittanceRequest_confirmed_rate_check" CHECK ("confirmedRate" IS NULL OR ("confirmedRate" > 0 AND "confirmedRate" < 1000000000000)),
    ADD CONSTRAINT "RemittanceRequest_cancellation_check" CHECK (
        CASE WHEN "status"::text = 'CANCELLED' THEN
            "cancelledById" IS NOT NULL AND "cancelledAt" IS NOT NULL AND
            "cancellationReason" IS NOT NULL AND btrim("cancellationReason") <> ''
        ELSE "cancelledById" IS NULL AND "cancelledAt" IS NULL AND "cancellationReason" IS NULL END
    ),
    ADD CONSTRAINT "RemittanceRequest_cancelledById_fkey" FOREIGN KEY ("cancelledById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "RemittanceRequest_cancelledById_idx" ON "RemittanceRequest"("cancelledById");

CREATE TABLE "RemittanceBill" (
    "id" UUID NOT NULL,
    "requestId" UUID NOT NULL,
    "billNumber" VARCHAR(40) NOT NULL,
    "status" "RemittanceBillStatus" NOT NULL DEFAULT 'AWAITING_PAYMENT',
    "recipientSnapshot" JSONB NOT NULL,
    "receiveAmountCny" DECIMAL(20,2) NOT NULL,
    "confirmedRate" DECIMAL(14,2) NOT NULL,
    "adminFeeCny" DECIMAL(20,2) NOT NULL,
    "totalPayableIdr" DECIMAL(24,0) NOT NULL,
    "issuedById" UUID NOT NULL,
    "issuedAt" TIMESTAMPTZ(6) NOT NULL,
    "expiresAt" TIMESTAMPTZ(6) NOT NULL,
    "resubmissionDueAt" TIMESTAMPTZ(6),
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "RemittanceBill_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "RemittanceBill_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "RemittanceRequest"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "RemittanceBill_issuedById_fkey" FOREIGN KEY ("issuedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "RemittanceBill_price_check" CHECK (
        "receiveAmountCny" > 0 AND "receiveAmountCny" < 1000000000000000000 AND
        "confirmedRate" > 0 AND "confirmedRate" < 1000000000000 AND
        "adminFeeCny" = 50 AND "totalPayableIdr" > 0 AND
        "totalPayableIdr" = round(("receiveAmountCny" + "adminFeeCny") * "confirmedRate", 0)
    ),
    CONSTRAINT "RemittanceBill_initial_deadline_check" CHECK ("expiresAt" = "issuedAt" + INTERVAL '24 hours')
);

-- Phase 4 issues only the first Bill. Replace this with a payable-state unique
-- index in the phase that introduces historical Bills and reissue.
CREATE UNIQUE INDEX "RemittanceBill_requestId_key" ON "RemittanceBill"("requestId");
CREATE UNIQUE INDEX "RemittanceBill_billNumber_key" ON "RemittanceBill"("billNumber");
CREATE INDEX "RemittanceBill_issuedById_idx" ON "RemittanceBill"("issuedById");
CREATE INDEX "RemittanceBill_expiresAt_idx" ON "RemittanceBill"("expiresAt");

COMMIT;