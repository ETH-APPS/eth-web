import {
  ApiProperty,
  ApiPropertyOptional,
  getSchemaPath,
} from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsObject,
  IsString,
  MaxLength,
  MinLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';

const trimText = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export function nullableFaqSchema(model: Function) {
  // OpenAPI 3.0: nullable on an allOf wrapper does not make its ref nullable.
  return {
    type: 'object' as const,
    nullable: true,
    additionalProperties: true,
    anyOf: [
      { $ref: getSchemaPath(model) },
      { type: 'object', nullable: true, enum: [null] },
    ],
  };
}

export class ArticleFaqItemDto {
  @ApiProperty({ minLength: 1, maxLength: 300 })
  @Transform(trimText)
  @IsString()
  @MinLength(1)
  @MaxLength(300)
  question!: string;

  @ApiProperty({
    maxLength: 10000,
    description:
      'Nonempty text after sanitization. Allowed tags: p, strong, em, br, a, ul, ol, li. No attributes except href, target and rel on a. Use absolute HTTP(S) URLs with a hostname or paths starting with a single slash; no whitespace, control characters or backslashes. The server sets target="_blank" and rel="noopener noreferrer".',
    example: '<p>See the <a href="/artikel/panduan">shipping guide</a>.</p>',
  })
  @IsString()
  @MaxLength(10000)
  answerHtml!: string;
}

export class ArticleFaqDto {
  @ApiProperty({ minLength: 1, maxLength: 180 })
  @Transform(trimText)
  @IsString()
  @MinLength(1)
  @MaxLength(180)
  subtitle!: string;

  @ApiPropertyOptional({
    maxLength: 1000,
    description:
      'Optional plain text. Omit or send blank text to remove the description when replacing a FAQ.',
  })
  @Transform(trimText)
  @ValidateIf((_, value) => value !== undefined)
  @IsString()
  @MaxLength(1000)
  description?: string;

  @ApiProperty({ type: () => [ArticleFaqItemDto], minItems: 1, maxItems: 20 })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(20)
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => ArticleFaqItemDto)
  items!: ArticleFaqItemDto[];
}

class ArticleFaqItemResponseDto {
  @ApiProperty({ minLength: 1, maxLength: 300 })
  question!: string;

  @ApiProperty({
    description:
      'Sanitized HTML. Link attributes are normalized by the server.',
  })
  answerHtml!: string;
}

export class ArticleFaqResponseDto extends ArticleFaqDto {
  @ApiPropertyOptional({ minLength: 1, maxLength: 1000 })
  declare description?: string;

  @ApiProperty({
    type: () => [ArticleFaqItemResponseDto],
    minItems: 1,
    maxItems: 20,
  })
  declare items: ArticleFaqItemResponseDto[];
}

class DraftFaqItemDto {
  @ApiPropertyOptional({ maxLength: 300 })
  @ValidateIf((_, value) => value !== undefined)
  @IsString()
  @MaxLength(300)
  question?: string;

  @ApiPropertyOptional({
    maxLength: 10000,
    description: 'Raw HTML; untrusted until publish',
  })
  @ValidateIf((_, value) => value !== undefined)
  @IsString()
  @MaxLength(10000)
  answerHtml?: string;
}

export class DraftFaqDto {
  @ApiPropertyOptional({ maxLength: 180 })
  @ValidateIf((_, value) => value !== undefined)
  @IsString()
  @MaxLength(180)
  subtitle?: string;

  @ApiPropertyOptional({ maxLength: 1000 })
  @ValidateIf((_, value) => value !== undefined)
  @IsString()
  @MaxLength(1000)
  description?: string;

  @ApiPropertyOptional({ type: () => [DraftFaqItemDto], maxItems: 20 })
  @ValidateIf((_, value) => value !== undefined)
  @IsArray()
  @ArrayMaxSize(20)
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => DraftFaqItemDto)
  items?: DraftFaqItemDto[];
}
