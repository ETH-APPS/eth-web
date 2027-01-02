import {
  ApiProperty,
  ApiPropertyOptional,
  IntersectionType,
  OmitType,
} from '@nestjs/swagger';
import { Transform, Type, type TransformFnParams } from 'class-transformer';
import {
  IsEnum,
  Equals,
  IsInt,
  IsISO8601,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
} from 'class-validator';
import {
  RemittanceProviderCategory,
  RemittanceRequestStatus,
} from '../generated/prisma/enums.js';
import { UpdateRemittanceServiceDto } from '../remittance-services/remittance-service.dto.js';
import { PayoutStateDto } from '../remittance-payments/remittance-payout.dto.js';
import {
  RefundDto,
  RefundSummaryDto,
} from '../remittance-payments/remittance-refund.dto.js';
import {
  RemittancePaymentReviewStateDto,
  RemittancePaymentSummaryDto,
} from '../remittance-payments/remittance-payment-review.dto.js';

const InputCurrency = { IDR: 'IDR', CNY: 'CNY' } as const;
const amountPattern = /^\d{1,24}(?:\.\d{1,2})?$/;
const timestamp = { type: String, format: 'date-time' } as const;
const uuid = { type: String, format: 'uuid' } as const;
const currencyAmount = { type: String, pattern: '^\\d+\\.\\d{2}$' } as const;
const utcTime = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/;
export const idempotencyKeyPattern = /^[A-Za-z0-9._~-]{1,128}$/;
export const RemittanceCustomerStatus = {
  PENDING_REVIEW: 'PENDING_REVIEW',
  WAITING_PAYMENT: 'WAITING_PAYMENT',
  WAITING_PAYMENT_REVIEW: 'WAITING_PAYMENT_REVIEW',
  PROCESSING: 'PROCESSING',
  NEEDS_ACTION: 'NEEDS_ACTION',
  SUCCESS: 'SUCCESS',
  EXPIRED: 'EXPIRED',
  CANCELLED: 'CANCELLED',
} as const;
export type RemittanceCustomerStatus = keyof typeof RemittanceCustomerStatus;
const customerStatusProperty = {
  enum: RemittanceCustomerStatus,
  example: RemittanceCustomerStatus.WAITING_PAYMENT_REVIEW,
  description:
    'Effective customer status at serverTime. WAITING_PAYMENT_REVIEW means an unpaid active Bill has proof awaiting CS verification, even after the deadline. PROCESSING means the Bill is paid but payout has not succeeded. PENDING_REVIEW means the Request itself is under review.',
};

export class RemittanceReviewVersionDto {
  @ApiProperty({ type: 'integer', minimum: 1, maximum: 2147483647 })
  @IsInt()
  @Min(1)
  @Max(2147483647)
  expectedVersion!: number;
}

export class UpdateRemittanceRequestDto extends IntersectionType(
  RemittanceReviewVersionDto,
  UpdateRemittanceServiceDto,
) {
  @ApiPropertyOptional({ type: String, pattern: '^\\d{1,18}(?:\\.\\d{1,2})?$' })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsString()
  @Matches(/^\d{1,18}(?:\.\d{1,2})?$/)
  receiveAmountCny?: string;

  @ApiPropertyOptional({ type: String, pattern: '^\\d{1,12}(?:\\.\\d{1,2})?$' })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsString()
  @Matches(/^\d{1,12}(?:\.\d{1,2})?$/)
  confirmedRate?: string;
}

export class CancelRemittanceRequestDto extends RemittanceReviewVersionDto {
  @ApiProperty({ minLength: 1, maxLength: 500 })
  @Transform(({ value }: TransformFnParams) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MinLength(1)
  @MaxLength(500)
  @Matches(/^[^\p{Cc}]+$/u)
  reason!: string;
}

export class CancelUnpaidRemittanceRequestDto extends RemittanceReviewVersionDto {
  @ApiProperty({ type: Boolean, enum: [true] })
  @Equals(true)
  confirmedNoTransfer!: true;
}

export class ReopenApprovedRemittanceRequestDto extends IntersectionType(
  CancelRemittanceRequestDto,
  CancelUnpaidRemittanceRequestDto,
) {}

export class CreateRemittanceRequestDto {
  @ApiProperty(uuid)
  @IsUUID()
  serviceId!: string;

