CREATE TABLE "RemittanceService" (
    "id" UUID NOT NULL,
    "customerId" UUID NOT NULL,
    "providerId" UUID NOT NULL,
    "accountIdentifier" VARCHAR(128) NOT NULL,
    "fullName" VARCHAR(180),
    "phone" VARCHAR(40) NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "RemittanceService_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "RemittanceService_customerId_createdAt_id_idx" ON "RemittanceService"("customerId", "createdAt" DESC, "id" DESC);
CREATE INDEX "RemittanceService_providerId_idx" ON "RemittanceService"("providerId");

ALTER TABLE "RemittanceService" ADD CONSTRAINT "RemittanceService_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "RemittanceService" ADD CONSTRAINT "RemittanceService_providerId_fkey" FOREIGN KEY ("providerId") REFERENCES "RemittanceProvider"("id") ON DELETE RESTRICT ON UPDATE CASCADE;