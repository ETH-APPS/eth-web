import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  UploadedFile,
  UploadedFiles,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBody,
  ApiConsumes,
  ApiExtraModels,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  getSchemaPath,
} from '@nestjs/swagger';
import type { AuthUser } from '../auth/auth-user.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { MediaKind } from '../generated/prisma/client.js';
import {
  ApiErrorResponse,
  validationExample,
  invalidUuidExample,
  notFoundExample,
} from '../openapi/api-error-response.decorator.js';
import { ApiDataResponse } from '../openapi/api-data-response.decorator.js';
import { ArticleDraftService } from './article-draft.service.js';
import { ArticleCmsService } from './article-cms.service.js';
import { ArticleMediaService } from './article-media.service.js';
import {
  ArticleMediaListItemDto,
  ArticleMediaListQueryDto,
  ArticleMediaListResponseDto,
  UpdateArticleMediaDto,
} from './dto/article-media-list.dto.js';
import {
  CmsArticleDetailResponseDto,
  CmsArticleListResponseDto,
} from './dto/cms-article-response.dto.js';
import { ArticleService } from './article.service.js';
import { CmsAccess } from './cms-access.decorator.js';
import { ArticleAssetUploadDto } from './dto/article-asset-upload.dto.js';
import {
  ArticleHomepageQueryDto,
  ArticleQueryDto,
} from './dto/article-query.dto.js';
import {
  CreateArticleDto,
  PublishNewArticleDto,
  UpdateArticleDto,
} from './dto/create-article.dto.js';
import {
  CreateBannerDto,
  UpdateBannerDto,
  type BannerFiles,
} from './dto/create-banner.dto.js';
import { BannerUploadInterceptor } from './banner-upload.interceptor.js';
import { ArticleSidebarCtaUploadInterceptor } from './article-sidebar-cta-upload.interceptor.js';
import { ArticleSidebarCtaService } from './article-sidebar-cta.service.js';
import {
  CmsArticleSidebarCtaResponseDto,
  maxSidebarCtaVersion,
  PublicArticleSidebarCtaResponseDto,
  UpdateArticleSidebarCtaDto,
} from './dto/article-sidebar-cta.dto.js';
import { CreateTaxonomyDto } from './dto/create-taxonomy.dto.js';
import { UpdateTaxonomyDto } from './dto/update-taxonomy.dto.js';
import {
  ArticleBannerResponseDto,
  ArticleDetailResponseDto,
  ArticleHomepageResponseDto,
  ArticleListResponseDto,
  CreatedArticleResponseDto,
  MediaAssetResponseDto,
  TaxonomyResponseDto,
} from './dto/article-response.dto.js';
import {
  ArticleDraftResponseDto,
  ArticleDraftSummaryResponseDto,
} from './dto/article-draft-response.dto.js';
import { PublishArticleDraftDto } from './dto/publish-article-draft.dto.js';
import {
  SaveArticleDraftDto,
  UpdateArticleDraftDto,
} from './dto/save-article-draft.dto.js';

const uploadOptions = { limits: { fileSize: 5 * 1024 * 1024, files: 1 } };

const bannerMultipartProperties = {
  title: { type: 'string', maxLength: 180 },
  description: { type: 'string', maxLength: 1000 },
  image: {
    type: 'string',
    format: 'binary',
    description: 'Desktop JPEG, PNG or WebP, at most 5 MiB.',
  },
  mobileImage: {
    type: 'string',
    format: 'binary',
    description:
      'Optional mobile JPEG, PNG or WebP, at most 5 MiB. Requires mobileImageAlt.',
  },
  mobileImageAlt: {
    type: 'string',
    maxLength: 300,
    description: 'Trimmed, nonblank. Not allowed without a mobile image.',
  },
  linkUrl: {
    type: 'string',
    maxLength: 2048,
    description:
      'Trimmed absolute HTTP(S) URL or internal path starting with one slash. Blank clears the override.',
    example: '/layanan?from=banner#konsultasi',
  },
};

const bannerMultipartLimits =
  'At most two files (5 MiB each), five text fields (8 KiB each), and seven parts. Duplicate and unknown fields are rejected.';