  @ApiProperty({ enum: InputCurrency })
  @IsEnum(InputCurrency)
  inputCurrency!: keyof typeof InputCurrency;

  @ApiProperty({
    pattern: amountPattern.source,
    example: '10.50',
    description:
      'Positive plain decimal string; IDR must be a whole rupiah amount, CNY allows up to two fractional digits.',
  })
  @IsString()
  @Matches(amountPattern)
  inputAmount!: string;

  @ApiProperty({
    maxLength: 64,
    description: 'Opaque snapshotVersion from GET /rmb-rate.',
  })
  @IsString()
  @MaxLength(64)
  @Matches(/^[A-Za-z0-9:-]+$/)
  snapshotVersion!: string;
}

export class RemittanceRequestQueryDto {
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

  @ApiPropertyOptional({ enum: RemittanceRequestStatus })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsEnum(RemittanceRequestStatus)
  status?: RemittanceRequestStatus;

  @ApiPropertyOptional(customerStatusProperty)
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsEnum(RemittanceCustomerStatus)
  customerStatus?: RemittanceCustomerStatus;

  @ApiPropertyOptional({
    maxLength: 40,
    description: 'Exact reference (case-sensitive).',
  })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsString()
  @MaxLength(40)
  @Matches(/^[A-Za-z0-9-]+$/)
  reference?: string;

  @ApiPropertyOptional({
    ...timestamp,
    description: 'Inclusive UTC createdAt lower bound.',
  })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @Matches(utcTime)
  @IsISO8601({ strict: true, strictSeparator: true })
  createdFrom?: string;

  @ApiPropertyOptional({
    ...timestamp,
    description: 'Exclusive UTC createdAt upper bound.',
  })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @Matches(utcTime)
  @IsISO8601({ strict: true, strictSeparator: true })
  createdBefore?: string;
}

export class CrmRemittanceRequestQueryDto extends RemittanceRequestQueryDto {
  @ApiPropertyOptional(uuid)
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsUUID()
  customerId?: string;

  @ApiPropertyOptional(uuid)
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsUUID()
  providerId?: string;
}

class RemittanceProviderSnapshotDto {
  @ApiProperty(uuid) id!: string;
  @ApiProperty() code!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ enum: RemittanceProviderCategory })
  category!: RemittanceProviderCategory;
}

export class RemittanceRecipientSnapshotDto {
  @ApiProperty({ type: () => RemittanceProviderSnapshotDto })
  provider!: RemittanceProviderSnapshotDto;
  @ApiProperty({ type: String, nullable: true }) fullName!: string | null;
  @ApiPropertyOptional({
    enum: [2],
    description:
      'Absent for legacy snapshots; unrelated to quote snapshotVersion.',
  })
  schemaVersion?: 2;
  @ApiPropertyOptional({
    example: 'legacy-recipient',
    description: 'Legacy snapshots only.',
  })
  accountIdentifier?: string;
  @ApiProperty({ type: String, nullable: true }) phone!: string | null;
  @ApiPropertyOptional({ enum: ['QR', 'PHONE', 'BANK_ACCOUNT'] })
  recipientMethod?: 'QR' | 'PHONE' | 'BANK_ACCOUNT';
  @ApiPropertyOptional({ type: String, nullable: true }) bankName?:
    string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) accountNumber?:
    string | null;
  @ApiPropertyOptional({ ...uuid, nullable: true }) qrAssetId?: string | null;
}

class RemittanceRequestFieldsDto {
  @ApiProperty(uuid) id!: string;
  @ApiProperty() reference!: string;
  @ApiProperty({ enum: RemittanceRequestStatus })
  status!: RemittanceRequestStatus;
  @ApiProperty(uuid) providerId!: string;
  @ApiProperty(currencyAmount) receiveAmountCny!: string;
  @ApiProperty({ type: String, pattern: '^\\d+$' })
  estimatedTotalPayableIdr!: string;
  @ApiProperty(timestamp) createdAt!: string;
}

class RemittanceRequestDetailsDto extends RemittanceRequestFieldsDto {
  @ApiProperty({ ...uuid, nullable: true }) serviceId!: string | null;
  @ApiProperty({ type: () => RemittanceRecipientSnapshotDto })
  recipientData!: RemittanceRecipientSnapshotDto;
  @ApiProperty(currencyAmount) estimatedRate!: string;
  @ApiProperty(timestamp) estimatedRateSourceAt!: string;
  @ApiProperty() estimatedRateVersion!: string;
  @ApiProperty(currencyAmount) adminFeeCny!: string;
  @ApiProperty({ type: 'integer' }) version!: number;
  @ApiProperty(timestamp) updatedAt!: string;
}

