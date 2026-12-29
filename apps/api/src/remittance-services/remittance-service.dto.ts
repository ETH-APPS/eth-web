import {
  ApiProperty,
  ApiPropertyOptional,
  PartialType,
  PickType,
} from '@nestjs/swagger';
import { Transform, Type, type TransformFnParams } from 'class-transformer';
import {
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { RemittanceProviderResponseDto } from '../remittance-providers/remittance-provider.dto.js';

const accountMax = 128;
const phoneMax = 40;
const nameMax = 180;
const plainText = /^[^\p{Cc}]+$/u;

function trimText({ value }: TransformFnParams): unknown {
  return typeof value === 'string' ? value.trim() : value;
}

export class CreateRemittanceServiceDto {
  @ApiProperty({
    type: String,
    format: 'uuid',
    description: 'ID of an active provider.',
  })
  @IsUUID()
  providerId!: string;

  @ApiProperty({
    minLength: 1,
    maxLength: accountMax,
    example: 'recipient-001',
    description:
      'Account ID or bank account number. Trimmed; leading zeros and interior characters are preserved.',
  })
  @Transform(trimText)
  @IsString()
  @MinLength(1)
  @MaxLength(accountMax)
  @Matches(plainText)
  accountIdentifier!: string;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    maxLength: nameMax,
    description: 'Trimmed; null or a blank string clears the name.',
  })
  @Transform((input) => {
    const value = trimText(input);
    return value === '' ? null : value;
  })
  @IsOptional()
  @IsString()
  @MaxLength(nameMax)
  @Matches(plainText)
  fullName?: string | null;

  @ApiProperty({
    minLength: 1,
    maxLength: phoneMax,
    example: '+86 000 0000 0000',
    description: 'Trimmed, without imposing a provider-specific format.',
  })
  @Transform(trimText)
  @IsString()
  @MinLength(1)
  @MaxLength(phoneMax)
  @Matches(plainText)
  phone!: string;
}

export class UpdateRemittanceServiceDto extends PartialType(
  CreateRemittanceServiceDto,
  { skipNullProperties: false },
) {}

export class RemittanceServiceQueryDto {
  @ApiPropertyOptional({
    type: 'integer',
    default: 1,
    minimum: 1,
    maximum: 1_000_000,
  })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1_000_000)
  page = 1;

  @ApiPropertyOptional({
    type: 'integer',
    default: 12,
    minimum: 1,
    maximum: 100,
  })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit = 12;
}

class SavedRemittanceProviderDto extends PickType(
  RemittanceProviderResponseDto,
  ['id', 'code', 'name', 'category', 'isActive'] as const,
) {}

export class RemittanceServiceResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  providerId!: string;

  @ApiProperty({ type: () => SavedRemittanceProviderDto })
  provider!: SavedRemittanceProviderDto;

  @ApiProperty({ maxLength: accountMax })
  accountIdentifier!: string;

  @ApiProperty({ type: String, nullable: true, maxLength: nameMax })
  fullName!: string | null;

  @ApiProperty({ maxLength: phoneMax })
  phone!: string;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt!: string;

  @ApiProperty({ type: String, format: 'date-time' })
  updatedAt!: string;
}

class RemittanceServicePaginationDto {
  @ApiProperty({ type: 'integer', minimum: 1, maximum: 1_000_000 })
  page!: number;

  @ApiProperty({ type: 'integer', minimum: 1, maximum: 100 })
  limit!: number;

  @ApiProperty({ type: 'integer', minimum: 0 })
  total!: number;

  @ApiProperty({ type: 'integer', minimum: 0 })
  totalPages!: number;
}

export class RemittanceServiceListResponseDto {
  @ApiProperty({ type: () => [RemittanceServiceResponseDto] })
  items!: RemittanceServiceResponseDto[];

  @ApiProperty({ type: () => RemittanceServicePaginationDto })
  pagination!: RemittanceServicePaginationDto;
}
