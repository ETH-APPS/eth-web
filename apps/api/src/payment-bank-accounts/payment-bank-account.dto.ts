import {
  ApiProperty,
  ApiPropertyOptional,
  PartialType,
  PickType,
} from '@nestjs/swagger';
import { Transform, type TransformFnParams } from 'class-transformer';
import {
  IsBoolean,
  IsString,
  Matches,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';

const bankNameMax = 120;
const accountNumberMax = 64;
const accountHolderNameMax = 180;
const plainText = /^[^\p{Cc}]+$/u;

function trimText({ value }: TransformFnParams): unknown {
  return typeof value === 'string' ? value.trim() : value;
}

export class CreatePaymentBankAccountDto {
  @ApiProperty({ minLength: 1, maxLength: bankNameMax, example: 'Bank Contoh' })
  @Transform(trimText)
  @IsString()
  @MinLength(1)
  @MaxLength(bankNameMax)
  @Matches(plainText)
  bankName!: string;

  @ApiProperty({
    minLength: 1,
    maxLength: accountNumberMax,
    example: '000-FIXTURE-01',
    description:
      'String; leading zeros and interior characters are preserved. No bank-specific format.',
  })
  @Transform(trimText)
  @IsString()
  @MinLength(1)
  @MaxLength(accountNumberMax)
  @Matches(plainText)
  accountNumber!: string;

  @ApiProperty({
    minLength: 1,
    maxLength: accountHolderNameMax,
    example: 'Perusahaan Contoh',
  })
  @Transform(trimText)
  @IsString()
  @MinLength(1)
  @MaxLength(accountHolderNameMax)
  @Matches(plainText)
  accountHolderName!: string;

  @ApiPropertyOptional({ type: Boolean })
  @ValidateIf((_input, value: unknown) => value !== undefined)
  @IsBoolean()
  isActive?: boolean;
}

export class UpdatePaymentBankAccountDto extends PartialType(
  CreatePaymentBankAccountDto,
  { skipNullProperties: false },
) {}

export class PaymentBankAccountResponseDto extends PickType(
  CreatePaymentBankAccountDto,
  ['bankName', 'accountNumber', 'accountHolderName'] as const,
) {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ type: Boolean })
  isActive!: boolean;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt!: string;

  @ApiProperty({ type: String, format: 'date-time' })
  updatedAt!: string;
}
