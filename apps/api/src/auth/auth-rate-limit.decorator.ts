import { applyDecorators, SetMetadata } from '@nestjs/common';
import { ApiErrorResponse } from '../openapi/api-error-response.decorator.js';
import { AUTH_RATE_LIMIT_ACTION } from './auth-rate-limit.guard.js';
import type { AuthRateLimitAction } from './auth-rate-limit.service.js';

export function AuthRateLimit(action: AuthRateLimitAction) {
  return applyDecorators(
    SetMetadata(AUTH_RATE_LIMIT_ACTION, action),
    ApiErrorResponse(429, {
      description:
        'AUTH_RATE_LIMITED; retry after the Retry-After header (seconds)',
      headers: {
        'Retry-After': {
          description: 'Seconds until the limit resets',
          schema: { type: 'integer', minimum: 1 },
        },
      },
      cases: {
        rateLimited: {
          code: 'AUTH_RATE_LIMITED',
          message: 'Too many authentication requests',
        },
      },
    }),
  );
}
