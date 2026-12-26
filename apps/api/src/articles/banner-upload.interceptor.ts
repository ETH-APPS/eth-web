import {
  BadRequestException,
  Injectable,
  PayloadTooLargeException,
  type CallHandler,
  type ExecutionContext,
} from '@nestjs/common';
import { FileFieldsInterceptor } from '@nestjs/platform-express';
import type { Request } from 'express';
import type { StorageEngine } from 'multer';
import { fieldValidationException } from '../http/validation-exception.js';
import { MAX_IMAGE_BYTES } from '../media/validate-image.js';

const bannerTextFields = new Set([
  'title',
  'description',
  'mobileImageAlt',
  'removeMobileImage',
  'linkUrl',
]);

// Nest's generic Multer size error drops the field name. Report it at the
// memory-storage boundary while retaining Multer's own hard stream limit.
export const bannerMemoryStorage: StorageEngine = {
  _handleFile(_req, file, callback) {
    const chunks: Buffer[] = [];
    let size = 0;
    let completed = false;
    const finish = (error?: Error) => {
      if (completed) return;
      completed = true;
      file.stream.off('data', collect);
      if (error) {
        chunks.length = 0;
        callback(error);
      } else {
        callback(null, { buffer: Buffer.concat(chunks, size), size });
      }
    };
    const collect = (chunk: Buffer) => {
      size += chunk.length;
      chunks.push(chunk);
    };

    // Busboy can signal the limit before delivering the final data chunk.
    // Finish before Multer latches its generic error for the same event.
    file.stream.prependOnceListener('limit', () => {
      finish(
        new PayloadTooLargeException({
          code: 'PAYLOAD_TOO_LARGE',
          message: 'File too large',
          fields: { [file.fieldname]: ['MAX_SIZE'] },
        }),
      );
    });
    file.stream.once('error', finish);
    file.stream.once('end', () => finish());
    file.stream.on('data', collect);
  },
  _removeFile(_req, file, callback) {
    Reflect.deleteProperty(file, 'buffer');
    callback(null);
  },
};

@Injectable()
export class BannerUploadInterceptor extends FileFieldsInterceptor(
  [
    { name: 'image', maxCount: 1 },
    { name: 'mobileImage', maxCount: 1 },
  ],
  {
    storage: bannerMemoryStorage,
    limits: {
      fileSize: MAX_IMAGE_BYTES,
      files: 2,
      fields: 5,
      parts: 7,
      fieldSize: 8 * 1024,
      fieldNameSize: 32,
      fieldNestingDepth: 0,
    },
  },
) {
  async intercept(context: ExecutionContext, next: CallHandler) {
    const request = context.switchToHttp().getRequest<Request>();
    try {
      return await super.intercept(context, {
        handle: () => {
          // Validate raw keys before class-transformer drops reserved keys.
          const invalid = Object.entries(request.body ?? {}).flatMap(
            ([field, value]) => {
              if (!bannerTextFields.has(field))
                return [[field, ['UNKNOWN_FIELD']]];
              if (
                request.is('multipart/form-data') &&
                typeof value !== 'string'
              )
                return [[field, ['INVALID_TYPE']]];
              return [];
            },
          );
          if (invalid.length)
            throw fieldValidationException(Object.fromEntries(invalid));
          return next.handle();
        },
      });
    } catch (error) {
      // Nest converts Multer's LIMIT_FIELD_VALUE to a BadRequestException.
      if (
        error instanceof BadRequestException &&
        error.message === 'Field value too long - linkUrl'
      ) {
        throw fieldValidationException({ linkUrl: ['MAX_LENGTH'] });
      }
      throw error;
    }
  }
}
