import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsDefined,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';
import { normalizeGlossaryKeyword } from '../glossary-keyword.js';

class GlossaryKeywordDto {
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
}

export class CreateGlossaryEntryDto extends GlossaryKeywordDto {
  @ApiPropertyOptional({
    type: String,
    format: 'uuid',
    nullable: true,
    description:
      'An already published article. Omit or send null for no target.',
  })
  @IsOptional()
  @IsUUID()
  articleId?: string | null;
}

export class UpdateGlossaryEntryDto extends GlossaryKeywordDto {
  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description: 'An already published article, or null to detach the target.',
  })
  @ValidateIf((_entry, value: unknown) => value !== null)
  @IsDefined()
  @IsUUID()
  articleId!: string | null;
}
