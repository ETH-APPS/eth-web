import { ApiProperty } from '@nestjs/swagger';
import { IsInt, Max, Min } from 'class-validator';

export class UpdateRmbRateDto {
  @ApiProperty({
    type: 'integer',
    minimum: 0,
    maximum: 2_147_483_647,
    example: 100,
  })
  @IsInt()
  @Min(0)
  @Max(2_147_483_647)
  marginRupiah!: number;

  @ApiProperty({ type: 'integer', minimum: 1, example: 1 })
  @IsInt()
  @Min(1)
  expectedVersion!: number;
}
