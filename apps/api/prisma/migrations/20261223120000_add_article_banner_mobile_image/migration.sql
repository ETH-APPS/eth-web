BEGIN;

ALTER TABLE "ArticleBanner"
  ADD COLUMN "mobileImageMediaId" UUID,
  ADD COLUMN "mobileImageAlt" VARCHAR(300),
  ADD CONSTRAINT "ArticleBanner_mobileImage_pair_check" CHECK (
    ("mobileImageMediaId" IS NULL AND "mobileImageAlt" IS NULL)
    OR ("mobileImageMediaId" IS NOT NULL AND "mobileImageAlt" IS NOT NULL AND btrim("mobileImageAlt") <> '')
  ),
  ADD CONSTRAINT "ArticleBanner_mobileImageMediaId_fkey"
    FOREIGN KEY ("mobileImageMediaId") REFERENCES "MediaAsset"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE UNIQUE INDEX "ArticleBanner_mobileImageMediaId_key" ON "ArticleBanner"("mobileImageMediaId");

COMMIT;