@Controller()
export class ArticleController {
  constructor(
    private readonly articles: ArticleService,
    private readonly drafts: ArticleDraftService,
    private readonly cms: ArticleCmsService,
    private readonly media: ArticleMediaService,
    private readonly sidebarCta: ArticleSidebarCtaService,
  ) {}

  @Get('article-sidebar-cta')
  @Header('Cache-Control', 'no-store')
  @ApiTags('Article sidebar CTA')
  @ApiOperation({
    summary: 'Read the global article sidebar CTA',
    description:
      'An initialized setting without an image returns data: null. Storage/database errors are not an unconfigured state.',
  })
  @ApiExtraModels(PublicArticleSidebarCtaResponseDto, MediaAssetResponseDto)
  @ApiOkResponse({
    schema: {
      type: 'object',
      required: ['request_id', 'data'],
      properties: {
        request_id: { type: 'string' },
        data: {
          anyOf: [
            { $ref: getSchemaPath(PublicArticleSidebarCtaResponseDto) },
            { type: 'object', nullable: true, enum: [null] },
          ],
        },
      },
    },
  })
  @ApiErrorResponse(500)
  getPublicSidebarCta() {
    return this.sidebarCta.getPublic();
  }

  @Get('cms/article-sidebar-cta')
  @CmsAccess()
  @Header('Cache-Control', 'no-store')
  @ApiTags('Article sidebar CTA')
  @ApiOperation({
    summary: 'Read global settings to edit',
    description:
      'Initial state has version 0 and null image, alt, link and editor; openInNewTab is false.',
  })
  @ApiExtraModels(MediaAssetResponseDto)
  @ApiDataResponse(200, CmsArticleSidebarCtaResponseDto)
  @ApiErrorResponse(500)
  getCmsSidebarCta() {
    return this.sidebarCta.getCms();
  }

  @Put('cms/article-sidebar-cta')
  @CmsAccess()
  @Header('Cache-Control', 'no-store')
  @ApiTags('Article sidebar CTA')
  @UseInterceptors(ArticleSidebarCtaUploadInterceptor)
  @ApiConsumes('multipart/form-data')
  @ApiOperation({
    summary: 'Save global settings using the last read version',
    description:
      'Send each field at most once (one file, up to four 8 KiB text fields, five parts total). No key, editor, remove action, target or rel accepted. A stale version returns ARTICLE_SIDEBAR_CTA_VERSION_CONFLICT; read the current settings before saving again.',
  })
  @ApiBody({
    schema: {
      type: 'object',
      additionalProperties: false,
      required: ['version', 'imageAlt'],
      properties: {
        version: {
          type: 'integer',
          minimum: 0,
          maximum: maxSidebarCtaVersion,
          description: 'Decimal integer from the last CMS response.',
        },
        imageAlt: {
          type: 'string',
          minLength: 1,
          maxLength: 300,
          description: 'Nonblank after trimming.',
        },
        image: {
          type: 'string',
          format: 'binary',
          description:
            'JPEG, PNG or WebP, at most 5 MiB. Required on first save; omission keeps the saved image.',
          example: 'sidebar.webp',
        },
        linkUrl: {
          type: 'string',
          maxLength: 2048,
          description:
            'Trimmed HTTP(S) URL with hostname or internal path starting with one slash. Query/hash are allowed. No control characters, internal whitespace, backslashes or malformed URLs. Omission keeps the existing link; blank removes it.',
          example: 'https://wa.me/6212345?text=Halo%20ETH',
        },
        openInNewTab: {
          type: 'string',
          enum: ['true', 'false'],
          description:
            'Omission preserves the setting if the final link exists; without a link it is reset to false and explicit true is invalid.',
        },
      },
      example: {
        version: 0,
        imageAlt: 'Konsultasi impor dengan ETH Cargo',
        image: 'sidebar.webp',
        linkUrl: '/layanan#konsultasi',
        openInNewTab: 'false',
      },
    },
  })
  @ApiDataResponse(200, CmsArticleSidebarCtaResponseDto)
  @ApiErrorResponse(400, {
    cases: { validation: validationExample({ image: ['INVALID_IMAGE'] }) },
  })
  @ApiErrorResponse(409, {
    description: 'ARTICLE_SIDEBAR_CTA_VERSION_CONFLICT',
    cases: {
      conflict: {
        code: 'ARTICLE_SIDEBAR_CTA_VERSION_CONFLICT',
        message:
          'Article sidebar CTA has changed; read the current version before saving',
      },
    },
  })
  @ApiErrorResponse(413, {
    description:
      'PAYLOAD_TOO_LARGE with fields.image: [MAX_SIZE] for files over 5 MiB.',
    cases: {
      fileTooLarge: {
        code: 'PAYLOAD_TOO_LARGE',
        message: 'File too large',
        fields: { image: ['MAX_SIZE'] },
      },
    },
  })
  @ApiErrorResponse(415)
  @ApiErrorResponse(500)
  updateSidebarCta(
    @CurrentUser() user: AuthUser,
    @Body() input: UpdateArticleSidebarCtaDto,
    @UploadedFile() image?: Express.Multer.File,
  ) {
    return this.sidebarCta.update(user.id, input, image);
  }

