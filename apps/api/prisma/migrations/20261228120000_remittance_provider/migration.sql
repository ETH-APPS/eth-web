CREATE TYPE "RemittanceProviderCategory" AS ENUM ('BANK', 'E_WALLET', 'PLATFORM');

CREATE TABLE "RemittanceProvider" (
    "id" UUID NOT NULL,
    "code" VARCHAR(64) NOT NULL,
    "name" VARCHAR(180) NOT NULL,
    "category" "RemittanceProviderCategory" NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "RemittanceProvider_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "RemittanceProvider_code_key" ON "RemittanceProvider"("code");