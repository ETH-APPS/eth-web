import { ApiExtraModels, ApiProperty, PickType } from '@nestjs/swagger';
import { MediaKind } from '../../generated/prisma/client.js';
import { ArticleFaqResponseDto, nullableFaqSchema } from './article-faq.dto.js';

export class MediaAssetResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ enum: MediaKind, enumName: 'MediaKind' })
  kind!: MediaKind;

  @ApiProperty({ format: 'uri' })
  url!: string;

  @ApiProperty({ example: 'image/webp' })
  mimeType!: string;

  @ApiProperty({ example: 123456 })
  sizeBytes!: number;

  @ApiProperty({ example: 1600 })
  width!: number;

  @ApiProperty({ example: 900 })
  height!: number;
}

export class TaxonomyResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty()
  slug!: string;
}

export class ArticleBannerResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  title!: string;

  @ApiProperty()
  description!: string;

  @ApiProperty()
  isDefault!: boolean;

  @ApiProperty({ type: () => MediaAssetResponseDto })
  image!: MediaAssetResponseDto;

  @ApiProperty({ type: () => MediaAssetResponseDto, nullable: true })
  mobileImage!: MediaAssetResponseDto | null;

  @ApiProperty({ type: String, maxLength: 300, nullable: true })
  mobileImageAlt!: string | null;

  @ApiProperty({
    type: String,
    maxLength: 2048,
    nullable: true,
    description: 'CTA destination override; null uses the frontend default.',
  })
  linkUrl!: string | null;
}

export class ArticleAuthorResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty()
  slug!: string;

  @ApiProperty({ type: String, format: 'uri', nullable: true })
  avatarUrl!: string | null;

  @ApiProperty()
  jobTitle!: string;

  @ApiProperty()
  bio!: string;

  @ApiProperty({ format: 'uri' })
  linkedinUrl!: string;
}

@ApiExtraModels(ArticleFaqResponseDto)
export class CreatedArticleResponseDto {
  @ApiProperty({
    ...nullableFaqSchema(ArticleFaqResponseDto),
    description: 'Sanitized FAQ, or null when the article has no FAQ.',
  })
  faq!: ArticleFaqResponseDto | null;

  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  slug!: string;

  @ApiProperty()
  title!: string;

  @ApiProperty()
  metaDescription!: string;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'SEO title override; use title when null',
  })
  seoTitle!: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'SEO description override; use metaDescription when null',
  })
  seoDescription!: string | null;

  @ApiProperty({
    type: [String],
    description: 'SEO keywords, separate from article tags',
  })
  seoKeywords!: string[];

  @ApiProperty({ format: 'date-time' })
  publishedAt!: string;

  @ApiProperty({ type: () => MediaAssetResponseDto })
  cover!: MediaAssetResponseDto;

  @ApiProperty()
  coverImageAlt!: string;

  @ApiProperty({ type: [String] })
  keyPoints!: string[];

  @ApiProperty({ type: () => TaxonomyResponseDto })
  category!: TaxonomyResponseDto;

  @ApiProperty({ type: () => TaxonomyResponseDto, isArray: true })
  tags!: TaxonomyResponseDto[];

  @ApiProperty({ type: () => ArticleBannerResponseDto })
  banner!: ArticleBannerResponseDto;

  @ApiProperty({ type: () => ArticleAuthorResponseDto })
  author!: ArticleAuthorResponseDto;
}

export class ArticleCardAuthorResponseDto extends PickType(
  ArticleAuthorResponseDto,
  ['id', 'name', 'slug'] as const,
) {}

export class ArticleCardResponseDto extends PickType(
  CreatedArticleResponseDto,
  [
    'id',
    'slug',
    'title',
    'metaDescription',
    'publishedAt',
    'cover',
    'coverImageAlt',
    'category',
    'tags',
  ] as const,
) {
  @ApiProperty({
    format: 'date-time',
    description:
      'Last content change; category, tag, banner and scheduling-only updates preserve this value',
  })
  updatedAt!: string;

  @ApiProperty({ type: () => ArticleCardAuthorResponseDto })
  author!: ArticleCardAuthorResponseDto;
}

export class ArticlePaginationResponseDto {
  @ApiProperty({ minimum: 1, example: 1 })
  page!: number;

  @ApiProperty({ minimum: 1, maximum: 100, example: 12 })
  limit!: number;

  @ApiProperty({ minimum: 0, example: 20 })
  total!: number;

  @ApiProperty({ minimum: 0, example: 2 })
  totalPages!: number;
}

export class ArticleListResponseDto {
  @ApiProperty({ type: () => ArticleCardResponseDto, isArray: true })
  items!: ArticleCardResponseDto[];

  @ApiProperty({ type: () => ArticlePaginationResponseDto })
  pagination!: ArticlePaginationResponseDto;
}

export class ArticleCategorySectionResponseDto extends ArticleListResponseDto {
  @ApiProperty({ type: () => TaxonomyResponseDto })
  category!: TaxonomyResponseDto;
}

export class ArticleHomepageResponseDto {
  @ApiProperty({
    type: () => ArticleCardResponseDto,
    isArray: true,
    description: 'Up to 3 latest published articles for the hero carousel',
  })
  featured!: ArticleCardResponseDto[];

  @ApiProperty({
    type: () => ArticleCardResponseDto,
    isArray: true,
    description:
      'Up to 5 latest published articles, matching the current popular carousel. No readership ranking is available yet.',
  })
  popular!: ArticleCardResponseDto[];

  @ApiProperty({
    type: () => ArticleCategorySectionResponseDto,
    isArray: true,
    description:
      'Nonempty CMS categories ordered by name then ID, each with up to 6 latest published articles and pagination totals',
  })
  categories!: ArticleCategorySectionResponseDto[];

  @ApiProperty({
    type: () => ArticleListResponseDto,
    description: 'All published articles; page and limit apply only here',
  })
  allArticles!: ArticleListResponseDto;
}

export class ArticleDetailResponseDto extends CreatedArticleResponseDto {
  @ApiProperty({
    description:
      'Sanitized semantic HTML, including body images, text alignment, and links with target="_blank" and the selected noopener, noreferrer, nofollow and sponsored rel tokens. An explicit rel="" preserves a choice with no tokens.',
  })
  bodyHtml!: string;

  @ApiProperty({
    format: 'date-time',
    description:
      'Last content change; category, tag, banner and scheduling-only updates preserve this value',
  })
  updatedAt!: string;
}
