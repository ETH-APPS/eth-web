import { plainToInstance, Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsObject,
  IsString,
  Matches,
  MaxLength,
  MinLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { fieldValidationException } from '../../http/validation-exception.js';

const trimText = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class UpdateAuthorProfileDto {
  @ApiPropertyOptional({
    minLength: 1,
    maxLength: 180,
    pattern: '^[a-z0-9]+(?:-[a-z0-9]+)*$',
    description:
      'Unique author slug. Previous slugs stay reserved as public aliases.',
  })
  @ValidateIf((_object, value: unknown) => value !== undefined)
  @Transform(trimText)
  @IsString()
  @MinLength(1)
  @MaxLength(180)
  @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
  slug?: string;

  @ApiPropertyOptional({ minLength: 1, maxLength: 120 })
  @ValidateIf((_object, value: unknown) => value !== undefined)
  @Transform(trimText)
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  jobTitle?: string;

  @ApiPropertyOptional({ minLength: 1, maxLength: 2000 })
  @ValidateIf((_object, value: unknown) => value !== undefined)
  @Transform(trimText)
  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  bio?: string;

  @ApiPropertyOptional({
    maxLength: 2048,
    description:
      'HTTPS linkedin.com/in/ or www.linkedin.com/in/ URL; empty clears it',
  })
  @ValidateIf((_object, value: unknown) => value !== undefined)
  @Transform(trimText)
  @IsString()
  @MaxLength(2048)
  @Matches(/^$|^https:\/\/(?:www\.)?linkedin\.com\/in\/[^\s\\]+$/i)
  linkedinUrl?: string;
}

export class UpdateProfileDto {
  @ApiPropertyOptional({ minLength: 2, maxLength: 100 })
  @ValidateIf((_object, value: unknown) => value !== undefined)
  @Transform(trimText)
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  firstName?: string;

  @ApiPropertyOptional({ type: String, maxLength: 100, nullable: true })
  @ValidateIf(
    (_object, value: unknown) => value !== undefined && value !== null,
  )
  @Transform(trimText)
  @IsString()
  @MaxLength(100)
  lastName?: string | null;

  @ApiPropertyOptional({ type: () => UpdateAuthorProfileDto })
  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsObject()
  @ValidateNested()
  @Type(() => UpdateAuthorProfileDto)
  authorProfile?: UpdateAuthorProfileDto;

  @ApiPropertyOptional({
    description: 'Cannot be true when an avatar is uploaded',
  })
  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsBoolean()
  removeAvatar?: boolean;
}

function parseProfile(value: unknown): UpdateProfileDto {
  if (typeof value !== 'string') {
    throw fieldValidationException({ profile: ['INVALID_TYPE'] });
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    throw fieldValidationException({ profile: ['INVALID_JSON'] });
  }
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw fieldValidationException({ profile: ['INVALID_TYPE'] });
  }
  return plainToInstance(UpdateProfileDto, parsed);
}

export class UpdateProfileMultipartDto {
  @ValidateIf((_object, value: unknown) => value !== undefined)
  @Transform(({ value }: { value: unknown }) => parseProfile(value))
  @IsObject()
  @ValidateNested()
  profile?: UpdateProfileDto;
}
