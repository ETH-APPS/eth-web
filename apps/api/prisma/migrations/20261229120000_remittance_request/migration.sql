-- CreateEnum
CREATE TYPE "RemittanceRequestStatus" AS ENUM ('PENDING_REVIEW');

-- CreateTable
CREATE TABLE "RemittanceRequest" (
    "id" UUID NOT NULL,
    "reference" VARCHAR(40) NOT NULL,
    "customerId" UUID NOT NULL,
    "serviceId" UUID,
    "providerId" UUID NOT NULL,
    "recipientData" JSONB NOT NULL,
    "status" "RemittanceRequestStatus" NOT NULL DEFAULT 'PENDING_REVIEW',
    "receiveAmountCny" DECIMAL(20,2) NOT NULL,
    "estimatedRate" DECIMAL(14,2) NOT NULL,
    "estimatedRateSourceAt" TIMESTAMPTZ(6) NOT NULL,
    "estimatedRateVersion" VARCHAR(64) NOT NULL,
    "adminFeeCny" DECIMAL(20,2) NOT NULL,
    "estimatedTotalPayableIdr" DECIMAL(24,0) NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "RemittanceRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RemittanceActivityLog" (
    "id" UUID NOT NULL,
    "requestId" UUID NOT NULL,
    "actorId" UUID,
    "action" VARCHAR(64) NOT NULL,
    "metadata" JSONB NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RemittanceActivityLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RemittanceIdempotency" (
    "id" UUID NOT NULL,
    "actorId" UUID NOT NULL,
    "scope" VARCHAR(64) NOT NULL,
    "key" VARCHAR(128) NOT NULL,
    "requestFingerprint" VARCHAR(64) NOT NULL,
    "resourceType" VARCHAR(64) NOT NULL,
    "resourceId" UUID NOT NULL,
    "response" JSONB NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RemittanceIdempotency_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "RemittanceRequest_reference_key" ON "RemittanceRequest"("reference");

-- CreateIndex
CREATE INDEX "RemittanceRequest_customerId_createdAt_id_idx" ON "RemittanceRequest"("customerId", "createdAt" DESC, "id" DESC);

-- CreateIndex
CREATE INDEX "RemittanceRequest_status_createdAt_id_idx" ON "RemittanceRequest"("status", "createdAt" DESC, "id" DESC);

-- CreateIndex
CREATE INDEX "RemittanceRequest_createdAt_id_idx" ON "RemittanceRequest"("createdAt" DESC, "id" DESC);

-- CreateIndex
CREATE INDEX "RemittanceRequest_providerId_idx" ON "RemittanceRequest"("providerId");

-- CreateIndex
CREATE INDEX "RemittanceRequest_serviceId_idx" ON "RemittanceRequest"("serviceId");

-- CreateIndex
CREATE INDEX "RemittanceActivityLog_requestId_createdAt_id_idx" ON "RemittanceActivityLog"("requestId", "createdAt", "id");

-- CreateIndex
CREATE INDEX "RemittanceActivityLog_actorId_idx" ON "RemittanceActivityLog"("actorId");

-- CreateIndex
CREATE UNIQUE INDEX "RemittanceIdempotency_actorId_scope_key_key" ON "RemittanceIdempotency"("actorId", "scope", "key");

-- AddForeignKey
ALTER TABLE "RemittanceRequest" ADD CONSTRAINT "RemittanceRequest_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RemittanceRequest" ADD CONSTRAINT "RemittanceRequest_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "RemittanceService"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RemittanceRequest" ADD CONSTRAINT "RemittanceRequest_providerId_fkey" FOREIGN KEY ("providerId") REFERENCES "RemittanceProvider"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RemittanceActivityLog" ADD CONSTRAINT "RemittanceActivityLog_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "RemittanceRequest"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RemittanceActivityLog" ADD CONSTRAINT "RemittanceActivityLog_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RemittanceIdempotency" ADD CONSTRAINT "RemittanceIdempotency_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


ALTER TABLE "RemittanceRequest" ADD CONSTRAINT "RemittanceRequest_positive_amounts_check" CHECK ("receiveAmountCny" > 0 AND "estimatedRate" > 0 AND "adminFeeCny" >= 0 AND "estimatedTotalPayableIdr" > 0);
