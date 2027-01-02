import {
  Body,
  Controller,
  Get,
  Header,
  Headers,
  Patch,
  Param,
  UnsupportedMediaTypeException,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBody,
  ApiConsumes,
  ApiExtraModels,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { AuthUser } from '../auth/auth-user.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { AuthUserResponseDto } from '../auth/dto/auth-user-response.dto.js';
import { CmsAccess } from '../articles/cms-access.decorator.js';
import { MAX_IMAGE_BYTES } from '../media/validate-image.js';
import { ApiDataResponse } from '../openapi/api-data-response.decorator.js';
import {
  ApiErrorResponse,
  validationExample,
  notFoundExample,
} from '../openapi/api-error-response.decorator.js';
import {
  UpdateProfileDto,
  UpdateProfileMultipartDto,
} from './dto/update-profile.dto.js';
import { ProfileService } from './profile.service.js';
import { AuthorSlugResponseDto } from './dto/author-slug-response.dto.js';

@Controller()
@ApiTags('CMS profile')
export class ProfileController {
  constructor(private readonly profiles: ProfileService) {}

  @Get('authors/:slug')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Resolve a current or previous author slug to its canonical slug',
  })
  @ApiDataResponse(200, AuthorSlugResponseDto)
  @ApiErrorResponse(404, {
    cases: { notFound: notFoundExample('Author not found') },
  })
  resolveSlug(@Param('slug') slug: string) {
    return this.profiles.resolveSlug(slug);
  }

  @Patch('cms/profile')
  @CmsAccess()
  @Header('Cache-Control', 'no-store')
  @UseInterceptors(
    FileInterceptor('avatar', {
      limits: {
        fileSize: MAX_IMAGE_BYTES,
        files: 1,
        fields: 1,
        fieldSize: 64 * 1024,
        parts: 3,
      },
    }),
  )
  @ApiConsumes('multipart/form-data')
  @ApiExtraModels(UpdateProfileDto)
  @ApiOperation({
    summary: 'Update the current CMS account and avatar in one request',
    description:
      'Send profile as a JSON string and/or avatar as a JPEG, PNG, or WebP file up to 5 MiB. Omitted fields are preserved. The JSON supports removeAvatar: true instead of a new file. Only an existing author profile can be edited. Author slug changes preserve reserved previous aliases; email and permissions cannot be changed. Database changes are atomic; object cleanup is best effort.',
  })
  @ApiBody({
    schema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        profile: {
          type: 'string',
          description:
            'JSON-encoded UpdateProfileDto (see schema below); at most 64 KiB',
          example:
            '{"firstName":"Widya","authorProfile":{"bio":"Panduan impor."}}',
        },
        avatar: { type: 'string', format: 'binary' },
      },
    },
  })
  @ApiDataResponse(200, AuthUserResponseDto)
  @ApiErrorResponse(400, {
    cases: { validation: validationExample({ avatar: ['INVALID_IMAGE'] }) },
  })
  @ApiErrorResponse(409, {
    cases: {
      authorRequired: {
        code: 'AUTHOR_PROFILE_REQUIRED',
        message: 'Set up the author profile before editing author details',
      },
      slugTaken: {
        code: 'AUTHOR_SLUG_CONFLICT',
        message:
          'This author slug is already used or reserved by an earlier URL',
        fields: { 'profile.authorProfile.slug': ['ALREADY_USED'] },
      },
    },
  })
  @ApiErrorResponse(413)
  @ApiErrorResponse(415)
  @ApiErrorResponse(503, {
    cases: {
      avatarStorageUnavailable: {
        code: 'AVATAR_STORAGE_UNAVAILABLE',
        message: 'Internal Server Error',
      },
    },
  })
  update(
    @CurrentUser() user: AuthUser,
    @Body() input: UpdateProfileMultipartDto,
    @Headers('content-type') contentType: string | undefined,
    @UploadedFile() avatar?: Express.Multer.File,
  ) {
    if (!contentType?.toLowerCase().startsWith('multipart/form-data;')) {
      throw new UnsupportedMediaTypeException('Multipart form data required');
    }
    return this.profiles.update(user, input.profile ?? {}, avatar);
  }
}
