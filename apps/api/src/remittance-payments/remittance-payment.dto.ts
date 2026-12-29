import { Transform, type TransformFnParams } from 'class-transformer';
import { ApiProperty } from '@nestjs/swagger';
import { IsInt, IsUUID, Min, Max } from 'class-validator';

const uuid = { type: String, format: 'uuid' } as const;
const timestamp = { type: String, format: 'date-time' } as const;

export class SubmitRemittancePaymentDto {
  @IsUUID()
  paymentBankAccountId!: string;
}

export class RemittancePaymentDocumentDto {
  @ApiProperty(uuid)
  id!: string;

  @ApiProperty(uuid)
  paymentId!: string;

  @ApiProperty()
  submissionNo!: number;

  @ApiProperty({ enum: ['CUSTOMER_TO_COMPANY'] })
  direction!: 'CUSTOMER_TO_COMPANY';

  @ApiProperty({ enum: ['image/jpeg', 'image/png', 'image/webp'] })
  mimeType!: string;

  @ApiProperty()
  sizeBytes!: number;

  @ApiProperty(timestamp)
  uploadedAt!: string;

  @ApiProperty({ description: 'Authenticated API path, not an object URL' })
  contentPath!: string;
}

export class ReviewedRemittancePaymentDocumentDto extends RemittancePaymentDocumentDto {
  @ApiProperty({
    enum: ['PENDING_REVIEW', 'VERIFIED', 'REJECTED'],
    nullable: true,
    description:
      'Decision for this specific submission; null for historical proof without a recorded decision.',
  })
  reviewStatus!: 'PENDING_REVIEW' | 'VERIFIED' | 'REJECTED' | null;
}

class BankAccountSnapshotDto {
  @ApiProperty()
  bankName!: string;

  @ApiProperty()
  accountNumber!: string;

  @ApiProperty()
  accountHolderName!: string;
}

export class RemittancePaymentSubmitResultDto {
  @ApiProperty(uuid)
  id!: string;

  @ApiProperty(uuid)
  billId!: string;

  @ApiProperty(uuid)
  paymentBankAccountId!: string;

  @ApiProperty({ type: BankAccountSnapshotDto })
  bankAccountSnapshot!: BankAccountSnapshotDto;

  @ApiProperty({ enum: ['PENDING_REVIEW'] })
  status!: 'PENDING_REVIEW';

  @ApiProperty(timestamp)
  receivedAt!: string;

  @ApiProperty({ type: [RemittancePaymentDocumentDto] })
  proofs!: RemittancePaymentDocumentDto[];
}

function multipartInteger({ value }: TransformFnParams): unknown {
  return typeof value === 'string' && /^[1-9]\d{0,9}$/.test(value)
    ? Number(value)
    : value;
}

export class ReplaceRemittanceProofDto {
  @Transform(multipartInteger)
  @IsInt()
  @Min(1)
  @Max(2147483646)
  expectedVersion!: number;

  @Transform(multipartInteger)
  @IsInt()
  @Min(1)
  @Max(2147483646)
  submissionNo!: number;
}

export class ReplaceRemittanceProofResultDto extends RemittancePaymentSubmitResultDto {
  @ApiProperty({ type: 'integer' }) version!: number;
  @ApiProperty({ type: 'integer' }) submissionNo!: number;
}
