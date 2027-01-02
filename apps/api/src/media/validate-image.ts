import sharp from 'sharp';
import { fieldValidationException } from '../http/validation-exception.js';

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const imageFormats = {
  jpeg: { extension: 'jpg', mimeType: 'image/jpeg' },
  png: { extension: 'png', mimeType: 'image/png' },
  webp: { extension: 'webp', mimeType: 'image/webp' },
} as const;
const acceptedMimeTypes = new Set<string>(
  Object.values(imageFormats).map(({ mimeType }) => mimeType),
);

export async function validateImage(
  file: Express.Multer.File | undefined,
  field: string,
  options: { strictStill?: boolean } = {},
) {
  if (!file) throw fieldValidationException({ [field]: ['REQUIRED'] });
  if (file.size > MAX_IMAGE_BYTES) {
    throw fieldValidationException({ [field]: ['MAX_SIZE'] });
  }
  if (!acceptedMimeTypes.has(file.mimetype)) {
    throw fieldValidationException({ [field]: ['UNSUPPORTED_FORMAT'] });
  }

  let metadata: Awaited<ReturnType<ReturnType<typeof sharp>['metadata']>>;
  const decodeOptions = {
    failOn: options.strictStill ? 'warning' : 'error',
    limitInputPixels: 40_000_000,
  } as const;
  try {
    metadata = await sharp(file.buffer, decodeOptions).metadata();
  } catch {
    throw fieldValidationException({ [field]: ['INVALID_IMAGE'] });
  }
  const format = metadata.format as keyof typeof imageFormats | undefined;
  const details = format ? imageFormats[format] : undefined;
  if (
    !details ||
    details.mimeType !== file.mimetype ||
    (options.strictStill && (metadata.pages ?? 1) > 1) ||
    !metadata.width ||
    !metadata.height
  ) {
    throw fieldValidationException({ [field]: ['UNSUPPORTED_FORMAT'] });
  }
  try {
    // Metadata alone can accept truncated files whose pixels cannot be decoded.
    await sharp(file.buffer, decodeOptions).stats();
  } catch {
    throw fieldValidationException({ [field]: ['INVALID_IMAGE'] });
  }
  return { file, ...details, width: metadata.width, height: metadata.height };
}