  @Get('article-homepage')
  @ApiTags('Articles')
  @ApiOperation({
    summary: 'Read article homepage sections',
    description:
      'Published articles only, ordered by publishedAt DESC then id DESC. Returns hero, popular (latest fallback), nonempty CMS category sections, and all articles in one snapshot. Page and limit apply only to allArticles. Use GET /articles for search and filters or subsequent category pages.',
  })
  @ApiDataResponse(200, ArticleHomepageResponseDto)
  @ApiErrorResponse(400, {
    cases: { validation: validationExample({ page: ['MIN_VALUE'] }) },
  })
  homepage(@Query() query: ArticleHomepageQueryDto) {
    return this.articles.getHomepage(query);
  }

  @Get('articles')
  @ApiTags('Articles')
  @ApiOperation({ summary: 'List published articles' })
  @ApiDataResponse(200, ArticleListResponseDto)
  @ApiErrorResponse(400, {
    cases: { validation: validationExample({ page: ['MIN_VALUE'] }) },
  })
  list(@Query() query: ArticleQueryDto) {
    return this.articles.listPublishedArticles(query);
  }

  @Get('articles/:slug')
  @ApiTags('Articles')
  @ApiOperation({ summary: 'Read a published article by slug' })
  @ApiDataResponse(200, ArticleDetailResponseDto)
  @ApiErrorResponse(404, {
    cases: { notFound: notFoundExample('Article not found') },
  })
  get(@Param('slug') slug: string) {
    return this.articles.getPublishedArticle(slug);
  }

  @Get('categories')
  @ApiTags('Article taxonomy')
  @ApiOperation({ summary: 'List all article categories' })
  @ApiDataResponse(200, TaxonomyResponseDto, true)
  listPublicCategories() {
    return this.articles.listCategories();
  }

  @Get('tags')
  @ApiTags('Article taxonomy')
  @ApiOperation({ summary: 'List all article tags' })
  @ApiDataResponse(200, TaxonomyResponseDto, true)
  listPublicTags() {
    return this.articles.listTags();
  }

  @Get('cms/articles/assets')
  @CmsAccess()
  @ApiTags('Articles')
  @ApiOperation({
    summary: 'List registered CMS media assets',
    description: 'Newest first, with ID descending as the tie-breaker.',
  })
  @ApiDataResponse(200, ArticleMediaListResponseDto)
  @ApiErrorResponse(400, {
    cases: { validation: validationExample({ page: ['MIN_VALUE'] }) },
  })
  listArticleAssets(@Query() query: ArticleMediaListQueryDto) {
    return this.media.list(query);
  }

