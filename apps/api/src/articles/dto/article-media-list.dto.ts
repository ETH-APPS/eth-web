import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsEnum,
  IsOptional,
  IsString,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import { MediaKind } from '../../generated/prisma/client.js';
import { ArticleHomepageQueryDto } from './article-query.dto.js';
import {
  ArticlePaginationResponseDto,
  MediaAssetResponseDto,
} from './article-response.dto.js';

export enum MediaGalleryStatus {
  ACTIVE = 'ACTIVE',
  ARCHIVED = 'ARCHIVED',
}

export class ArticleMediaListQueryDto extends ArticleHomepageQueryDto {
  @ApiPropertyOptional({ enum: MediaKind, enumName: 'MediaKind' })
  @IsOptional()
  @IsEnum(MediaKind)
  kind?: MediaKind;

  @ApiPropertyOptional({
    enum: MediaGalleryStatus,
    default: MediaGalleryStatus.ACTIVE,
  })
  @IsOptional()
  @IsEnum(MediaGalleryStatus)
  status = MediaGalleryStatus.ACTIVE;
}

export class ArticleMediaListItemDto extends MediaAssetResponseDto {
  @ApiProperty({ type: String, format: 'date-time' })
  createdAt!: string;

  @ApiProperty({ type: String, nullable: true })
  displayName!: string | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  archivedAt!: string | null;
}

export class UpdateArticleMediaDto {
  @ApiPropertyOptional({
    maxLength: 120,
    description: 'Gallery display name; an empty string clears it.',
  })
  @ValidateIf(
    (object: UpdateArticleMediaDto) => object.displayName !== undefined,
  )
  @IsString()
  @MaxLength(120)
  displayName?: string;

  @ApiPropertyOptional({
    type: Boolean,
    description:
      'Archive or restore in the gallery without changing the stored file.',
  })
  @ValidateIf((object: UpdateArticleMediaDto) => object.archived !== undefined)
  @IsBoolean()
  archived?: boolean;
}

export class ArticleMediaListResponseDto {
  @ApiProperty({ type: () => ArticleMediaListItemDto, isArray: true })
  items!: ArticleMediaListItemDto[];

  @ApiProperty({ type: () => ArticlePaginationResponseDto })
  pagination!: ArticlePaginationResponseDto;
}
