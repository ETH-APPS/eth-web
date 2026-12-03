import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class ApiErrorDetailDto {
  @ApiProperty({ example: 'VALIDATION_ERROR' })
  code!: string;

  @ApiProperty({ example: 'Payload Validation Failed' })
  message!: string;

  @ApiPropertyOptional({
    type: 'object',
    additionalProperties: { type: 'array', items: { type: 'string' } },
    example: {
      email: ['INVALID_FORMAT'],
      'faq.items.0.answerHtml': ['UNSUPPORTED_HTML'],
    },
  })
  fields?: Record<string, string[]>;
}
