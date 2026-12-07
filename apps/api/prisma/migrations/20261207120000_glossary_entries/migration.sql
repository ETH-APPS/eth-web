CREATE TABLE "GlossaryEntry" (
    "id" UUID NOT NULL,
    "keyword" VARCHAR(180) NOT NULL,
    "normalizedKeyword" TEXT NOT NULL,
    "articleId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "GlossaryEntry_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "GlossaryEntry_normalizedKeyword_key" ON "GlossaryEntry"("normalizedKeyword");
CREATE INDEX "GlossaryEntry_articleId_idx" ON "GlossaryEntry"("articleId");

ALTER TABLE "GlossaryEntry" ADD CONSTRAINT "GlossaryEntry_articleId_fkey"
FOREIGN KEY ("articleId") REFERENCES "Article"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
