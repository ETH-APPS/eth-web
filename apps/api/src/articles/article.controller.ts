import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBadRequestResponse,
  ApiBody,
  ApiConflictResponse,
  ApiConsumes,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOperation,
  ApiPayloadTooLargeResponse,
  ApiTags,
} from '@nestjs/swagger';
import type { AuthUser } from '../auth/auth-user.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { MediaKind } from '../generated/prisma/client.js';
import { ApiErrorResponseDto } from '../openapi/api-error-response.dto.js';
import { ApiDataResponse } from '../openapi/api-data-response.decorator.js';
import { ArticleService } from './article.service.js';
import { CmsAccess } from './cms-access.decorator.js';
import { ArticleAssetUploadDto } from './dto/article-asset-upload.dto.js';
import {
  ArticleHomepageQueryDto,
  ArticleQueryDto,
} from './dto/article-query.dto.js';
import { CreateArticleDto } from './dto/create-article.dto.js';
import { CreateBannerDto } from './dto/create-banner.dto.js';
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

const uploadOptions = { limits: { fileSize: 5 * 1024 * 1024, files: 1 } };

@Controller()
export class ArticleController {
  constructor(private readonly articles: ArticleService) {}

  @Get('article-homepage')
  @ApiTags('Articles')
  @ApiOperation({
    summary: 'Read article homepage sections',
    description:
      'Published articles only, ordered by publishedAt DESC then id DESC. Returns hero, popular (latest fallback), nonempty CMS category sections, and all articles in one snapshot. Page and limit apply only to allArticles. Use GET /articles for search and filters or subsequent category pages.',
  })
  @ApiDataResponse(200, ArticleHomepageResponseDto)
  @ApiBadRequestResponse({ type: ApiErrorResponseDto })
  homepage(@Query() query: ArticleHomepageQueryDto) {
    return this.articles.getHomepage(query);
  }

  @Get('articles')
  @ApiTags('Articles')
  @ApiOperation({ summary: 'List published articles' })
  @ApiDataResponse(200, ArticleListResponseDto)
  @ApiBadRequestResponse({ type: ApiErrorResponseDto })
  list(@Query() query: ArticleQueryDto) {
    return this.articles.listPublishedArticles(query);
  }

  @Get('articles/:slug')
  @ApiTags('Articles')
  @ApiOperation({ summary: 'Read a published article by slug' })
  @ApiDataResponse(200, ArticleDetailResponseDto)
  @ApiNotFoundResponse({ type: ApiErrorResponseDto })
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
  @ApiBadRequestResponse({ type: ApiErrorResponseDto })
  @ApiPayloadTooLargeResponse({ type: ApiErrorResponseDto })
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
  @ApiBadRequestResponse({ type: ApiErrorResponseDto })
  @ApiConflictResponse({ type: ApiErrorResponseDto })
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
  @ApiBadRequestResponse({ type: ApiErrorResponseDto })
  @ApiNotFoundResponse({ type: ApiErrorResponseDto })
  @ApiConflictResponse({ type: ApiErrorResponseDto })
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
  @ApiNotFoundResponse({ type: ApiErrorResponseDto })
  @ApiConflictResponse({ type: ApiErrorResponseDto })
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
  @ApiBadRequestResponse({ type: ApiErrorResponseDto })
  @ApiConflictResponse({ type: ApiErrorResponseDto })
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
  @ApiBadRequestResponse({ type: ApiErrorResponseDto })
  @ApiNotFoundResponse({ type: ApiErrorResponseDto })
  @ApiConflictResponse({ type: ApiErrorResponseDto })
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
  @ApiNotFoundResponse({ type: ApiErrorResponseDto })
  @ApiConflictResponse({ type: ApiErrorResponseDto })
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
  @UseInterceptors(FileInterceptor('image', uploadOptions))
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Create an article banner and upload its image' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['title', 'description', 'image'],
      properties: {
        title: { type: 'string', maxLength: 180 },
        description: { type: 'string', maxLength: 1000 },
        image: { type: 'string', format: 'binary' },
      },
    },
  })
  @ApiDataResponse(201, ArticleBannerResponseDto)
  @ApiBadRequestResponse({ type: ApiErrorResponseDto })
  @ApiPayloadTooLargeResponse({ type: ApiErrorResponseDto })
  createBanner(
    @CurrentUser() user: AuthUser,
    @Body() input: CreateBannerDto,
    @UploadedFile() image?: Express.Multer.File,
  ) {
    return this.articles.createBanner(user.id, input, image);
  }

  @Put('cms/banners/:id')
  @CmsAccess()
  @ApiTags('Article banners')
  @UseInterceptors(FileInterceptor('image', uploadOptions))
  @ApiConsumes('multipart/form-data')
  @ApiOperation({
    summary:
      'Replace an article banner text; upload a new image only when image is sent',
  })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['title', 'description'],
      properties: {
        title: { type: 'string', maxLength: 180 },
        description: { type: 'string', maxLength: 1000 },
        image: { type: 'string', format: 'binary' },
      },
    },
  })
  @ApiDataResponse(200, ArticleBannerResponseDto)
  @ApiBadRequestResponse({ type: ApiErrorResponseDto })
  @ApiNotFoundResponse({ type: ApiErrorResponseDto })
  @ApiPayloadTooLargeResponse({ type: ApiErrorResponseDto })
  updateBanner(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: CreateBannerDto,
    @UploadedFile() image?: Express.Multer.File,
  ) {
    return this.articles.updateBanner(user.id, id, input, image);
  }

  @Delete('cms/banners/:id')
  @CmsAccess()
  @ApiTags('Article banners')
  @ApiOperation({
    summary:
      'Delete an article banner that no article uses; its image object is kept',
  })
  @ApiNoContentResponse()
  @ApiNotFoundResponse({ type: ApiErrorResponseDto })
  @ApiConflictResponse({ type: ApiErrorResponseDto })
  @HttpCode(HttpStatus.NO_CONTENT)
  deleteBanner(@Param('id', ParseUUIDPipe) id: string) {
    return this.articles.deleteBanner(id);
  }

  @Post('cms/articles')
  @CmsAccess()
  @ApiTags('Articles')
  @ApiOperation({ summary: 'Create and immediately publish an article' })
  @ApiDataResponse(201, CreatedArticleResponseDto)
  @ApiBadRequestResponse({ type: ApiErrorResponseDto })
  @ApiConflictResponse({ type: ApiErrorResponseDto })
  createArticle(
    @CurrentUser() user: AuthUser,
    @Body() input: CreateArticleDto,
  ) {
    return this.articles.createArticle(user.id, input);
  }

  @Put('cms/articles/:id')
  @CmsAccess()
  @ApiTags('Articles')
  @ApiOperation({
    summary:
      'Replace an article you authored (full payload, same rules as create)',
  })
  @ApiDataResponse(200, CreatedArticleResponseDto)
  @ApiBadRequestResponse({ type: ApiErrorResponseDto })
  @ApiNotFoundResponse({ type: ApiErrorResponseDto })
  @ApiConflictResponse({ type: ApiErrorResponseDto })
  updateArticle(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: CreateArticleDto,
  ) {
    return this.articles.updateArticle(user.id, id, input);
  }

  @Delete('cms/articles/:id')
  @CmsAccess()
  @ApiTags('Articles')
  @ApiOperation({
    summary: 'Delete an article you authored; uploaded media files are kept',
  })
  @ApiNoContentResponse()
  @ApiNotFoundResponse({ type: ApiErrorResponseDto })
  @HttpCode(HttpStatus.NO_CONTENT)
  deleteArticle(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.articles.deleteArticle(user.id, id);
  }
}