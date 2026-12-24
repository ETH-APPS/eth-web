BEGIN;

CREATE TABLE "ArticleSidebarCtaSettings" (
  "key" TEXT NOT NULL,
  "imageMediaId" UUID,
  "imageAlt" VARCHAR(300),
  "linkUrl" VARCHAR(2048),
  "openInNewTab" BOOLEAN NOT NULL DEFAULT false,
  "version" INTEGER NOT NULL DEFAULT 0,
  "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedById" UUID,
  CONSTRAINT "ArticleSidebarCtaSettings_pkey" PRIMARY KEY ("key"),
  CONSTRAINT "ArticleSidebarCtaSettings_key_check" CHECK ("key" = 'ARTICLE_SIDEBAR_CTA'),
  CONSTRAINT "ArticleSidebarCtaSettings_image_check" CHECK (
    ("imageMediaId" IS NULL AND "imageAlt" IS NULL)
    OR ("imageMediaId" IS NOT NULL AND "imageAlt" IS NOT NULL AND "imageAlt" ~ '[^[:space:]]')
  ),
  CONSTRAINT "ArticleSidebarCtaSettings_link_check" CHECK (
    ("linkUrl" IS NULL AND NOT "openInNewTab") OR ("linkUrl" IS NOT NULL AND "linkUrl" ~ '[^[:space:]]')
  ),
  CONSTRAINT "ArticleSidebarCtaSettings_version_check" CHECK ("version" >= 0),
  CONSTRAINT "ArticleSidebarCtaSettings_imageMediaId_fkey"
    FOREIGN KEY ("imageMediaId") REFERENCES "MediaAsset"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "ArticleSidebarCtaSettings_updatedById_fkey"
    FOREIGN KEY ("updatedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

INSERT INTO "ArticleSidebarCtaSettings" ("key") VALUES ('ARTICLE_SIDEBAR_CTA')
  ON CONFLICT ("key") DO NOTHING;

COMMIT;