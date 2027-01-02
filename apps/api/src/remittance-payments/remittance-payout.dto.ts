import { ApiProperty } from '@nestjs/swagger';
import { Transform, type TransformFnParams } from 'class-transformer';
import {
  Equals,
  IsInt,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { RemittancePayoutStatus } from '../generated/prisma/enums.js';

const uuid = { type: String, format: 'uuid' } as const;
const time = { type: String, format: 'date-time' } as const;
const trim = ({ value }: TransformFnParams): unknown =>
  typeof value === 'string' ? value.trim() : value;
const nonEmptyText = /^[^\p{Cc}]+$/u;

export class PayoutVersionDto {
  @ApiProperty({ type: 'integer', minimum: 1, maximum: 2147483647 })
  @IsInt()
  @Min(1)
  @Max(2147483647)
  expectedVersion!: number;
}

export class PayoutUnknownDto extends PayoutVersionDto {
  @ApiProperty({ minLength: 1, maxLength: 500 })
  @Transform(trim)
  @IsString()
  @MaxLength(500)
  @Matches(nonEmptyText)
  reason!: string;
}

export class PayoutFailDto extends PayoutUnknownDto {
  @ApiProperty({
    type: Boolean,
    enum: [true],
    description: 'CS reconciled and confirmed the transfer did not succeed.',
  })
  @Equals(true)
  confirmedFailed!: true;
}

export class PayoutSucceedDto extends PayoutVersionDto {
  @Transform(({ value }: TransformFnParams): unknown =>
    typeof value === 'string' && /^[1-9]\d{0,9}$/.test(value)
      ? Number(value)
      : value,
  )
  declare expectedVersion: number;

  @Transform(trim)
  @IsString()
  @MaxLength(180)
  @Matches(nonEmptyText)
  transferReference!: string;
}

export class PayoutDocumentDto {
  @ApiProperty(uuid) id!: string;
  @ApiProperty(uuid) payoutAttemptId!: string;
  @ApiProperty({ type: 'integer' }) attemptNo!: number;
  @ApiProperty({ enum: RemittancePayoutStatus })
  attemptStatus!: RemittancePayoutStatus;
  @ApiProperty({ enum: ['COMPANY_TO_RECIPIENT'] })
  direction!: 'COMPANY_TO_RECIPIENT';
  @ApiProperty(time) uploadedAt!: string;
  @ApiProperty() mimeType!: string;
  @ApiProperty({ type: 'integer' }) sizeBytes!: number;
  @ApiProperty() contentPath!: string;
}

export class PayoutStateDto {
  @ApiProperty(uuid) id!: string;
  @ApiProperty(uuid) billId!: string;
  @ApiProperty({ type: 'integer' }) attemptNo!: number;
  @ApiProperty({ enum: RemittancePayoutStatus })
  status!: RemittancePayoutStatus;
  @ApiProperty({ ...uuid, nullable: true }) processedById!: string | null;
  @ApiProperty({ type: String, nullable: true }) transferReference!:
    string | null;
  @ApiProperty({ type: String, nullable: true }) failureReason!: string | null;
  @ApiProperty({ ...time, nullable: true }) completedAt!: string | null;
  @ApiProperty({ type: 'integer' }) version!: number;
  @ApiProperty({ type: 'integer' }) billVersion!: number;
  @ApiProperty(time) createdAt!: string;
  @ApiProperty(time) updatedAt!: string;
  @ApiProperty({ type: 'object', additionalProperties: true })
  recipientSnapshot!: object;
  @ApiProperty() receiveAmountCny!: string;
  @ApiProperty({ type: [String] }) availableActions!: string[];
}

export class PayoutResultDto extends PayoutStateDto {
  @ApiProperty({ type: [PayoutDocumentDto] }) proofs!: PayoutDocumentDto[];
}
