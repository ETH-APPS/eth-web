import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsInt,
  IsNotEmpty,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

const positiveIdr = /^[1-9]\d{0,23}(?![\s\S])/;
const intMax = 2_147_483_647;
const uuid = { type: String, format: 'uuid' } as const;
const timestamp = { type: String, format: 'date-time' } as const;
const idr = { type: String, pattern: '^\\d+$' } as const;

class PaymentReviewInput {
  @ApiProperty({ type: 'integer', minimum: 1, maximum: intMax })
  @IsInt()
  @Min(1)
  @Max(intMax)
  expectedVersion!: number;

  @ApiProperty({ type: 'integer', minimum: 1, maximum: intMax })
  @IsInt()
  @Min(1)
  @Max(intMax)
  submissionNo!: number;
}

export class VerifyRemittancePaymentDto extends PaymentReviewInput {
  @ApiProperty({
    type: String,
    pattern: positiveIdr.source,
    example: '1200',
    description:
      'Actual whole rupiah received, matched against the account statement.',
  })
  @Matches(positiveIdr)
  verifiedAmountIdr!: string;
}

export class RejectRemittancePaymentDto extends PaymentReviewInput {
  @ApiProperty({
    maxLength: 500,
    description:
      'Customer-visible reason; do not include sensitive information.',
  })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  reason!: string;
}

export class RemittancePaymentSummaryDto {
  @ApiProperty(idr) verifiedTotalIdr!: string;
  @ApiProperty(idr) remainingIdr!: string;
  @ApiProperty(idr) overpaidIdr!: string;
}

export class RemittancePaymentReviewStateDto {
  @ApiProperty(uuid) id!: string;
  @ApiProperty(uuid) paymentBankAccountId!: string;
  @ApiProperty({ enum: ['PENDING_REVIEW', 'VERIFIED', 'REJECTED'] })
  status!: 'PENDING_REVIEW' | 'VERIFIED' | 'REJECTED';
  @ApiProperty({ type: 'integer' }) version!: number;
  @ApiProperty({ type: 'integer' }) submissionNo!: number;
  @ApiProperty({ ...idr, nullable: true }) verifiedAmountIdr!: string | null;
  @ApiProperty({ ...timestamp, nullable: true }) reviewedAt!: string | null;
  @ApiProperty({ type: String, nullable: true }) rejectionReason!:
    string | null;
}

export class RemittancePaymentReviewResultDto extends RemittancePaymentReviewStateDto {
  @ApiProperty(uuid) billId!: string;
  @ApiProperty(uuid) reviewedById!: string;
  @ApiProperty({ enum: ['AWAITING_PAYMENT', 'PAID'] }) billStatus!:
    'AWAITING_PAYMENT' | 'PAID';
  @ApiProperty({ ...timestamp, nullable: true }) topUpDueAt!: string | null;
  @ApiProperty({ ...timestamp, nullable: true }) resubmissionDueAt!:
    string | null;
  @ApiProperty({ type: RemittancePaymentSummaryDto })
  paymentSummary!: RemittancePaymentSummaryDto;
}
