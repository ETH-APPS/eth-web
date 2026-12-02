import type { NestExpressApplication } from '@nestjs/platform-express';

export function configureHttp(app: NestExpressApplication) {
  // Up to 500,000 HTML characters plus JSON escaping and multibyte text.
  app.useBodyParser('json', { limit: '4mb' });
}
