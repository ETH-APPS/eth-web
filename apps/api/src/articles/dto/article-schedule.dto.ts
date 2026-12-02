import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsISO8601, Matches, ValidateIf } from 'class-validator';

export class ArticleScheduleDto {
  @ApiPropertyOptional({
    type: String,
    format: 'date-time',
    description:
      'Future publication time with an explicit UTC offset (or Z). Omit to publish immediately.',
  })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsISO8601({ strict: true, strictSeparator: true })
  @Matches(
    /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/,
  )
  scheduledAt?: string;
}
