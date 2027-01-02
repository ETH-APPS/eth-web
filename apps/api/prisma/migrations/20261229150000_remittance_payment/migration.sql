BEGIN;

-- CreateEnum
CREATE TYPE "RemittancePaymentStatus" AS ENUM ('PENDING_REVIEW', 'REJECTED', 'VERIFIED');

-- CreateTable
CREATE TABLE "RemittancePayment" (
    "id" UUID NOT NULL,
    "billId" UUID NOT NULL,
    "paymentBankAccountId" UUID NOT NULL,
    "bankAccountSnapshot" JSONB NOT NULL,
    "status" "RemittancePaymentStatus" NOT NULL DEFAULT 'PENDING_REVIEW',
    "verifiedAmountIdr" DECIMAL(24,0),
    "reviewedById" UUID,
    "reviewedAt" TIMESTAMPTZ(6),
    "rejectionReason" VARCHAR(500),
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "RemittancePayment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RemittancePaymentProof" (
    "id" UUID NOT NULL,
    "paymentId" UUID NOT NULL,
    "submissionNo" INTEGER NOT NULL,
    "storageKey" VARCHAR(255) NOT NULL,
    "originalFilename" VARCHAR(255),
    "mimeType" VARCHAR(32) NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "uploadedById" UUID NOT NULL,
    "uploadedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "RemittancePaymentProof_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "RemittancePaymentProof_metadata_check" CHECK (
        "submissionNo" >= 1 AND "sizeBytes" BETWEEN 1 AND 5242880 AND
        "mimeType" IN ('image/jpeg', 'image/png', 'image/webp')
    )
);

-- CreateIndex
CREATE INDEX "RemittancePayment_billId_status_idx" ON "RemittancePayment"("billId", "status");

-- CreateIndex
CREATE INDEX "RemittancePayment_paymentBankAccountId_idx" ON "RemittancePayment"("paymentBankAccountId");

-- CreateIndex
CREATE INDEX "RemittancePayment_reviewedById_idx" ON "RemittancePayment"("reviewedById");

-- CreateIndex
CREATE UNIQUE INDEX "RemittancePaymentProof_storageKey_key" ON "RemittancePaymentProof"("storageKey");

-- CreateIndex
CREATE INDEX "RemittancePaymentProof_paymentId_submissionNo_idx" ON "RemittancePaymentProof"("paymentId", "submissionNo");

-- CreateIndex
CREATE INDEX "RemittancePaymentProof_uploadedById_idx" ON "RemittancePaymentProof"("uploadedById");

-- AddForeignKey
ALTER TABLE "RemittancePayment" ADD CONSTRAINT "RemittancePayment_billId_fkey" FOREIGN KEY ("billId") REFERENCES "RemittanceBill"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RemittancePayment" ADD CONSTRAINT "RemittancePayment_paymentBankAccountId_fkey" FOREIGN KEY ("paymentBankAccountId") REFERENCES "PaymentBankAccount"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RemittancePayment" ADD CONSTRAINT "RemittancePayment_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RemittancePaymentProof" ADD CONSTRAINT "RemittancePaymentProof_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "RemittancePayment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RemittancePaymentProof" ADD CONSTRAINT "RemittancePaymentProof_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

COMMIT;

