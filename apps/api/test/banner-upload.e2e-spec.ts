import { Readable } from 'node:stream';
import { HttpException } from '@nestjs/common';
import { ExecutionContextHost } from '@nestjs/core/helpers/execution-context-host.js';
import { lastValueFrom, of } from 'rxjs';
import { BannerUploadInterceptor } from '../src/articles/banner-upload.interceptor.js';
import { ArticleSidebarCtaUploadInterceptor } from '../src/articles/article-sidebar-cta-upload.interceptor.js';

const maxFileBytes = 5 * 1024 * 1024;
const boundary = 'banner-size-fixture';

function multipart(field: string, size: number, chunkSize: number) {
  const body = Buffer.concat([
    Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="${field}"; filename="fixture.png"\r\nContent-Type: image/png\r\n\r\n`,
    ),
    Buffer.alloc(size, 0x61),
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ]);
  const chunks = [];
  for (let offset = 0; offset < body.length; offset += chunkSize) {
    chunks.push(body.subarray(offset, offset + chunkSize));
  }
  // Supply the chunks directly to Multer, without HTTP/TCP re-chunking.
  return Object.assign(Readable.from(chunks), {
    headers: {
      'content-type': `multipart/form-data; boundary=${boundary}`,
      'content-length': String(body.length),
    },
    files: undefined as Record<string, Express.Multer.File[]> | undefined,
    file: undefined as Express.Multer.File | undefined,
    is: (type: string) => type === 'multipart/form-data',
  });
}

describe.each(['image', 'mobileImage'])('banner upload size: %s', (field) => {
  it.each([
    ['one buffer', Infinity],
    ['64 KiB chunks', 64 * 1024],
    ['1 KiB chunks', 1024],
  ] as const)(
    'accepts exactly 5 MiB and rejects one extra byte with %s',
    async (_label, chunkSize) => {
      const interceptor = new BannerUploadInterceptor();
      const handle = vi.fn(() => of('downstream upload'));
      const accepted = multipart(field, maxFileBytes, chunkSize);
      const response = await interceptor.intercept(
        new ExecutionContextHost([accepted]),
        { handle },
      );
      await expect(lastValueFrom(response)).resolves.toBe('downstream upload');
      expect(accepted.files?.[field]?.[0]?.size).toBe(maxFileBytes);
      expect(handle).toHaveBeenCalledTimes(1);
      handle.mockClear();

      const rejected = multipart(field, maxFileBytes + 1, chunkSize);
      const error: unknown = await Promise.resolve(
        interceptor.intercept(new ExecutionContextHost([rejected]), { handle }),
      ).catch((reason: unknown) => reason);
      expect(handle).not.toHaveBeenCalled();
      expect(error).toBeInstanceOf(HttpException);
      if (!(error instanceof HttpException))
        throw new Error('Expected HTTP exception');
      expect(error.getStatus()).toBe(413);
      expect(error.getResponse()).toEqual({
        code: 'PAYLOAD_TOO_LARGE',
        message: 'File too large',
        fields: { [field]: ['MAX_SIZE'] },
      });
    },
  );
});

it.each([Infinity, 64 * 1024, 1024])(
  'enforces the same sidebar CTA 5 MiB boundary with %s-byte chunks',
  async (chunkSize) => {
    const interceptor = new ArticleSidebarCtaUploadInterceptor();
    const handle = vi.fn(() => of('valid'));
    const accepted = multipart('image', maxFileBytes, chunkSize);
    const result = await interceptor.intercept(
      new ExecutionContextHost([accepted]),
      { handle },
    );
    await expect(lastValueFrom(result)).resolves.toBe('valid');
    expect(accepted.file?.size).toBe(maxFileBytes);
    handle.mockClear();
    const rejected = multipart('image', maxFileBytes + 1, chunkSize);
    const error: unknown = await Promise.resolve(
      interceptor.intercept(new ExecutionContextHost([rejected]), { handle }),
    ).catch((reason: unknown) => reason);
    expect(handle).not.toHaveBeenCalled();
    if (!(error instanceof HttpException))
      throw new Error('Expected HTTP exception');
    expect(error.getStatus()).toBe(413);
    expect(error.getResponse()).toMatchObject({
      code: 'PAYLOAD_TOO_LARGE',
      fields: { image: ['MAX_SIZE'] },
    });
  },
);
