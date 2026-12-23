import { ApiProperty } from '@nestjs/swagger';

export class AuthorSlugResponseDto {
  @ApiProperty({ description: 'Current canonical author slug' })
  slug!: string;
}
