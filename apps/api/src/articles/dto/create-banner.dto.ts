import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsString,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';
import { trimArticleCtaLink } from '../article-cta-link.js';

export type BannerFiles = Partial<
  Record<'image' | 'mobileImage', Express.Multer.File[]>
>;

export class CreateBannerDto {
  @ApiProperty({ maxLength: 180 })
  @IsString()
  @MinLength(1)
  @MaxLength(180)
  title!: string;

  @ApiProperty({ maxLength: 1000 })
  @IsString()
  @MinLength(1)
  @MaxLength(1000)
  description!: string;

  @ApiPropertyOptional({
    maxLength: 300,
    description: 'Required with mobileImage; trimmed and nonblank.',
  })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @ValidateIf((_input, value: unknown) => value !== undefined)
  @IsString()
  @MinLength(1)
  @MaxLength(300)
  mobileImageAlt?: string;

  @Transform(({ value }: { value: unknown }) => trimArticleCtaLink(value))
  @ValidateIf((_input, value: unknown) => value !== undefined)
  @IsString()
  @MaxLength(2048)
  linkUrl?: string;
}

export class UpdateBannerDto extends CreateBannerDto {
  @ApiPropertyOptional({
    type: Boolean,
    description:
      'Send literal true or false. True detaches mobileImage and clears alt; cannot be combined with either field.',
  })
  @Transform(({ value }: { value: unknown }) =>
    value === 'true' ? true : value === 'false' ? false : value,
  )
  @ValidateIf((_input, value: unknown) => value !== undefined)
  @IsBoolean()
  removeMobileImage?: boolean;
}
