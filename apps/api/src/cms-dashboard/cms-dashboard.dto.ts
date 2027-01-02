import { ApiProperty, ApiPropertyOptional, PickType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, Max, Min } from 'class-validator';
import { ArticleHomepageQueryDto } from '../articles/dto/article-query.dto.js';
import {
  ArticlePaginationResponseDto,
  MediaAssetResponseDto,
  TaxonomyResponseDto,
} from '../articles/dto/article-response.dto.js';

export class CmsDashboardQueryDto {
  @ApiPropertyOptional({ default: 5, minimum: 1, maximum: 20 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(20)
  recentArticlesLimit = 5;

  @ApiPropertyOptional({ default: 5, minimum: 1, maximum: 20 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(20)
  categoriesLimit = 5;

  @ApiPropertyOptional({ default: 7, minimum: 1, maximum: 20 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(20)
  tagsLimit = 7;

  @ApiPropertyOptional({ default: 5, minimum: 1, maximum: 20 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(20)
  changesLimit = 5;
}

export class CmsDashboardPageQueryDto extends ArticleHomepageQueryDto {}

export class CmsDashboardAuthorDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  name!: string;
}

export class CmsDashboardArticleDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ enum: ['ARTICLE', 'DRAFT'] })
  kind!: 'ARTICLE' | 'DRAFT';

  @ApiProperty({ enum: ['PUBLISHED', 'SCHEDULED', 'DRAFT'] })
  status!: 'PUBLISHED' | 'SCHEDULED' | 'DRAFT';

  @ApiProperty({ type: String, nullable: true })
  title!: string | null;

  @ApiProperty({ type: String, nullable: true })
  slug!: string | null;

  @ApiProperty({ type: String, nullable: true })
  metaDescription!: string | null;

  @ApiProperty({ type: () => MediaAssetResponseDto, nullable: true })
  cover!: MediaAssetResponseDto | null;

  @ApiProperty()
  coverImageAlt!: string;

  @ApiProperty({ type: () => TaxonomyResponseDto, nullable: true })
  category!: TaxonomyResponseDto | null;

  @ApiProperty({ type: () => CmsDashboardAuthorDto })
  author!: CmsDashboardAuthorDto;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  publishedAt!: string | null;

  @ApiProperty({ format: 'date-time' })
  updatedAt!: string;

  @ApiProperty({
    description:
      'An existing article has a working revision draft; it is not counted twice.',
  })
  hasRevisionDraft!: boolean;

  @ApiProperty({
    description:
      'All CMS_ACCESS members may collaborate on this resource, regardless of author.',
  })
  canEdit!: boolean;

  @ApiProperty()
  canDelete!: boolean;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'Public web path for published articles; null for scheduled articles and drafts.',
  })
  publicPath!: string | null;
}

export class CmsDashboardArticleListDto {
  @ApiProperty({ type: () => CmsDashboardArticleDto, isArray: true })
  items!: CmsDashboardArticleDto[];

  @ApiProperty({ type: () => ArticlePaginationResponseDto })
  pagination!: ArticlePaginationResponseDto;
}

export class CmsDashboardCategoryDto extends TaxonomyResponseDto {
  @ApiProperty({
    minimum: 0,
    description:
      'Published + scheduled articles + new drafts, across all authors; revision drafts are excluded.',
  })
  articleCount!: number;
}

export class CmsDashboardCategoriesDto {
  @ApiProperty({ type: () => CmsDashboardCategoryDto, isArray: true })
  items!: CmsDashboardCategoryDto[];

  @ApiProperty({ minimum: 0 })
  total!: number;

  @ApiProperty({ minimum: 0 })
  remaining!: number;
}

export class CmsDashboardTagsDto extends PickType(CmsDashboardCategoriesDto, [
  'total',
  'remaining',
] as const) {
  @ApiProperty({ type: () => TaxonomyResponseDto, isArray: true })
  items!: TaxonomyResponseDto[];
}

export class CmsDashboardTotalsDto {
  @ApiProperty({
    minimum: 0,
    description:
      'Published + scheduled articles + new drafts; excludes revision copies.',
  })
  articles!: number;

  @ApiProperty({
    minimum: 0,
    description:
      'Reusable article banners only, excluding global sidebar CTA settings.',
  })
  banners!: number;

  @ApiProperty({ minimum: 0 })
  categories!: number;

  @ApiProperty({ minimum: 0 })
  tags!: number;
}

export class CmsDashboardArticleStatusesDto {
  @ApiProperty({ minimum: 0 })
  published!: number;

  @ApiProperty({ minimum: 0 })
  scheduled!: number;

  @ApiProperty({
    minimum: 0,
    description: 'New drafts, without a parent article.',
  })
  drafts!: number;

  @ApiProperty({
    minimum: 0,
    description:
      'Working copies of existing articles; excluded from total articles.',
  })
  revisionDrafts!: number;
}

export class CmsDashboardChangeDto {
  @ApiProperty({
    description:
      'Stable resourceType:resourceId identity, not a historical event ID.',
  })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  resourceId!: string;

  @ApiProperty({ enum: ['ARTICLE', 'DRAFT', 'BANNER', 'CATEGORY', 'TAG'] })
  resourceType!: 'ARTICLE' | 'DRAFT' | 'BANNER' | 'CATEGORY' | 'TAG';

  @ApiProperty({ enum: ['CREATED', 'UPDATED', 'PUBLISHED', 'SAVED'] })
  changeType!: 'CREATED' | 'UPDATED' | 'PUBLISHED' | 'SAVED';

  @ApiProperty({ type: String, nullable: true })
  title!: string | null;

  @ApiProperty({ format: 'date-time' })
  occurredAt!: string;

  @ApiProperty()
  canEdit!: boolean;
}

export class CmsDashboardChangeListDto {
  @ApiProperty({
    enum: ['LATEST_STATE'],
    description:
      'Latest timestamp per existing resource. No permanent history, deleted resources, or inferred actors.',
  })
  mode!: 'LATEST_STATE';

  @ApiProperty({ type: () => CmsDashboardChangeDto, isArray: true })
  items!: CmsDashboardChangeDto[];

  @ApiProperty({ type: () => ArticlePaginationResponseDto })
  pagination!: ArticlePaginationResponseDto;
}

export class CmsDashboardResponseDto {
  @ApiProperty({ format: 'date-time' })
  asOf!: string;

  @ApiProperty({ enum: ['ALL_AUTHORS'] })
  scope!: 'ALL_AUTHORS';

  @ApiProperty({ type: () => CmsDashboardTotalsDto })
  totals!: CmsDashboardTotalsDto;

  @ApiProperty({ type: () => CmsDashboardArticleStatusesDto })
  articleStatuses!: CmsDashboardArticleStatusesDto;

  @ApiProperty({ type: () => CmsDashboardArticleListDto })
  recentArticles!: CmsDashboardArticleListDto;

  @ApiProperty({ type: () => CmsDashboardCategoriesDto })
  categories!: CmsDashboardCategoriesDto;

  @ApiProperty({ type: () => CmsDashboardTagsDto })
  tags!: CmsDashboardTagsDto;

  @ApiProperty({ type: () => CmsDashboardChangeListDto })
  recentChanges!: CmsDashboardChangeListDto;
}
