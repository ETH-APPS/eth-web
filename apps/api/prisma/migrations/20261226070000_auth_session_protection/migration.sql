-- Nullable for existing sessions and writes by the previous application.
ALTER TABLE "RefreshSession" ADD COLUMN "familyId" UUID;
CREATE INDEX "RefreshSession_familyId_idx" ON "RefreshSession"("familyId");

CREATE TABLE "AuthRateLimit" (
    "key" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL,
    "resetAt" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "AuthRateLimit_pkey" PRIMARY KEY ("key")
);
CREATE INDEX "AuthRateLimit_resetAt_idx" ON "AuthRateLimit"("resetAt");
