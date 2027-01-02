import { ApiResponse } from '@nestjs/swagger';
import type { ApiErrorDetailDto } from './api-error-detail.dto.js';
import { ApiErrorResponseDto } from './api-error-response.dto.js';

type ErrorExample = Pick<ApiErrorDetailDto, 'code' | 'message' | 'fields'>;

const defaults = {
  401: {
    missingToken: { code: 'UNAUTHORIZED', message: 'Authentication required' },
    invalidToken: { code: 'UNAUTHORIZED', message: 'Invalid access token' },
  },
  403: {
    insufficientAccess: { code: 'FORBIDDEN', message: 'Insufficient access' },
  },
  413: { fileTooLarge: { code: 'HTTP_ERROR', message: 'File too large' } },
  415: {
    multipartRequired: {
      code: 'HTTP_ERROR',
      message: 'Multipart form data required',
    },
  },
  500: {
    internalError: { code: 'INTERNAL_ERROR', message: 'Internal Server Error' },
  },
  503: {
    unavailable: { code: 'INTERNAL_ERROR', message: 'Internal Server Error' },
  },
} satisfies Partial<Record<number, Record<string, ErrorExample>>>;

type ErrorStatus = 400 | 401 | 403 | 404 | 409 | 413 | 415 | 429 | 500 | 503;
type Options = Pick<Parameters<typeof ApiResponse>[0], 'headers'> & {
  description?: string;
};
const requestId = '0f24a86d-37d4-4bb5-a987-042d79430376';

/** Describe an existing HTTP error without tying examples to the shared schema. */
export function ApiErrorResponse(
  status: keyof typeof defaults,
  options?: Options,
): ReturnType<typeof ApiResponse>;
export function ApiErrorResponse(
  status: ErrorStatus,
  options: Options & { cases: Record<string, ErrorExample> },
): ReturnType<typeof ApiResponse>;
export function ApiErrorResponse(
  status: ErrorStatus,
  options: Options & { cases?: Record<string, ErrorExample> } = {},
) {
  const { cases, ...metadata } = options;
  const errors = cases ?? defaults[status as keyof typeof defaults];
  const examples = Object.fromEntries(
    Object.entries(errors).map(([name, error]) => [
      name,
      {
        summary: error.message,
        value: { request_id: requestId, error },
      },
    ]),
  );
  return ApiResponse({
    status,
    type: ApiErrorResponseDto,
    ...metadata,
    examples,
  });
}

export function validationExample(
  fields: NonNullable<ApiErrorDetailDto['fields']>,
): ErrorExample {
  return {
    code: 'VALIDATION_ERROR',
    message: 'Payload Validation Failed',
    fields,
  };
}

export const invalidUuidExample = {
  code: 'BAD_REQUEST',
  message: 'Validation failed (uuid is expected)',
};

export function notFoundExample(message: string): ErrorExample {
  return { code: 'NOT_FOUND', message };
}
