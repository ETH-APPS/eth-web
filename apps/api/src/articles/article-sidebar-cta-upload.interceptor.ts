import {
  Injectable,
  UnsupportedMediaTypeException,
  type CallHandler,
  type ExecutionContext,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Request } from 'express';
import { fieldValidationException } from '../http/validation-exception.js';
import { MAX_IMAGE_BYTES } from '../media/validate-image.js';
import { bannerMemoryStorage } from './banner-upload.interceptor.js';

const textFields = new Set(['version', 'imageAlt', 'linkUrl', 'openInNewTab']);

@Injectable()
export class ArticleSidebarCtaUploadInterceptor extends FileInterceptor(
  'image',
  {
    storage: bannerMemoryStorage,
    limits: {
      fileSize: MAX_IMAGE_BYTES,
      files: 1,
      fields: 4,
      parts: 5,
      fieldSize: 8 * 1024,
      fieldNameSize: 32,
      fieldNestingDepth: 0,
    },
  },
) {
  intercept(context: ExecutionContext, next: CallHandler) {
    const request = context.switchToHttp().getRequest<Request>();
    if (!request.is('multipart/form-data')) {
      throw new UnsupportedMediaTypeException('Multipart form data required');
    }
    return super.intercept(context, {
      handle: () => {
        // Check raw keys before DTO transformation can silently drop reserved names.
        const invalid = Object.entries(request.body ?? {}).flatMap(
          ([field, value]) => {
            if (!textFields.has(field)) return [[field, ['UNKNOWN_FIELD']]];
            if (typeof value !== 'string') return [[field, ['INVALID_TYPE']]];
            return [];
          },
        );
        if (invalid.length)
          throw fieldValidationException(Object.fromEntries(invalid));
        return next.handle();
      },
    });
  }
}
