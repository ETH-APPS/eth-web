import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { DatabaseModule } from '../database/database.module.js';
import { ArticleController } from './article.controller.js';
import { ArticleMediaService } from './article-media.service.js';
import { ArticleObjectStorage } from './article-object-storage.js';
import { ArticleDraftService } from './article-draft.service.js';
import { ArticleCmsService } from './article-cms.service.js';
import { ArticleBodyService } from './article-body.service.js';
import { ArticleService } from './article.service.js';
import { ArticleSidebarCtaService } from './article-sidebar-cta.service.js';
import { MediaModule } from '../media/media.module.js';

@Module({
  imports: [AuthModule, DatabaseModule, MediaModule],
  controllers: [ArticleController],
  providers: [
    ArticleService,
    ArticleSidebarCtaService,
    ArticleDraftService,
    ArticleCmsService,
    ArticleBodyService,
    ArticleMediaService,
    ArticleObjectStorage,
  ],
})
export class ArticleModule {}