  @Patch('cms/articles/assets/:id')
  @CmsAccess()
  @ApiTags('Articles')
  @ApiOperation({
    summary:
      'Rename, archive, or restore a CMS media item without changing its stored file',
  })
  @ApiDataResponse(200, ArticleMediaListItemDto)
  @ApiErrorResponse(400, { cases: { invalidId: invalidUuidExample } })
  @ApiErrorResponse(404, {
    cases: { notFound: notFoundExample('Media asset not found') },
  })
  updateArticleAsset(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: UpdateArticleMediaDto,
  ) {
    return this.media.updateGalleryItem(id, input);
  }

  @Delete('cms/articles/assets/:id')
  @CmsAccess()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiTags('Articles')
  @ApiOperation({
    summary: 'Permanently delete an unused media asset and its stored file',
  })
  @ApiNoContentResponse()
  @ApiErrorResponse(409, {
    cases: {
      conflict: {
        code: 'MEDIA_IN_USE',
        message:
          'Media is still used by an article, draft, banner, or sidebar CTA',
      },
    },
  })
  @ApiErrorResponse(404, {
    cases: { notFound: notFoundExample('Media asset not found') },
  })
  deleteArticleAsset(@Param('id', ParseUUIDPipe) id: string) {
    return this.media.deleteGalleryItem(id);
  }

