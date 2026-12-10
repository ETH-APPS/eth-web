CREATE TABLE "EditorialPage" (
    "key" TEXT NOT NULL,
    "published" JSONB,
    "draft" JSONB,
    "version" INTEGER NOT NULL DEFAULT 0,
    "revision" INTEGER NOT NULL DEFAULT 0,
    "publishedAt" TIMESTAMPTZ(6),
    "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "EditorialPage_pkey" PRIMARY KEY ("key"),
    CONSTRAINT "EditorialPage_singleton" CHECK ("key" = 'IMPORT_CHINA_GUIDE')
);