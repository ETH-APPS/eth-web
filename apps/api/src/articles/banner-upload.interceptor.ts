import { PayloadTooLargeException } from '@nestjs/common';
import { FileFieldsInterceptor } from '@nestjs/platform-express';
import type { StorageEngine } from 'multer';
import { MAX_IMAGE_BYTES } from '../media/validate-image.js';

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

export const BannerUploadInterceptor = FileFieldsInterceptor(
  [
    { name: 'image', maxCount: 1 },
    { name: 'mobileImage', maxCount: 1 },
  ],
  {
    storage: bannerMemoryStorage,
    limits: {
      fileSize: MAX_IMAGE_BYTES,
      files: 2,
      fields: 4,
      parts: 6,
      fieldSize: 4 * 1024,
      fieldNameSize: 32,
      fieldNestingDepth: 0,
    },
  },
);
