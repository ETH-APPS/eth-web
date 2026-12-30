import type { INestApplication } from '@nestjs/common';
import type {
  OpenAPIObject,
  ReferenceObject,
  SchemaObject,
} from '@nestjs/swagger';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { setupApiDocs } from '../src/openapi/setup-api-docs.js';

function resolveLocal<T>(doc: OpenAPIObject, value: T | ReferenceObject): T {
  if (
    value &&
    typeof value === 'object' &&
    '$ref' in value &&
    typeof value.$ref === 'string'
  ) {
    expect(value.$ref).toMatch(/^#\//);
    const target = value.$ref
      .slice(2)
      .split('/')
      .reduce<unknown>((current, token) => {
        const key = token.replaceAll('~1', '/').replaceAll('~0', '~');
        return (current as Record<string, unknown>)[key];
      }, doc);
    expect(target).toBeDefined();
    return resolveLocal(doc, target as T | ReferenceObject);
  }
  return value as T;
}

function schemaShape(
  doc: OpenAPIObject,
  schema: SchemaObject | ReferenceObject,
): SchemaObject {
  const { allOf, ...shape } = resolveLocal<SchemaObject>(doc, schema);
  return (allOf ?? []).reduce<SchemaObject>((result, part) => {
    const next = schemaShape(doc, part);
    return {
      ...result,
      ...next,
      properties: { ...result.properties, ...next.properties },
      required: [
        ...new Set([...(result.required ?? []), ...(next.required ?? [])]),
      ],
    };
  }, shape);
}

function schemaExample(
  doc: OpenAPIObject,
  schema: SchemaObject | ReferenceObject,
): unknown {
  const shape = schemaShape(doc, schema);
  if (shape.example !== undefined) return shape.example;
  if (shape.properties)
    return Object.fromEntries(
      Object.entries(shape.properties).map(([key, part]) => [
        key,
        schemaExample(doc, part),
      ]),
    );
  return (
    shape.default ??
    shape.enum?.[0] ??
    (shape.type === 'string' ? 'string' : undefined)
  );
}

const compatibleCodes: Record<string, readonly string[]> = {
  '400': ['VALIDATION_ERROR', 'BAD_REQUEST', 'TERMS_ACCEPTANCE_REQUIRED'],
  '401': ['UNAUTHORIZED', 'INVALID_GOOGLE_TOKEN'],
  '403': ['FORBIDDEN'],
  '404': ['NOT_FOUND'],
  '409': [
    'CONFLICT',
    'ACCOUNT_LINK_REQUIRED',
    'GOOGLE_EMAIL_MISMATCH',
    'AUTHOR_PROFILE_REQUIRED',
    'AUTHOR_SLUG_CONFLICT',
    'GUIDE_VERSION_CONFLICT',
    'GLOSSARY_KEYWORD_CONFLICT',
    'RMB_MARGIN_VERSION_CONFLICT',
    'CARGO_RATE_VERSION_CONFLICT',
    'MEDIA_IN_USE',
    'CATEGORY_CONFLICT',
    'CATEGORY_IN_USE',
    'TAG_CONFLICT',
    'TAG_IN_USE',
    'BANNER_IN_USE',
  ],
  '413': ['HTTP_ERROR', 'PAYLOAD_TOO_LARGE'],
  '415': ['HTTP_ERROR'],
  '429': ['AUTH_RATE_LIMITED'],
  '500': ['INTERNAL_ERROR'],
  '503': [
    'INTERNAL_ERROR',
    'GOOGLE_AUTH_NOT_CONFIGURED',
    'RMB_RATE_UNAVAILABLE',
    'RMB_RATE_EXPIRED',
    'AVATAR_STORAGE_UNAVAILABLE',
    'REMITTANCE_RECIPIENT_V2_DISABLED',
  ],
};

describe('OpenAPI error examples', () => {
  let app: INestApplication;

  beforeAll(async () => {
    expect(new URL(process.env.DATABASE_URL ?? 'about:blank').pathname).toMatch(
      /_test$/,
    );
    const module = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = module.createNestApplication();
    setupApiDocs(app);
    await app.init();
  });

  afterAll(async () => app?.close());

  it('checks the effective JSON error examples and schema on every documented operation', async () => {
    const doc = (
      await request(app.getHttpServer()).get('/docs-json').expect(200)
    ).body as OpenAPIObject;
    const failures: string[] = [];
    let operationCount = 0;
    const statuses = new Set<string>();
    for (const [path, item] of Object.entries(doc.paths)) {
      for (const method of [
        'get',
        'put',
        'post',
        'delete',
        'options',
        'head',
        'patch',
        'trace',
      ] as const) {
        const operation = item[method];
        if (!operation) continue;
        operationCount++;
        for (const [status, rawResponse] of Object.entries(
          operation.responses,
        )) {
          if (!/^[45]\d\d$/.test(status)) continue;
          statuses.add(status);
          const label = `${method.toUpperCase()} ${path} ${status}`;
          try {
            const response = resolveLocal(doc, rawResponse);
            const json = response?.content?.['application/json'];
            expect(json?.schema).toBeDefined();
            const schema = json!.schema!;
            const envelope = schemaShape(doc, schema);
            expect(envelope.required).toEqual(
              expect.arrayContaining(['request_id', 'error']),
            );
            expect(schemaShape(doc, envelope.properties!.request_id).type).toBe(
              'string',
            );
            const detail = schemaShape(doc, envelope.properties!.error);
            expect(detail.required).toEqual(
              expect.arrayContaining(['code', 'message']),
            );
            expect(detail.required).not.toContain('fields');
            expect(
              schemaShape(doc, detail.properties!.fields).additionalProperties,
            ).toEqual({ type: 'array', items: { type: 'string' } });
            const values: unknown[] = json!.examples
              ? Object.values(json!.examples).map(
                  (example) => resolveLocal(doc, example).value,
                )
              : [json!.example ?? schemaExample(doc, schema)];
            expect(values.length).toBeGreaterThan(0);
            for (const value of values) {
              expect(value).toEqual({
                request_id: expect.stringMatching(
                  /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i,
                ),
                error: expect.any(Object),
              });
              const { error } = value as {
                error: {
                  code: string;
                  message: string;
                  fields?: Record<string, string[]>;
                };
              };
              expect(Object.keys(error).sort()).toEqual(
                error.fields === undefined
                  ? ['code', 'message']
                  : ['code', 'fields', 'message'],
              );
              expect(error.message).toEqual(expect.stringMatching(/\S/));
              const domainConflict =
                status === '409' &&
                /^(?:ARTICLE_|REMITTANCE_)[A-Z_]+$/.test(error.code);
              const remittanceUnavailable =
                status === '503' &&
                /^REMITTANCE_[A-Z_]+_DISABLED$/.test(error.code);
              expect(
                compatibleCodes[status]?.includes(error.code) ||
                  domainConflict ||
                  remittanceUnavailable,
                `unexpected code ${error.code}`,
              ).toBe(true);
              if (status !== '400')
                expect(error.message).not.toBe('Payload Validation Failed');
              if (
                Number(status) >= 500 &&
                !['RMB_RATE_UNAVAILABLE', 'RMB_RATE_EXPIRED'].includes(
                  error.code,
                )
              )
                expect(error.message).toBe('Internal Server Error');
              if (error.fields) {
                expect(error.fields).not.toEqual({});
                expect(Object.getPrototypeOf(error.fields)).toBe(
                  Object.prototype,
                );
                for (const codes of Object.values(error.fields))
                  expect(codes).toEqual(
                    expect.arrayContaining([
                      expect.stringMatching(/^[A-Z][A-Z_]+$/),
                    ]),
                  );
                expect(
                  (status === '400' && error.code === 'VALIDATION_ERROR') ||
                    (status === '409' && error.code !== 'CONFLICT') ||
                    (status === '413' && error.code === 'PAYLOAD_TOO_LARGE'),
                ).toBe(true);
              }
            }
            // Prevent synthetic samples from coming back when Swagger metadata is omitted.
            expect(
              json!.example !== undefined || Boolean(json!.examples),
              'missing operation-level example',
            ).toBe(true);
          } catch (error) {
            failures.push(`${label}: ${String(error)}`);
          }
        }
      }
    }
    expect(operationCount).toBeGreaterThan(90);
    expect([...statuses].sort()).toEqual(Object.keys(compatibleCodes).sort());
    expect(failures, failures.slice(0, 15).join('\n')).toHaveLength(0);
  });
});
