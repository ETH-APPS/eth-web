import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsString, IsUUID, MaxLength, MinLength } from 'class-validator';
import { normalizeGlossaryKeyword } from '../glossary-keyword.js';

export class SaveGlossaryEntryDto {
  @ApiProperty({
    example: 'Sea Freight',
    minLength: 1,
    maxLength: 180,
    description:
      'Plain text; NFKC, trim and collapsed whitespace before length validation. Unique ignoring case.',
  })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? normalizeGlossaryKeyword(value) : value,
  )
  @IsString()
  @MinLength(1)
  @MaxLength(180)
  keyword!: string;

  @ApiProperty({
    format: 'uuid',
    description: 'An existing article with publishedAt <= request time.',
  })
  @IsUUID()
  articleId!: string;
}