export class RemittanceSubmitResultDto extends RemittanceRequestDetailsDto {
  @ApiProperty({ enum: ['PENDING_REVIEW'] })
  declare status: 'PENDING_REVIEW';
  @ApiProperty({ enum: ['PENDING_REVIEW'] })
  customerStatus!: 'PENDING_REVIEW';
}

class RemittanceBillCardDto {
  @ApiProperty(uuid) id!: string;
  @ApiProperty() billNumber!: string;
  @ApiProperty({ enum: ['AWAITING_PAYMENT', 'EXPIRED', 'PAID', 'CANCELLED'] })
  status!: 'AWAITING_PAYMENT' | 'EXPIRED' | 'PAID' | 'CANCELLED';
  @ApiProperty({ type: String, pattern: '^\\d+$' }) totalPayableIdr!: string;
  @ApiProperty(timestamp) issuedAt!: string;
  @ApiProperty(timestamp) expiresAt!: string;
}

class RemittanceBillPaymentDto extends RemittancePaymentReviewStateDto {
  @ApiProperty({ ...timestamp, nullable: true }) replacementDueAt!:
    string | null;
  @ApiProperty({ type: [String] }) availableActions!: string[];
}

class RemittanceBillDetailDto extends RemittanceBillCardDto {
  @ApiProperty({ type: [RefundDto] }) refunds!: RefundDto[];
  @ApiProperty({ type: RefundSummaryDto }) refundSummary!: RefundSummaryDto;
  @ApiProperty({ type: [PayoutStateDto] }) payoutAttempts!: PayoutStateDto[];
  @ApiProperty({ type: () => RemittanceRecipientSnapshotDto })
  recipientSnapshot!: RemittanceRecipientSnapshotDto;
  @ApiProperty(currencyAmount) receiveAmountCny!: string;
  @ApiProperty(currencyAmount) confirmedRate!: string;
  @ApiProperty(currencyAmount) adminFeeCny!: string;
  @ApiProperty(timestamp) ratesRecordAt!: string;
  @ApiProperty({
    ...timestamp,
    nullable: true,
    description:
      'Legacy Bill-level hint; use payments[].replacementDueAt for eligibility.',
  })
  resubmissionDueAt!: string | null;
  @ApiProperty({ ...timestamp, nullable: true }) topUpDueAt!: string | null;
  @ApiProperty({
    ...timestamp,
    nullable: true,
    description:
      'Exclusive deadline for new proof on an awaiting Bill. Null for paid, expired without proof, or historical Bills. Check availableActions; an elapsed deadline does not invalidate evidence already received. Replacement has its own deadline.',
  })
  paymentDueAt!: string | null;
  @ApiProperty({ type: RemittancePaymentSummaryDto })
  paymentSummary!: RemittancePaymentSummaryDto;
  @ApiProperty({ type: [RemittanceBillPaymentDto] })
  payments!: RemittanceBillPaymentDto[];
  @ApiProperty({ type: 'integer' }) version!: number;
}

export class RemittanceRequestCardDto extends RemittanceRequestFieldsDto {
  @ApiProperty(customerStatusProperty)
  customerStatus!: RemittanceCustomerStatus;
  @ApiProperty({ type: () => RemittanceBillCardDto, nullable: true })
  bill!: RemittanceBillCardDto | null;
}

class RecreateRemitDto {
  @ApiProperty({ ...uuid, nullable: true }) serviceId!: string | null;
  @ApiProperty({ type: () => RemittanceRecipientSnapshotDto })
  recipientSnapshot!: RemittanceRecipientSnapshotDto;
  @ApiProperty({ enum: ['CNY'] }) inputCurrency!: 'CNY';
  @ApiProperty(currencyAmount) inputAmount!: string;
}

