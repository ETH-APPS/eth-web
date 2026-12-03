import {
  ApiExtraModels,
  ApiProperty,
  ApiPropertyOptional,
} from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Min,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { DraftFaqDto, nullableFaqSchema } from './article-faq.dto.js';

export const articleDraftFields = [
  'title',
  'slug',
  'metaDescription',
  'seoTitle',
  'seoDescription',
  'seoKeywords',
  'coverMediaId',
  'coverImageAlt',
  'bodyHtml',
  'keyPoints',
  'categoryId',
  'tagIds',
  'bannerId',
] as const;

@ApiExtraModels(DraftFaqDto)
export class SaveArticleDraftDto {
  @ApiPropertyOptional({
    ...nullableFaqSchema(DraftFaqDto),
    description:
      'May be incomplete and contain raw, untrusted HTML. Omit to preserve on update; send null to remove FAQ on publish, or an object to replace the entire draft FAQ.',
  })
  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => DraftFaqDto)
  faq?: DraftFaqDto | null;

  @ApiPropertyOptional({ maxLength: 180, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(180)
  title?: string | null;

  @ApiPropertyOptional({
    example: 'mengenal-cargo-manifest',
    maxLength: 180,
    nullable: true,
    description:
      'Boleh kosong di draft. Kalau terisi harus berformat slug; keunikan baru dicek saat publish',
  })
  @IsOptional()
  @IsString()
  @MaxLength(180)
  @Matches(/^(?:[a-z0-9]+(?:-[a-z0-9]+)*)?$/)
  slug?: string | null;

  @ApiPropertyOptional({ maxLength: 320, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(320)
  metaDescription?: string | null;

  @ApiPropertyOptional({ maxLength: 180, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(180)
  seoTitle?: string | null;

  @ApiPropertyOptional({ maxLength: 320, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(320)
  seoDescription?: string | null;

  @ApiPropertyOptional({
    type: [String],
    maxItems: 20,
    nullable: true,
    description: 'SEO keywords; separate from article tags',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  @MaxLength(100, { each: true })
  seoKeywords?: string[] | null;

  @ApiPropertyOptional({
    format: 'uuid',
    nullable: true,
    description:
      'MediaAsset (kind ARTICLE_COVER) hasil POST cms/articles/assets',
  })
  @IsOptional()
  @IsUUID('4')
  coverMediaId?: string | null;

  @ApiPropertyOptional({ maxLength: 300, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  coverImageAlt?: string | null;

  @ApiPropertyOptional({
    maxLength: 500000,
    nullable: true,
    description:
      'HTML mentah dari editor, belum disanitasi. Sanitasi dan validasi gambar (data-media-id) baru jalan saat publish',
  })
  @IsOptional()
  @IsString()
  @MaxLength(500000)
  bodyHtml?: string | null;

  @ApiPropertyOptional({ type: [String], nullable: true })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  @MaxLength(500, { each: true })
  keyPoints?: string[] | null;

  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  @IsOptional()
  @IsUUID('4')
  categoryId?: string | null;

  @ApiPropertyOptional({ type: [String], format: 'uuid', nullable: true })
  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsUUID('4', { each: true })
  tagIds?: string[] | null;

  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  @IsOptional()
  @IsUUID('4')
  bannerId?: string | null;
}

export class UpdateArticleDraftDto extends SaveArticleDraftDto {
  @ApiProperty({
    minimum: 1,
    description:
      'Version terakhir yang diterima client. Kalau sudah berubah (mis. disimpan dari tab lain) server membalas 409',
  })
  @IsInt()
  @Min(1)
  version!: number;
}
