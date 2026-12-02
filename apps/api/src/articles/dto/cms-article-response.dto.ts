import {
  ApiExtraModels,
  ApiProperty,
  PickType,
  getSchemaPath,
} from '@nestjs/swagger';
import { ArticleDraftSummaryResponseDto } from './article-draft-response.dto.js';
import {
  ArticleBannerResponseDto,
  ArticleCardAuthorResponseDto,
  ArticleCardResponseDto,
  ArticlePaginationResponseDto,
  MediaAssetResponseDto,
  TaxonomyResponseDto,
} from './article-response.dto.js';

export class CmsPublishedArticleResponseDto extends ArticleCardResponseDto {
  @ApiProperty({ enum: ['PUBLISHED'] })
  status!: 'PUBLISHED';
}

export class CmsDraftCardResponseDto extends ArticleDraftSummaryResponseDto {
  @ApiProperty({ enum: ['DRAFT'] })
  status!: 'DRAFT';

  @ApiProperty()
  slug!: string;

  @ApiProperty({ type: String, nullable: true, enum: [null] })
  publishedAt!: null;

  @ApiProperty({ type: () => MediaAssetResponseDto, nullable: true })
  cover!: MediaAssetResponseDto | null;

  @ApiProperty()
  coverImageAlt!: string;

  @ApiProperty({ type: () => TaxonomyResponseDto, nullable: true })
  category!: TaxonomyResponseDto | null;

  @ApiProperty({ type: () => TaxonomyResponseDto, isArray: true })
  tags!: TaxonomyResponseDto[];

  @ApiProperty({ type: () => ArticleBannerResponseDto, nullable: true })
  banner!: ArticleBannerResponseDto | null;

  @ApiProperty({ type: () => ArticleCardAuthorResponseDto })
  author!: ArticleCardAuthorResponseDto;
}

export class CmsCategoryStatsResponseDto extends PickType(TaxonomyResponseDto, [
  'id',
  'name',
] as const) {
  @ApiProperty({ minimum: 0 })
  published!: number;

  @ApiProperty({ minimum: 0 })
  drafts!: number;
}

export class CmsArticleStatsResponseDto {
  @ApiProperty({ minimum: 0 })
  draft!: number;

  @ApiProperty({ minimum: 0 })
  published!: number;

  @ApiProperty({ type: () => CmsCategoryStatsResponseDto, isArray: true })
  categories!: CmsCategoryStatsResponseDto[];
}

@ApiExtraModels(CmsPublishedArticleResponseDto, CmsDraftCardResponseDto)
export class CmsArticleListResponseDto {
  @ApiProperty({
    type: 'array',
    items: {
      oneOf: [
        { $ref: getSchemaPath(CmsPublishedArticleResponseDto) },
        { $ref: getSchemaPath(CmsDraftCardResponseDto) },
      ],
    },
  })
  items!: Array<CmsPublishedArticleResponseDto | CmsDraftCardResponseDto>;

  @ApiProperty({ type: () => ArticlePaginationResponseDto })
  pagination!: ArticlePaginationResponseDto;

  @ApiProperty({ type: () => CmsArticleStatsResponseDto })
  stats!: CmsArticleStatsResponseDto;
}
