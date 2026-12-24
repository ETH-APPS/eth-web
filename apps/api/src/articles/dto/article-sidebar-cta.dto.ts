import { ApiProperty, getSchemaPath } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsInt,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
} from 'class-validator';
import { MediaAssetResponseDto } from './article-response.dto.js';

export const ARTICLE_SIDEBAR_CTA = 'ARTICLE_SIDEBAR_CTA';
export const maxSidebarCtaVersion = 2_147_483_647;

export class UpdateArticleSidebarCtaDto {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' && value.length > 0 && !/\D/.test(value)
      ? Number(value)
      : value,
  )
  @IsInt()
  @Min(0)
  @Max(maxSidebarCtaVersion)
  version!: number;

  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MinLength(1)
  @MaxLength(300)
  imageAlt!: string;

  @ValidateIf((_input, value: unknown) => value !== undefined)
  @IsString()
  @MaxLength(2048)
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' && (!value.trim() || !/[\p{Cc}]/u.test(value))
      ? value.trim()
      : value,
  )
  linkUrl?: string;

  @Transform(({ value }: { value: unknown }) =>
    value === 'true' ? true : value === 'false' ? false : value,
  )
  @ValidateIf((_input, value: unknown) => value !== undefined)
  @IsBoolean()
  openInNewTab?: boolean;
}

export class PublicArticleSidebarCtaResponseDto {
  @ApiProperty({ enum: [ARTICLE_SIDEBAR_CTA] })
  key!: typeof ARTICLE_SIDEBAR_CTA;

  @ApiProperty({ type: () => MediaAssetResponseDto })
  image!: MediaAssetResponseDto;

  @ApiProperty({ maxLength: 300 })
  imageAlt!: string;

  @ApiProperty({ type: String, nullable: true, maxLength: 2048 })
  linkUrl!: string | null;

  @ApiProperty({ type: Boolean })
  openInNewTab!: boolean;

  @ApiProperty({ type: String, format: 'date-time' })
  updatedAt!: Date;
}

export class CmsArticleSidebarCtaResponseDto {
  @ApiProperty({ enum: [ARTICLE_SIDEBAR_CTA] })
  key!: typeof ARTICLE_SIDEBAR_CTA;

  @ApiProperty({ type: 'integer', minimum: 0 })
  version!: number;

  @ApiProperty({
    type: 'object',
    nullable: true,
    additionalProperties: true,
    anyOf: [
      { $ref: getSchemaPath(MediaAssetResponseDto) },
      { type: 'object', nullable: true, enum: [null] },
    ],
  })
  image!: MediaAssetResponseDto | null;

  @ApiProperty({ type: String, nullable: true, maxLength: 300 })
  imageAlt!: string | null;

  @ApiProperty({ type: String, nullable: true, maxLength: 2048 })
  linkUrl!: string | null;

  @ApiProperty({ type: Boolean })
  openInNewTab!: boolean;

  @ApiProperty({ type: String, format: 'date-time' })
  updatedAt!: Date;

  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  updatedById!: string | null;
}
