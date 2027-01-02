import {
  ApiExtraModels,
  ApiProperty,
  ApiPropertyOptional,
  IntersectionType,
} from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { ArticleFaqDto, nullableFaqSchema } from './article-faq.dto.js';
import { ArticleScheduleDto } from './article-schedule.dto.js';

@ApiExtraModels(ArticleFaqDto)
export class CreateArticleDto {
  @ApiPropertyOptional({
    ...nullableFaqSchema(ArticleFaqDto),
    description:
      'Omit on create for no FAQ, or on update to preserve it. Send null to clear it, or an object to replace the entire FAQ.',
  })
  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => ArticleFaqDto)
  faq?: ArticleFaqDto | null;

  @ApiProperty({ maxLength: 180 })
  @IsString()
  @MinLength(1)
  @MaxLength(180)
  title!: string;

  @ApiProperty({
    example: 'mengenal-cargo-manifest',
    pattern: '^[a-z0-9]+(?:-[a-z0-9]+)*$',
    maxLength: 180,
  })
  @IsString()
  @MinLength(1)
  @MaxLength(180)
  @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
  slug!: string;

  @ApiProperty({ maxLength: 320 })
  @IsString()
  @MinLength(1)
  @MaxLength(320)
  metaDescription!: string;

  @ApiPropertyOptional({
    maxLength: 180,
    description: 'SEO title override; omit to use the article title',
  })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(180)
  seoTitle?: string;

  @ApiPropertyOptional({
    maxLength: 320,
    description: 'SEO description override; omit to use metaDescription',
  })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(320)
  seoDescription?: string;

  @ApiPropertyOptional({
    type: [String],
    maxItems: 20,
    description: 'SEO keywords; separate from article tags',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  @MinLength(1, { each: true })
  @MaxLength(100, { each: true })
  seoKeywords?: string[];

  @ApiProperty({ format: 'uuid' })
  @IsUUID('4')
  coverMediaId!: string;

  @ApiProperty({ maxLength: 300 })
  @IsString()
  @MinLength(1)
  @MaxLength(300)
  coverImageAlt!: string;

  @ApiProperty({
    description:
      'Restricted semantic HTML with left/center/right/justify alignment. Body links preserve selected noopener, noreferrer, nofollow and sponsored rel tokens; target is always "_blank". An omitted rel defaults to "noopener noreferrer"; rel="" explicitly clears all tokens.',
    maxLength: 500000,
  })
  @IsString()
  @MinLength(1)
  @MaxLength(500000)
  bodyHtml!: string;

  @ApiProperty({ type: [String], minItems: 1 })
  @IsArray()
  @ArrayMinSize(1)
  @IsString({ each: true })
  @MaxLength(500, { each: true })
  keyPoints!: string[];

  @ApiProperty({ format: 'uuid' })
  @IsUUID('4')
  categoryId!: string;

  @ApiProperty({ type: [String], format: 'uuid' })
  @IsArray()
  @ArrayUnique()
  @IsUUID('4', { each: true })
  tagIds!: string[];

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('4')
  bannerId?: string;
}

export class PublishNewArticleDto extends IntersectionType(
  CreateArticleDto,
  ArticleScheduleDto,
) {}

export class UpdateArticleDto extends IntersectionType(
  CreateArticleDto,
  ArticleScheduleDto,
) {}
