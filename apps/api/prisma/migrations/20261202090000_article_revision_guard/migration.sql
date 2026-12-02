ALTER TABLE "Article" ADD COLUMN "revision" INTEGER NOT NULL DEFAULT 1;

-- Existing revision drafts have no trustworthy base version; publication requires recreation.
ALTER TABLE "ArticleDraft" ADD COLUMN "baseArticleRevision" INTEGER;
