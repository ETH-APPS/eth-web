BEGIN;

CREATE TYPE "RemittancePayoutStatus" AS ENUM ('PROCESSING', 'SUCCEEDED', 'FAILED', 'UNKNOWN');
CREATE UNIQUE INDEX "RemittanceBill_id_requestId_key" ON "RemittanceBill" ("id", "requestId");

CREATE TABLE "RemittancePayoutAttempt" (
  "id" UUID PRIMARY KEY,
  "billId" UUID NOT NULL,
  "requestId" UUID NOT NULL,
  "attemptNo" INTEGER NOT NULL CHECK ("attemptNo" > 0),
  "status" "RemittancePayoutStatus" NOT NULL DEFAULT 'PROCESSING',
  "processedById" UUID NOT NULL REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "transferReference" VARCHAR(180),
  "failureReason" VARCHAR(500),
  "completedAt" TIMESTAMPTZ(6),
  "version" INTEGER NOT NULL DEFAULT 1 CHECK ("version" > 0),
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "RemittancePayoutAttempt_billId_requestId_fkey" FOREIGN KEY ("billId", "requestId") REFERENCES "RemittanceBill"("id", "requestId") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "RemittancePayoutAttempt_result_check" CHECK (
    CASE "status"
      WHEN 'PROCESSING' THEN "completedAt" IS NULL AND "transferReference" IS NULL AND "failureReason" IS NULL
      WHEN 'UNKNOWN' THEN "completedAt" IS NULL AND "transferReference" IS NULL AND NULLIF(btrim("failureReason"), '') IS NOT NULL
      WHEN 'FAILED' THEN "completedAt" IS NOT NULL AND "transferReference" IS NULL AND NULLIF(btrim("failureReason"), '') IS NOT NULL
      WHEN 'SUCCEEDED' THEN "completedAt" IS NOT NULL AND NULLIF(btrim("transferReference"), '') IS NOT NULL AND "failureReason" IS NULL
    END
  )
);

CREATE UNIQUE INDEX "RemittancePayoutAttempt_billId_attemptNo_key" ON "RemittancePayoutAttempt" ("billId", "attemptNo");
-- A Request-wide slot is stronger than one slot per Bill and remains occupied after success.
CREATE UNIQUE INDEX "RemittancePayoutAttempt_request_execution_key" ON "RemittancePayoutAttempt" ("requestId") WHERE "status" IN ('PROCESSING', 'UNKNOWN', 'SUCCEEDED');
CREATE INDEX "RemittancePayoutAttempt_billId_status_idx" ON "RemittancePayoutAttempt" ("billId", "status");
CREATE INDEX "RemittancePayoutAttempt_requestId_status_idx" ON "RemittancePayoutAttempt" ("requestId", "status");
CREATE INDEX "RemittancePayoutAttempt_processedById_idx" ON "RemittancePayoutAttempt" ("processedById");

CREATE TABLE "RemittancePayoutProof" (
  "id" UUID PRIMARY KEY,
  "payoutAttemptId" UUID NOT NULL REFERENCES "RemittancePayoutAttempt"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "storageKey" VARCHAR(255) NOT NULL,
  "mimeType" VARCHAR(32) NOT NULL CHECK ("mimeType" IN ('image/jpeg', 'image/png', 'image/webp')),
  "sizeBytes" INTEGER NOT NULL CHECK ("sizeBytes" BETWEEN 1 AND 5242880),
  "uploadedById" UUID NOT NULL REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "uploadedAt" TIMESTAMPTZ(6) NOT NULL
);
CREATE UNIQUE INDEX "RemittancePayoutProof_storageKey_key" ON "RemittancePayoutProof" ("storageKey");
CREATE INDEX "RemittancePayoutProof_payoutAttemptId_uploadedAt_idx" ON "RemittancePayoutProof" ("payoutAttemptId", "uploadedAt");
CREATE INDEX "RemittancePayoutProof_uploadedById_idx" ON "RemittancePayoutProof" ("uploadedById");

COMMIT;