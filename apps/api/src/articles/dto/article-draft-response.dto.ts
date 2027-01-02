import { ApiExtraModels, ApiProperty, getSchemaPath } from '@nestjs/swagger';
import { DraftFaqDto, nullableFaqSchema } from './article-faq.dto.js';
import { ArticleBannerResponseDto } from './article-response.dto.js';

export class ArticleDraftSummaryResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({
    format: 'uuid',
    description:
      'Original author, preserved when another CMS team member edits or publishes.',
  })
  authorId!: string;

  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description:
      'Terisi kalau draft ini revisi dari artikel yang sudah publish; null kalau artikel baru',
  })
  articleId!: string | null;

  @ApiProperty({ type: String, nullable: true })
  title!: string | null;

  @ApiProperty({ minimum: 1 })
  version!: number;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt!: Date;

  @ApiProperty({ type: String, format: 'date-time' })
  updatedAt!: Date;
}

@ApiExtraModels(DraftFaqDto, ArticleBannerResponseDto)
export class ArticleDraftResponseDto extends ArticleDraftSummaryResponseDto {
  @ApiProperty({
    type: 'object',
    additionalProperties: true,
    properties: {
      banner: {
        allOf: [{ $ref: getSchemaPath(ArticleBannerResponseDto) }],
        description:
          'Enriched on draft detail from bannerId; not stored in the draft payload.',
      },
      faq: {
        ...nullableFaqSchema(DraftFaqDto),
        description:
          'Optional raw editor data. Null is an explicit removal intent.',
      },
    },
    description:
      'Isi form draft (key sama dengan CreateArticleDto, semua boleh kosong). Gambar direferensikan lewat coverMediaId dan data-media-id di bodyHtml',
  })
  payload!: Record<string, unknown>;
}
