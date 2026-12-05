BEGIN;

-- CreateEnum
CREATE TYPE "RmbRateAttemptStatus" AS ENUM ('IN_FLIGHT', 'SUCCEEDED', 'FAILED_RETRYABLE', 'FAILED_FINAL', 'UNKNOWN');

-- CreateTable
CREATE TABLE "RmbRateSnapshot" (
    "id" UUID NOT NULL,
    "bankCode" TEXT NOT NULL,
    "currency" TEXT NOT NULL,
    "rateType" TEXT NOT NULL,
    "sellRate" DECIMAL(14,2) NOT NULL,
    "sourceFetchedAt" TIMESTAMPTZ(6) NOT NULL,
    "receivedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "RmbRateSnapshot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RmbRateSettings" (
    "id" TEXT NOT NULL,
    "marginRupiah" INTEGER NOT NULL DEFAULT 90,
    "marginVersion" INTEGER NOT NULL DEFAULT 1,
    "marginUpdatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "marginUpdatedById" UUID,
    "currentSnapshotId" UUID,

    CONSTRAINT "RmbRateSettings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RmbRateBudgetPeriod" (
    "id" UUID NOT NULL,
    "startsAt" TIMESTAMPTZ(6) NOT NULL,
    "endsAt" TIMESTAMPTZ(6) NOT NULL,
    "limit" INTEGER NOT NULL DEFAULT 100,
    "externalUsed" INTEGER NOT NULL,
    "attemptsUsed" INTEGER NOT NULL DEFAULT 0,
    "exhausted" BOOLEAN NOT NULL DEFAULT false,
    "reconciledAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "RmbRateBudgetPeriod_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RmbRateFetchAttempt" (
    "id" UUID NOT NULL,
    "slotAt" TIMESTAMPTZ(6) NOT NULL,
    "attemptNumber" INTEGER NOT NULL,
    "budgetPeriodId" UUID NOT NULL,
    "status" "RmbRateAttemptStatus" NOT NULL,
    "startedAt" TIMESTAMPTZ(6) NOT NULL,
    "finishedAt" TIMESTAMPTZ(6),
    "retryAt" TIMESTAMPTZ(6),
    "failureCode" TEXT,
    "httpStatus" INTEGER,
    "snapshotId" UUID,

    CONSTRAINT "RmbRateFetchAttempt_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "RmbRateSnapshot_sourceFetchedAt_idx" ON "RmbRateSnapshot"("sourceFetchedAt");

-- CreateIndex
CREATE UNIQUE INDEX "RmbRateBudgetPeriod_startsAt_key" ON "RmbRateBudgetPeriod"("startsAt");

-- CreateIndex
CREATE INDEX "RmbRateFetchAttempt_status_retryAt_idx" ON "RmbRateFetchAttempt"("status", "retryAt");

-- CreateIndex
CREATE UNIQUE INDEX "RmbRateFetchAttempt_slotAt_attemptNumber_key" ON "RmbRateFetchAttempt"("slotAt", "attemptNumber");

-- AddForeignKey
ALTER TABLE "RmbRateSettings" ADD CONSTRAINT "RmbRateSettings_marginUpdatedById_fkey" FOREIGN KEY ("marginUpdatedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RmbRateSettings" ADD CONSTRAINT "RmbRateSettings_currentSnapshotId_fkey" FOREIGN KEY ("currentSnapshotId") REFERENCES "RmbRateSnapshot"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RmbRateFetchAttempt" ADD CONSTRAINT "RmbRateFetchAttempt_budgetPeriodId_fkey" FOREIGN KEY ("budgetPeriodId") REFERENCES "RmbRateBudgetPeriod"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RmbRateFetchAttempt" ADD CONSTRAINT "RmbRateFetchAttempt_snapshotId_fkey" FOREIGN KEY ("snapshotId") REFERENCES "RmbRateSnapshot"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "RmbRateSnapshot" ADD CONSTRAINT "RmbRateSnapshot_sellRate_check" CHECK ("sellRate" > 0 AND "sellRate" <> 'NaN'::numeric);
ALTER TABLE "RmbRateSettings" ADD CONSTRAINT "RmbRateSettings_values_check" CHECK ("id" = 'bca-cnh-tt-counter' AND "marginRupiah" >= 0 AND "marginVersion" >= 1);
ALTER TABLE "RmbRateBudgetPeriod" ADD CONSTRAINT "RmbRateBudgetPeriod_values_check" CHECK (
  "startsAt" < "endsAt" AND "limit" = 100 AND "externalUsed" BETWEEN 0 AND 100
  AND "attemptsUsed" BETWEEN 0 AND 100 AND "externalUsed" + "attemptsUsed" <= "limit"
);
ALTER TABLE "RmbRateFetchAttempt" ADD CONSTRAINT "RmbRateFetchAttempt_attemptNumber_check" CHECK ("attemptNumber" IN (0, 1));

INSERT INTO "RmbRateSettings" ("id") VALUES ('bca-cnh-tt-counter') ON CONFLICT ("id") DO NOTHING;

COMMIT;
