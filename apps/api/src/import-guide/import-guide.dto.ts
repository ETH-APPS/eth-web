import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsInt,
  IsObject,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import {
  DraftFaqDto,
  nullableFaqSchema,
} from '../articles/dto/article-faq.dto.js';

export const importGuideKey = 'IMPORT_CHINA_GUIDE';

export class GuideFaqDraftDto extends DraftFaqDto {
  @ApiPropertyOptional({ maxLength: 80 })
  @ValidateIf((_, value) => value !== undefined)
  @IsString()
  @MaxLength(80)
  title?: string;
}

export class GuideContentDto {
  @ApiProperty({ maxLength: 120 })
  @IsString()
  @MaxLength(120)
  eyebrow!: string;

  @ApiProperty({ maxLength: 180 })
  @IsString()
  @MaxLength(180)
  title!: string;

  @ApiProperty({ maxLength: 2000 })
  @IsString()
  @MaxLength(2000)
  intro!: string;

  @ApiProperty({ type: [String], maxItems: 20 })
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  @MaxLength(600, { each: true })
  keyPoints!: string[];

  @ApiProperty({
    maxLength: 200000,
    description:
      'Rich text with unique, stable IDs on H2/H3. No images in this editor.',
  })
  @IsString()
  @MaxLength(200000)
  bodyHtml!: string;

  @ApiProperty({ type: [String], maxItems: 20 })
  @IsArray()
  @ArrayMaxSize(20)
  @ArrayUnique()
  @IsUUID('4', { each: true })
  tagIds!: string[];

  @ApiProperty(nullableFaqSchema(GuideFaqDraftDto))
  @ValidateIf((_, value) => value !== null)
  @IsObject()
  @ValidateNested()
  @Type(() => GuideFaqDraftDto)
  faq!: GuideFaqDraftDto | null;

  @ApiProperty({ maxLength: 180 })
  @IsString()
  @MaxLength(180)
  seoTitle!: string;

  @ApiProperty({ maxLength: 320 })
  @IsString()
  @MaxLength(320)
  seoDescription!: string;

  @ApiProperty({ type: [String], maxItems: 20 })
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  @MaxLength(100, { each: true })
  seoKeywords!: string[];

  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  @ValidateIf((_, value) => value !== null)
  @IsUUID('4')
  authorId!: string | null;
}

export class GuideVersionDto {
  @ApiProperty({ minimum: 0, maximum: 2147483646 })
  @IsInt()
  @Min(0)
  @Max(2147483646)
  version!: number;
}

export class SaveGuideDto extends GuideVersionDto {
  @ApiProperty({ type: GuideContentDto })
  @IsObject()
  @ValidateNested()
  @Type(() => GuideContentDto)
  content!: GuideContentDto;
}

class GuideTagDto {
  @ApiProperty() id!: string;
  @ApiProperty() name!: string;
  @ApiProperty() slug!: string;
}

export class GuideAuthorOptionDto {
  @ApiProperty() id!: string;
  @ApiProperty() name!: string;
  @ApiProperty() slug!: string;
}

class GuideAuthorDto extends GuideAuthorOptionDto {
  @ApiProperty({ type: String, format: 'uri', nullable: true })
  avatarUrl!: string | null;

  @ApiProperty() jobTitle!: string;
  @ApiProperty() bio!: string;
  @ApiProperty() linkedinUrl!: string;
}

export class PublishedGuideDto extends GuideContentDto {
  @ApiProperty({ enum: [importGuideKey] }) key!: typeof importGuideKey;
  @ApiProperty({ type: [GuideTagDto] }) tags!: GuideTagDto[];
  @ApiProperty({ type: GuideAuthorDto, nullable: true })
  author!: GuideAuthorDto | null;
  @ApiProperty({ type: String, format: 'date-time' }) publishedAt!: Date;
  @ApiProperty({ type: String, format: 'date-time' }) updatedAt!: Date;
  @ApiProperty() revision!: number;
}

export class CmsGuideDto extends GuideVersionDto {
  @ApiProperty({ enum: [importGuideKey] }) key!: typeof importGuideKey;
  @ApiProperty(nullableFaqSchema(GuideContentDto))
  draft!: GuideContentDto | null;
  @ApiProperty(nullableFaqSchema(PublishedGuideDto))
  published!: PublishedGuideDto | null;
}
