import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayNotEmpty,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
} from 'class-validator';
import {
  RemittanceProviderCategory,
  RemittanceRecipientMethod,
} from '../generated/prisma/enums.js';

const codePattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const maxSortOrder = 2_147_483_647;

class RemittanceProviderSettingsDto {
  @ApiProperty({ minLength: 1, maxLength: 180 })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MinLength(1)
  @MaxLength(180)
  @Matches(/^[^\p{Cc}]+$/u)
  name!: string;

  @ApiProperty({ enum: RemittanceProviderCategory })
  @IsEnum(RemittanceProviderCategory)
  category!: RemittanceProviderCategory;

  @ApiPropertyOptional({ type: Boolean, default: true })
  @ValidateIf((_input, value: unknown) => value !== undefined)
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional({
    type: 'integer',
    minimum: 0,
    maximum: maxSortOrder,
    default: 0,
  })
  @ValidateIf((_input, value: unknown) => value !== undefined)
  @IsInt()
  @Min(0)
  @Max(maxSortOrder)
  sortOrder?: number;
}

export class CreateRemittanceProviderDto extends RemittanceProviderSettingsDto {
  @ApiProperty({
    maxLength: 64,
    pattern: codePattern.source,
    description: 'Unique, permanent provider identity.',
  })
  @IsString()
  @MaxLength(64)
  @Matches(codePattern)
  code!: string;

  @ApiProperty({
    enum: RemittanceRecipientMethod,
    isArray: true,
    minItems: 1,
    uniqueItems: true,
  })
  @IsArray()
  @ArrayNotEmpty()
  @ArrayUnique()
  @IsEnum(RemittanceRecipientMethod, { each: true })
  supportedRecipientMethods!: RemittanceRecipientMethod[];
}

export class UpdateRemittanceProviderDto extends PartialType(
  RemittanceProviderSettingsDto,
  { skipNullProperties: false },
) {
  @ApiPropertyOptional({
    enum: RemittanceRecipientMethod,
    isArray: true,
    uniqueItems: true,
    description:
      'Replaces the list if supplied. Empty is allowed only if the provider is already legacy. Removed methods cannot be used for new submissions.',
  })
  @ValidateIf((_input, value: unknown) => value !== undefined)
  @IsArray()
  @ArrayUnique()
  @IsEnum(RemittanceRecipientMethod, { each: true })
  supportedRecipientMethods?: RemittanceRecipientMethod[];
}

export class RemittanceProviderResponseDto {
  @ApiProperty({
    enum: RemittanceRecipientMethod,
    isArray: true,
    description: 'Supported typed forms; empty means the legacy form.',
  })
  supportedRecipientMethods!: RemittanceRecipientMethod[];

  @ApiProperty({
    type: String,
    format: 'uri',
    nullable: true,
    description: 'Public CDN URL, or null when no logo has been uploaded.',
  })
  logoUrl!: string | null;
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'alipay' })
  code!: string;

  @ApiProperty({ example: 'Alipay' })
  name!: string;

  @ApiProperty({ enum: RemittanceProviderCategory })
  category!: RemittanceProviderCategory;

  @ApiProperty()
  isActive!: boolean;

  @ApiProperty({ type: 'integer', example: 10 })
  sortOrder!: number;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt!: string;

  @ApiProperty({ type: String, format: 'date-time' })
  updatedAt!: string;
}