  @Post('cms/articles/assets')
  @CmsAccess()
  @ApiTags('Articles')
  @UseInterceptors(FileInterceptor('file', uploadOptions))
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Upload an article cover or body image' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file', 'kind'],
      properties: {
        file: { type: 'string', format: 'binary' },
        kind: {
          type: 'string',
          enum: [MediaKind.ARTICLE_COVER, MediaKind.ARTICLE_BODY],
        },
      },
    },
  })
  @ApiDataResponse(201, MediaAssetResponseDto)
  @ApiErrorResponse(400, {
    cases: { validation: validationExample({ file: ['INVALID_IMAGE'] }) },
  })
  @ApiErrorResponse(413)
  uploadArticleAsset(
    @CurrentUser() user: AuthUser,
    @Body() input: ArticleAssetUploadDto,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    return this.articles.uploadArticleAsset(user.id, input.kind, file);
  }

  @Get('cms/categories')
  @CmsAccess()
  @ApiTags('Article taxonomy')
  @ApiOperation({ summary: 'List article categories for the CMS form' })
  @ApiDataResponse(200, TaxonomyResponseDto, true)
  listCategories() {
    return this.articles.listCategories();
  }

  @Post('cms/categories')
  @CmsAccess()
  @ApiTags('Article taxonomy')
  @ApiOperation({ summary: 'Create an article category' })
  @ApiDataResponse(201, TaxonomyResponseDto)
  @ApiErrorResponse(400, {
    cases: { validation: validationExample({ name: ['REQUIRED'] }) },
  })
  @ApiErrorResponse(409, {
    cases: {
      conflict: {
        code: 'CATEGORY_CONFLICT',
        message: 'Category already exists',
      },
    },
  })
  createCategory(@Body() input: CreateTaxonomyDto) {
    return this.articles.createCategory(input);
  }

  @Put('cms/categories/:id')
  @CmsAccess()
  @ApiTags('Article taxonomy')
  @ApiOperation({
    summary:
      'Rename an article category; the slug is regenerated from the new name',
  })
  @ApiDataResponse(200, TaxonomyResponseDto)
  @ApiErrorResponse(400, {
    cases: {
      invalidId: invalidUuidExample,
      validation: validationExample({ name: ['REQUIRED'] }),
    },
  })
  @ApiErrorResponse(404, {
    cases: { notFound: notFoundExample('Category not found') },
  })
  @ApiErrorResponse(409, {
    cases: {
      conflict: {
        code: 'CATEGORY_CONFLICT',
        message: 'Category already exists',
      },
    },
  })
  updateCategory(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: UpdateTaxonomyDto,
  ) {
    return this.articles.updateCategory(id, input);
  }

  @Delete('cms/categories/:id')
  @CmsAccess()
  @ApiTags('Article taxonomy')
  @ApiOperation({
    summary: 'Delete an article category that is not used by any article',
  })
  @ApiNoContentResponse()
  @ApiErrorResponse(404, {
    cases: { notFound: notFoundExample('Category not found') },
  })
  @ApiErrorResponse(409, {
    cases: {
      conflict: {
        code: 'CATEGORY_IN_USE',
        message: 'Category is still used by one or more articles',
      },
    },
  })
  @HttpCode(HttpStatus.NO_CONTENT)
  deleteCategory(@Param('id', ParseUUIDPipe) id: string) {
    return this.articles.deleteCategory(id);
  }

  @Get('cms/tags')
  @CmsAccess()
  @ApiTags('Article taxonomy')
  @ApiOperation({ summary: 'List article tags for the CMS form' })
  @ApiDataResponse(200, TaxonomyResponseDto, true)
  listTags() {
    return this.articles.listTags();
  }

  @Post('cms/tags')
  @CmsAccess()
  @ApiTags('Article taxonomy')
  @ApiOperation({ summary: 'Create an article tag' })
  @ApiDataResponse(201, TaxonomyResponseDto)
  @ApiErrorResponse(400, {
    cases: { validation: validationExample({ name: ['REQUIRED'] }) },
  })
  @ApiErrorResponse(409, {
    cases: {
      conflict: { code: 'TAG_CONFLICT', message: 'Tag already exists' },
    },
  })
  createTag(@Body() input: CreateTaxonomyDto) {
    return this.articles.createTag(input);
  }

  @Put('cms/tags/:id')
  @CmsAccess()
  @ApiTags('Article taxonomy')
  @ApiOperation({
    summary: 'Rename an article tag; the slug is regenerated from the new name',
  })
  @ApiDataResponse(200, TaxonomyResponseDto)
  @ApiErrorResponse(400, {
    cases: {
      invalidId: invalidUuidExample,
      validation: validationExample({ name: ['REQUIRED'] }),
    },
  })
  @ApiErrorResponse(404, {
    cases: { notFound: notFoundExample('Tag not found') },
  })
  @ApiErrorResponse(409, {
    cases: {
      conflict: { code: 'TAG_CONFLICT', message: 'Tag already exists' },
    },
  })
  updateTag(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: UpdateTaxonomyDto,
  ) {
    return this.articles.updateTag(id, input);
  }

  @Delete('cms/tags/:id')
  @CmsAccess()
  @ApiTags('Article taxonomy')
  @ApiOperation({
    summary: 'Delete an article tag that is not used by any article',
  })
  @ApiNoContentResponse()
  @ApiErrorResponse(404, {
    cases: { notFound: notFoundExample('Tag not found') },
  })
  @ApiErrorResponse(409, {
    cases: {
      conflict: {
        code: 'TAG_IN_USE',
        message: 'Tag is still used by one or more articles',
      },
    },
  })
  @HttpCode(HttpStatus.NO_CONTENT)
  deleteTag(@Param('id', ParseUUIDPipe) id: string) {
    return this.articles.deleteTag(id);
  }

  @Get('cms/banners')
  @CmsAccess()
  @ApiTags('Article banners')
  @ApiOperation({ summary: 'List reusable article banners' })
  @ApiDataResponse(200, ArticleBannerResponseDto, true)
  listBanners() {
    return this.articles.listBanners();
  }

  @Post('cms/banners')
  @CmsAccess()
  @ApiTags('Article banners')
  @UseInterceptors(BannerUploadInterceptor)
  @ApiConsumes('multipart/form-data')
  @ApiOperation({
    summary: 'Create an article banner and upload its image',
    description: `Omitting linkUrl or sending it blank stores null. ${bannerMultipartLimits}`,
  })
  @ApiBody({
    schema: {
      type: 'object',
      additionalProperties: false,
      required: ['title', 'description', 'image'],
      properties: bannerMultipartProperties,
    },
  })
  @ApiDataResponse(201, ArticleBannerResponseDto)
  @ApiErrorResponse(400, {
    cases: { validation: validationExample({ image: ['INVALID_IMAGE'] }) },
  })
  @ApiErrorResponse(413, {
    cases: {
      fileTooLarge: {
        code: 'PAYLOAD_TOO_LARGE',
        message: 'File too large',
        fields: { image: ['MAX_SIZE'] },
      },
    },
  })
  createBanner(
    @CurrentUser() user: AuthUser,
    @Body() input: CreateBannerDto,
    @UploadedFiles() files?: BannerFiles,
  ) {
    return this.articles.createBanner(user.id, input, files);
  }

  @Put('cms/banners/:id')
  @CmsAccess()
  @ApiTags('Article banners')
  @UseInterceptors(BannerUploadInterceptor)
  @ApiConsumes('multipart/form-data')
  @ApiOperation({
    summary: 'Update a reusable article banner',
    description: `Omitting either file retains that image. Omitted alt is retained unless removing mobile. A new mobile file requires new alt; alt alone requires an existing mobile image. Omitting linkUrl retains the saved override; sending it blank clears it. ${bannerMultipartLimits}`,
  })
  @ApiBody({
    schema: {
      type: 'object',
      additionalProperties: false,
      required: ['title', 'description'],
      properties: {
        ...bannerMultipartProperties,
        removeMobileImage: {
          type: 'boolean',
          description:
            'Send literal true or false. True clears both mobile fields and cannot be combined with mobileImage or mobileImageAlt. False preserves normal update behavior.',
        },
      },
    },
  })
  @ApiDataResponse(200, ArticleBannerResponseDto)
  @ApiErrorResponse(400, {
    cases: {
      invalidId: invalidUuidExample,
      validation: validationExample({ image: ['INVALID_IMAGE'] }),
    },
  })
  @ApiErrorResponse(404, {
    cases: { notFound: notFoundExample('Article banner not found') },
  })
  @ApiErrorResponse(413, {
    cases: {
      fileTooLarge: {
        code: 'PAYLOAD_TOO_LARGE',
        message: 'File too large',
        fields: { image: ['MAX_SIZE'] },
      },
    },
  })
  updateBanner(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: UpdateBannerDto,
    @UploadedFiles() files?: BannerFiles,
  ) {
    return this.articles.updateBanner(user.id, id, input, files);
  }

  @Delete('cms/banners/:id')
  @CmsAccess()
  @ApiTags('Article banners')
  @ApiOperation({
    summary:
      'Delete an article banner that no article uses; both image objects are kept',
  })
  @ApiNoContentResponse()
  @ApiErrorResponse(404, {
    cases: { notFound: notFoundExample('Article banner not found') },
  })
  @ApiErrorResponse(409, {
    cases: {
      conflict: {
        code: 'BANNER_IN_USE',
        message: 'Banner is still used by one or more articles',
      },
    },
  })
  @HttpCode(HttpStatus.NO_CONTENT)
  deleteBanner(@Param('id', ParseUUIDPipe) id: string) {
    return this.articles.deleteBanner(id);
  }

  @Post('cms/articles')
  @CmsAccess()
  @ApiTags('Articles')
  @ApiOperation({ summary: 'Create and publish now or schedule a new article' })
  @ApiDataResponse(201, CreatedArticleResponseDto)
  @ApiErrorResponse(400, {
    cases: {
      validation: validationExample({ title: ['REQUIRED'] }),
      unsupportedFaqHtml: validationExample({
        'faq.items.0.answerHtml': ['UNSUPPORTED_HTML'],
      }),
    },
  })
  @ApiErrorResponse(409, {
    cases: {
      duplicateSlug: {
        code: 'ARTICLE_SLUG_CONFLICT',
        message: 'Article slug is already in use',
      },
    },
  })
  createArticle(
    @CurrentUser() user: AuthUser,
    @Body() input: PublishNewArticleDto,
  ) {
    return this.articles.createArticle(user.id, input, input.scheduledAt);
  }

  @Put('cms/articles/:id')
  @CmsAccess()
  @ApiExtraModels(CreateArticleDto)
  @ApiTags('Articles')
  @ApiOperation({
    summary:
      'Replace an article as a CMS team member (full payload; original author and published slug are preserved)',
    description:
      'Omit faq to preserve it or send null to clear it. Omit scheduledAt to keep the publication time; a future scheduledAt is only accepted before publication (409 ARTICLE_ALREADY_PUBLISHED otherwise).',
  })
  @ApiDataResponse(200, CreatedArticleResponseDto)
  @ApiErrorResponse(400, {
    cases: {
      invalidId: invalidUuidExample,
      validation: validationExample({ title: ['REQUIRED'] }),
    },
  })
  @ApiErrorResponse(404, {
    cases: { notFound: notFoundExample('Article not found') },
  })
  @ApiErrorResponse(409, {
    cases: {
      duplicateSlug: {
        code: 'ARTICLE_SLUG_CONFLICT',
        message: 'Article slug is already in use',
      },
      immutableSlug: {
        code: 'ARTICLE_SLUG_IMMUTABLE',
        message: 'A published article slug cannot be changed',
      },
    },
  })
  updateArticle(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: UpdateArticleDto,
  ) {
    return this.articles.updateArticle(user.id, id, input);
  }

  @Get('cms/articles/:id')
  @CmsAccess()
  @Header('Cache-Control', 'private, no-store')
  @ApiTags('Articles')
  @ApiOperation({
    summary:
      'Read the full detail of any scheduled or published article as a CMS team member',
  })
  @ApiDataResponse(200, CmsArticleDetailResponseDto)
  @ApiErrorResponse(400, { cases: { invalidId: invalidUuidExample } })
  @ApiErrorResponse(404, {
    cases: { notFound: notFoundExample('Article not found') },
  })
  getCmsArticle(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.articles.getCmsArticle(user.id, id);
  }

  @Get('cms/articles')
  @CmsAccess()
  @Header('Cache-Control', 'private, no-store')
  @ApiTags('Articles')
  @ApiOperation({
    summary:
      "List all authors' published articles, scheduled articles and drafts for the CMS team",
    description:
      'Search title or tag name literally, ignoring case. Category, tag and author slug filters combine with AND. Ordered by updatedAt DESC, id DESC, status DESC. Statistics use the same filters as items; all reads use one database snapshot.',
  })
  @ApiDataResponse(200, CmsArticleListResponseDto)
  @ApiErrorResponse(400, {
    cases: { validation: validationExample({ page: ['MIN_VALUE'] }) },
  })
  listCmsArticles(
    @CurrentUser() user: AuthUser,
    @Query() query: ArticleQueryDto,
  ) {
    return this.cms.list(user.id, query);
  }

  @Delete('cms/articles/:id')
  @CmsAccess()
  @ApiTags('Articles')
  @ApiOperation({
    summary:
      'Delete any article as a CMS team member; uploaded media files are kept',
    description:
      'An article referenced by glossary entries cannot be deleted (409 ARTICLE_USED_BY_GLOSSARY). Detach or move their target, or delete those entries first.',
  })
  @ApiNoContentResponse()
  @ApiErrorResponse(404, {
    cases: { notFound: notFoundExample('Article not found') },
  })
  @ApiErrorResponse(409, {
    description: 'ARTICLE_USED_BY_GLOSSARY',
    cases: {
      conflict: {
        code: 'ARTICLE_USED_BY_GLOSSARY',
        message:
          'Move or delete glossary entries referencing this article before deleting it',
      },
    },
  })
  @HttpCode(HttpStatus.NO_CONTENT)
  deleteArticle(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.articles.deleteArticle(user.id, id);
  }

  @Post('cms/article-drafts')
  @CmsAccess()
  @ApiTags('Article drafts')
  @ApiOperation({
    summary:
      'Create a new article draft. Every field is optional; nothing is written to the published articles table',
  })
  @ApiDataResponse(201, ArticleDraftResponseDto)
  @ApiErrorResponse(400, {
    cases: { validation: validationExample({ title: ['INVALID_TYPE'] }) },
  })
  createDraft(
    @CurrentUser() user: AuthUser,
    @Body() input: SaveArticleDraftDto,
  ) {
    return this.drafts.createDraft(user.id, input);
  }

  @Get('cms/article-drafts')
  @CmsAccess()
  @Header('Cache-Control', 'private, no-store')
  @ApiTags('Article drafts')
  @ApiOperation({
    summary:
      'List all team drafts, most recently edited first (without payload)',
  })
  @ApiDataResponse(200, ArticleDraftSummaryResponseDto, true)
  listDrafts(@CurrentUser() user: AuthUser) {
    return this.drafts.listDrafts(user.id);
  }

  @Get('cms/article-drafts/:id')
  @CmsAccess()
  @Header('Cache-Control', 'private, no-store')
  @ApiTags('Article drafts')
  @ApiOperation({ summary: 'Open any team draft with its full payload' })
  @ApiDataResponse(200, ArticleDraftResponseDto)
  @ApiErrorResponse(404, {
    cases: { notFound: notFoundExample('Draft not found') },
  })
  getDraft(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.drafts.getDraft(user.id, id);
  }

  @Put('cms/article-drafts/:id')
  @CmsAccess()
  @ApiTags('Article drafts')
  @ApiOperation({
    summary:
      'Save a draft (full replace, also used for autosave). Send the last known version; a stale version returns 409',
    description:
      'Omitting faq preserves the saved section. Null records explicit removal on publish.',
  })
  @ApiDataResponse(200, ArticleDraftResponseDto)
  @ApiErrorResponse(400, { cases: { invalidId: invalidUuidExample } })
  @ApiErrorResponse(404, {
    cases: { notFound: notFoundExample('Draft not found') },
  })
  @ApiErrorResponse(409, {
    cases: {
      conflict: {
        code: 'ARTICLE_DRAFT_VERSION_CONFLICT',
        message: 'Draft has been changed since you last loaded it',
      },
    },
  })
  updateDraft(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: UpdateArticleDraftDto,
  ) {
    return this.drafts.updateDraft(user.id, id, input);
  }

  @Delete('cms/article-drafts/:id')
  @CmsAccess()
  @ApiTags('Article drafts')
  @ApiOperation({ summary: 'Delete a draft; uploaded media files are kept' })
  @ApiNoContentResponse()
  @ApiErrorResponse(404, {
    cases: { notFound: notFoundExample('Draft not found') },
  })
  @HttpCode(HttpStatus.NO_CONTENT)
  deleteDraft(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.drafts.deleteDraft(user.id, id);
  }

  @Post('cms/article-drafts/:id/publish')
  @CmsAccess()
  @ApiTags('Article drafts')
  @ApiOperation({
    summary:
      'Publish or schedule a new article, or publish a revision immediately. Validate and remove the draft atomically with the article write.',
    description:
      'The saved FAQ is validated using the article FAQ schema. A revision with no saved faq key preserves the live FAQ; an explicit null removes it.',
  })
  @ApiDataResponse(200, CreatedArticleResponseDto)
  @ApiErrorResponse(400, { cases: { invalidId: invalidUuidExample } })
  @ApiErrorResponse(404, {
    cases: { notFound: notFoundExample('Draft not found') },
  })
  @ApiErrorResponse(409, {
    cases: {
      duplicateSlug: {
        code: 'ARTICLE_SLUG_CONFLICT',
        message: 'Article slug is already in use',
      },
      revisionChanged: {
        code: 'ARTICLE_REVISION_CONFLICT',
        message:
          'The published article has changed; create a new revision draft before publishing',
      },
      authorRequired: {
        code: 'AUTHOR_PROFILE_REQUIRED',
        message: 'Set up the author profile before publishing an article',
      },
    },
  })
  @HttpCode(HttpStatus.OK)
  publishDraft(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: PublishArticleDraftDto,
  ) {
    return this.drafts.publishDraft(user.id, id, input);
  }

  @Post('cms/articles/:id/draft')
  @CmsAccess()
  @ApiTags('Article drafts')
  @ApiOperation({
    summary:
      'Start or continue a shared revision draft while preserving the article author. The live article is untouched until the draft is published',
  })
  @ApiDataResponse(200, ArticleDraftResponseDto)
  @ApiErrorResponse(404, {
    cases: { notFound: notFoundExample('Article not found') },
  })
  @HttpCode(HttpStatus.OK)
  createDraftFromArticle(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.drafts.createDraftFromArticle(user.id, id);
  }
}
