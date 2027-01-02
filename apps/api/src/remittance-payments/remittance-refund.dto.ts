import { ApiProperty, PickType } from '@nestjs/swagger';
import { Transform, type TransformFnParams } from 'class-transformer';
import {
  IsInt,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { CreatePaymentBankAccountDto } from '../payment-bank-accounts/payment-bank-account.dto.js';
import { RemittancePaymentSubmitResultDto } from './remittance-payment.dto.js';

const trim = ({ value }: TransformFnParams): unknown =>
  typeof value === 'string' ? value.trim() : value;
const text = /^[^\p{Cc}]+$/u;
const uuid = { type: String, format: 'uuid' } as const;
const time = { type: String, format: 'date-time' } as const;
export const refundAmountPattern = /^[1-9]\d{0,23}$/;

export class TransferAccountSnapshotDto extends PickType(
  CreatePaymentBankAccountDto,
  ['bankName', 'accountNumber', 'accountHolderName'] as const,
) {}

export class StaffTransferProofDto extends TransferAccountSnapshotDto {
  @Transform(({ value }: TransformFnParams): unknown =>
    typeof value === 'string' && /^[1-9]\d{0,9}$/.test(value)
      ? Number(value)
      : value,
  )
  @IsInt()
  @Min(1)
  @Max(2147483647)
  expectedVersion!: number;

  @Transform(trim)
  @IsString()
  @MaxLength(500)
  @Matches(text)
  reason!: string;
}

export class RecordRefundDto extends StaffTransferProofDto {
  @IsString()
  @Matches(refundAmountPattern)
  amountIdr!: string;

  @Transform(trim)
  @IsString()
  @MaxLength(180)
  @Matches(text)
  refundReference!: string;
}

export class RecordIncomingProofDto extends StaffTransferProofDto {
  @IsUUID()
  paymentBankAccountId!: string;
}

export class StaffPaymentResultDto extends RemittancePaymentSubmitResultDto {
  @ApiProperty({ type: 'integer' }) billVersion!: number;
}

export class RefundSummaryDto {
  @ApiProperty({ type: String }) dueIdr!: string;
  @ApiProperty({ type: String }) refundedIdr!: string;
  @ApiProperty({ type: String }) remainingIdr!: string;
}

export class RefundDocumentDto {
  @ApiProperty(uuid) id!: string;
  @ApiProperty(uuid) refundId!: string;
  @ApiProperty({ enum: ['COMPANY_TO_CUSTOMER_REFUND'] })
  direction!: 'COMPANY_TO_CUSTOMER_REFUND';
  @ApiProperty(time) uploadedAt!: string;
  @ApiProperty() mimeType!: string;
  @ApiProperty({ type: 'integer' }) sizeBytes!: number;
  @ApiProperty() contentPath!: string;
}

export class RefundDto {
  @ApiProperty(uuid) id!: string;
  @ApiProperty(uuid) billId!: string;
  @ApiProperty() amountIdr!: string;
  @ApiProperty() reason!: string;
  @ApiProperty({ type: TransferAccountSnapshotDto })
  destinationAccountSnapshot!: TransferAccountSnapshotDto;
  @ApiProperty() refundReference!: string;
  @ApiProperty({ ...uuid, nullable: true }) processedById!: string | null;
  @ApiProperty(time) refundedAt!: string;
  @ApiProperty(time) createdAt!: string;
}

export class RefundResultDto extends RefundDto {
  @ApiProperty({ type: 'integer' }) billVersion!: number;
  @ApiProperty({ type: RefundSummaryDto }) refundSummary!: RefundSummaryDto;
  @ApiProperty({ type: [RefundDocumentDto] }) proofs!: RefundDocumentDto[];
}
