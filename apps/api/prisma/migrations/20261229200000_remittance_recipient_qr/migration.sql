CREATE TYPE "RemittanceRecipientMethod" AS ENUM ('QR', 'PHONE', 'BANK_ACCOUNT');

CREATE TABLE "RemittanceRecipientQr" (
    "id" UUID NOT NULL,
    "customerId" UUID NOT NULL,
    "storageKey" TEXT NOT NULL,
    "mimeType" VARCHAR(32) NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "uploadedById" UUID NOT NULL,
    "uploadedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "RemittanceRecipientQr_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "RemittanceRecipientQr_image_check" CHECK (
        "mimeType" IN ('image/jpeg', 'image/png', 'image/webp') AND "sizeBytes" BETWEEN 1 AND 5242880
    )
);

CREATE UNIQUE INDEX "RemittanceRecipientQr_storageKey_key" ON "RemittanceRecipientQr"("storageKey");
CREATE UNIQUE INDEX "RemittanceRecipientQr_id_customerId_key" ON "RemittanceRecipientQr"("id", "customerId");
CREATE INDEX "RemittanceRecipientQr_customerId_idx" ON "RemittanceRecipientQr"("customerId");
CREATE INDEX "RemittanceRecipientQr_uploadedById_idx" ON "RemittanceRecipientQr"("uploadedById");
ALTER TABLE "RemittanceRecipientQr" ADD CONSTRAINT "RemittanceRecipientQr_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "RemittanceRecipientQr" ADD CONSTRAINT "RemittanceRecipientQr_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "RemittanceService"
    ALTER COLUMN "accountIdentifier" DROP NOT NULL,
    ALTER COLUMN "phone" DROP NOT NULL,
    ADD COLUMN "recipientMethod" "RemittanceRecipientMethod",
    ADD COLUMN "bankName" VARCHAR(120),
    ADD COLUMN "accountNumber" VARCHAR(64),
    ADD COLUMN "qrAssetId" UUID;
CREATE INDEX "RemittanceService_qrAssetId_customerId_idx" ON "RemittanceService"("qrAssetId", "customerId");
ALTER TABLE "RemittanceService" ADD CONSTRAINT "RemittanceService_qrAssetId_customerId_fkey" FOREIGN KEY ("qrAssetId", "customerId") REFERENCES "RemittanceRecipientQr"("id", "customerId") ON DELETE RESTRICT ON UPDATE CASCADE;