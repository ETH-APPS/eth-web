import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

export const cargoRateModes = ['MANUAL', 'FIXED', 'DROPDOWN'] as const;
export type CargoRateMode = (typeof cargoRateModes)[number];

export class CargoRateOptionDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  id!: string;

  @ApiProperty({ maxLength: 80 })
  @IsString()
  @MaxLength(80)
  label!: string;

  @ApiProperty({ minimum: 1, maximum: 2_147_483_647 })
  @IsInt()
  @Min(1)
  @Max(2_147_483_647)
  price!: number;
}

export class UpdateCargoRateDto {
  @ApiProperty({ enum: cargoRateModes })
  @IsIn(cargoRateModes)
  mode!: CargoRateMode;

  @ApiProperty({
    type: Number,
    nullable: true,
    minimum: 1,
    maximum: 2_147_483_647,
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(2_147_483_647)
  fixedPrice!: number | null;

  @ApiProperty({ type: [CargoRateOptionDto], maxItems: 20 })
  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => CargoRateOptionDto)
  options!: CargoRateOptionDto[];

  @ApiProperty({ minimum: 1 })
  @IsInt()
  @Min(1)
  @Max(2_147_483_647)
  expectedVersion!: number;
}

export class CargoRateDto {
  @ApiProperty({ enum: ['FCL', 'LCL', 'AIR'] })
  service!: 'FCL' | 'LCL' | 'AIR';

  @ApiProperty({ enum: cargoRateModes })
  mode!: CargoRateMode;

  @ApiProperty({ type: Number, nullable: true })
  fixedPrice!: number | null;

  @ApiProperty({ type: [CargoRateOptionDto] })
  options!: CargoRateOptionDto[];

  @ApiProperty({ minimum: 1 })
  version!: number;

  @ApiProperty({ format: 'date-time' })
  updatedAt!: string;
}
