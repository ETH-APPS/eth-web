BEGIN;

CREATE TABLE "RemittanceRefund" (
  "id" UUID PRIMARY KEY,
  "billId" UUID NOT NULL REFERENCES "RemittanceBill"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "amountIdr" DECIMAL(24,0) NOT NULL CHECK ("amountIdr" > 0),
  "reason" VARCHAR(500) NOT NULL CHECK (btrim("reason") <> ''),
  "destinationAccountSnapshot" JSONB NOT NULL CHECK (jsonb_typeof("destinationAccountSnapshot") = 'object'),
  "refundReference" VARCHAR(180) NOT NULL CHECK (btrim("refundReference") <> ''),
  "processedById" UUID NOT NULL REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "refundedAt" TIMESTAMPTZ(6) NOT NULL,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "RemittanceRefund_billId_refundReference_key" ON "RemittanceRefund" ("billId", "refundReference");
CREATE INDEX "RemittanceRefund_billId_refundedAt_idx" ON "RemittanceRefund" ("billId", "refundedAt");
CREATE INDEX "RemittanceRefund_processedById_idx" ON "RemittanceRefund" ("processedById");

CREATE TABLE "RemittanceRefundProof" (
  "id" UUID PRIMARY KEY,
  "refundId" UUID NOT NULL REFERENCES "RemittanceRefund"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "storageKey" VARCHAR(255) NOT NULL,
  "mimeType" VARCHAR(32) NOT NULL CHECK ("mimeType" IN ('image/jpeg', 'image/png', 'image/webp')),
  "sizeBytes" INTEGER NOT NULL CHECK ("sizeBytes" BETWEEN 1 AND 5242880),
  "uploadedById" UUID NOT NULL REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "uploadedAt" TIMESTAMPTZ(6) NOT NULL
);
CREATE UNIQUE INDEX "RemittanceRefundProof_storageKey_key" ON "RemittanceRefundProof" ("storageKey");
CREATE INDEX "RemittanceRefundProof_refundId_uploadedAt_idx" ON "RemittanceRefundProof" ("refundId", "uploadedAt");
CREATE INDEX "RemittanceRefundProof_uploadedById_idx" ON "RemittanceRefundProof" ("uploadedById");

COMMIT;