import { ApiProperty } from '@nestjs/swagger';
import { IsInt, Min } from 'class-validator';

export class PublishArticleDraftDto {
  @ApiProperty({
    minimum: 1,
    description:
      'Version draft yang dilihat client. Kalau sudah berubah (autosave terlambat atau tab lain) server membalas 409 supaya yang dipublish tidak versi basi',
  })
  @IsInt()
  @Min(1)
  version!: number;
}