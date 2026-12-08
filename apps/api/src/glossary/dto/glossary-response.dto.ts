import { ApiExtraModels, ApiProperty, getSchemaPath } from '@nestjs/swagger';

export class GlossaryArticleResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  slug!: string;

  @ApiProperty()
  title!: string;
}

@ApiExtraModels(GlossaryArticleResponseDto)
export class GlossaryEntryResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ minLength: 1, maxLength: 180 })
  keyword!: string;

  @ApiProperty({
    pattern: '^[A-Z#]$',
    description:
      'Derived from the first character after simple Latin accent folding; otherwise #.',
  })
  letter!: string;

  @ApiProperty({
    description: 'Article target, or null when the keyword has no target.',
    oneOf: [
      { $ref: getSchemaPath(GlossaryArticleResponseDto) },
      { type: 'object', nullable: true, enum: [null] },
    ],
  })
  article!: GlossaryArticleResponseDto | null;
}

export class GlossaryPaginationResponseDto {
  @ApiProperty({ minimum: 1 })
  page!: number;

  @ApiProperty({ minimum: 1, maximum: 100 })
  limit!: number;

  @ApiProperty({ minimum: 0 })
  total!: number;

  @ApiProperty({ minimum: 0 })
  totalPages!: number;
}

export class GlossaryListResponseDto {
  @ApiProperty({ type: () => GlossaryEntryResponseDto, isArray: true })
  items!: GlossaryEntryResponseDto[];

  @ApiProperty({ type: () => GlossaryPaginationResponseDto })
  pagination!: GlossaryPaginationResponseDto;
}