export class RemittanceRequestDetailDto extends RemittanceRequestDetailsDto {
  @ApiProperty({ type: RecreateRemitDto, nullable: true })
  recreateRemit!: RecreateRemitDto | null;
  @ApiProperty(customerStatusProperty)
  customerStatus!: RemittanceCustomerStatus;
  @ApiProperty({ type: () => RemittanceBillDetailDto, nullable: true })
  bill!: RemittanceBillDetailDto | null;
  @ApiProperty({ type: [RemittanceBillDetailDto] })
  historicalBills!: RemittanceBillDetailDto[];
  @ApiProperty({ ...timestamp, nullable: true }) cancelledAt!: string | null;
  @ApiProperty({ type: String, nullable: true }) cancellationReason!:
    string | null;
  @ApiProperty(timestamp) serverTime!: string;
  @ApiProperty({
    type: [String],
    example: [],
    description:
      'Actions based on transaction state, serverTime, and customer or CRM access. Mutations recheck eligibility.',
  })
  availableActions!: string[];
}

class RemittanceActivityDto {
  @ApiProperty(uuid) id!: string;
  @ApiProperty({ ...uuid, nullable: true }) actorId!: string | null;
  @ApiProperty({ example: 'REQUEST_CREATED' }) action!: string;
  @ApiProperty({
    type: 'object',
    additionalProperties: true,
    description:
      'Original input, review changes, approval, or cancellation details.',
  })
  metadata!: object;
  @ApiProperty(timestamp) createdAt!: string;
}

export class CrmRemittanceRequestCardDto extends RemittanceRequestCardDto {
  @ApiProperty(uuid) customerId!: string;
}

export class CrmRemittanceRequestDetailDto extends RemittanceRequestDetailDto {
  @ApiProperty(uuid) customerId!: string;
  @ApiProperty({ ...uuid, nullable: true }) cancelledById!: string | null;
  @ApiProperty({ ...currencyAmount, nullable: true }) confirmedRate!:
    string | null;
  @ApiProperty({ type: String, pattern: '^\\d+$', nullable: true })
  previewTotalPayableIdr!: string | null;
  @ApiProperty({ type: () => [RemittanceActivityDto] })
  activities!: RemittanceActivityDto[];
}

class RemittanceRequestReadProviderDto extends RemittanceProviderSnapshotDto {
  @ApiProperty({
    type: String,
    format: 'uri',
    nullable: true,
    example: 'https://cdn.example.test/remittance-providers/example.webp',
    description: 'Current public master logo, or null when unavailable.',
  })
  logoUrl!: string | null;
}

class RemittanceRequestReadRecipientDto extends OmitType(
  RemittanceRecipientSnapshotDto,
  ['provider'],
) {
  @ApiProperty({
    type: () => RemittanceRequestReadProviderDto,
    nullable: true,
    description:
      'Transaction snapshot identity; null if not captured in legacy data.',
  })
  provider!: RemittanceRequestReadProviderDto | null;
}

export class RemittanceRequestReadDetailDto extends OmitType(
  RemittanceRequestDetailDto,
  ['recipientData'],
) {
  @ApiProperty({ type: () => RemittanceRequestReadRecipientDto })
  recipientData!: RemittanceRequestReadRecipientDto;
}

export class CrmRemittanceRequestReadDetailDto extends OmitType(
  CrmRemittanceRequestDetailDto,
  ['recipientData'],
) {
  @ApiProperty({ type: () => RemittanceRequestReadRecipientDto })
  recipientData!: RemittanceRequestReadRecipientDto;
}

class RemittanceRequestPaginationDto {
  @ApiProperty({ type: 'integer', minimum: 1, maximum: 1_000_000 })
  page!: number;
  @ApiProperty({ type: 'integer', minimum: 1, maximum: 100 }) limit!: number;
  @ApiProperty({ type: 'integer', minimum: 0 }) total!: number;
  @ApiProperty({ type: 'integer', minimum: 0 }) totalPages!: number;
}

export class RemittanceRequestListDto {
  @ApiProperty(timestamp) serverTime!: string;
  @ApiProperty({ type: () => [RemittanceRequestCardDto] })
  items!: RemittanceRequestCardDto[];
  @ApiProperty({ type: () => RemittanceRequestPaginationDto })
  pagination!: RemittanceRequestPaginationDto;
}

export class CrmRemittanceRequestListDto extends RemittanceRequestListDto {
  @ApiProperty({ type: () => [CrmRemittanceRequestCardDto] })
  declare items: CrmRemittanceRequestCardDto[];
}
