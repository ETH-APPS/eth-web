import { ApiProperty } from '@nestjs/swagger';

const decimal = { type: String, pattern: '^\\d+\\.\\d{2}$' };
const timestamp = { type: String, format: 'date-time' };

class RmbRateQuoteDto {
  @ApiProperty({ enum: ['bca'] }) bankCode!: 'bca';
  @ApiProperty({ enum: ['CNH'] }) currency!: 'CNH';
  @ApiProperty({ enum: ['IDR'] }) quoteCurrency!: 'IDR';
  @ApiProperty({ enum: ['tt-counter'] }) rateType!: 'tt-counter';
  @ApiProperty(timestamp) sourceFetchedAt!: string;
  @ApiProperty(timestamp) validUntil!: string;
}

export class PublicRmbRateDto extends RmbRateQuoteDto {
  @ApiProperty({ ...decimal, example: '2931.15' }) estimatedRate!: string;
  @ApiProperty({ ...decimal, enum: ['50.00'] }) adminFeeRmb!: '50.00';
  @ApiProperty({ example: 'e1dcc78e-0e71-4a5e-ad44-933643bfb9ce:1' })
  snapshotVersion!: string;
}

class RmbRateSourceDto extends RmbRateQuoteDto {
  @ApiProperty({ ...decimal, example: '2841.15' }) sellRate!: string;
  @ApiProperty(timestamp) receivedAt!: string;
}

class RmbRateScheduleDto {
  @ApiProperty({ enum: ['Asia/Jakarta'] }) timezone!: 'Asia/Jakarta';
  @ApiProperty({
    type: 'array',
    items: { type: 'integer' },
    example: [1, 2, 3, 4, 5],
  })
  weekdays!: readonly number[];
  @ApiProperty({ type: [String], example: ['09:00', '11:00', '14:00'] })
  times!: readonly string[];
}

export class CmsRmbRateDto {
  @ApiProperty({ type: 'integer', example: 90 }) marginRupiah!: number;
  @ApiProperty({ type: 'integer', example: 1 }) marginVersion!: number;
  @ApiProperty(timestamp) marginUpdatedAt!: string;
  @ApiProperty({ type: String, nullable: true, format: 'uuid' })
  marginUpdatedById!: string | null;
  @ApiProperty({ enum: ['AVAILABLE', 'UNAVAILABLE', 'EXPIRED'] })
  sourceStatus!: 'AVAILABLE' | 'UNAVAILABLE' | 'EXPIRED';
  @ApiProperty({ type: () => RmbRateSourceDto, nullable: true })
  source!: RmbRateSourceDto | null;
  @ApiProperty({
    ...decimal,
    nullable: true,
    description: 'Preview only when the source is expired',
  })
  effectiveRate!: string | null;
  @ApiProperty({ type: () => RmbRateScheduleDto })
  schedule!: RmbRateScheduleDto;
}
