import { BadRequestException } from '@nestjs/common';
import type { ValidationError } from 'class-validator';

const constraintCodes: Record<string, string> = {
  equals: 'MISMATCH',
  isEmail: 'INVALID_FORMAT',
  isEnum: 'ENUM_VALUE',
  isInt: 'INVALID_TYPE',
  isNumber: 'INVALID_TYPE',
  isPositive: 'MIN_VALUE',
  isString: 'INVALID_TYPE',
  matches: 'INVALID_FORMAT',
  max: 'MAX_VALUE',
  maxLength: 'MAX_LENGTH',
  min: 'MIN_VALUE',
  minLength: 'MIN_LENGTH',
  whitelistValidation: 'UNKNOWN_FIELD',
};

export function fieldValidationException(fields: Record<string, string[]>) {
  return new BadRequestException({
    code: 'VALIDATION_ERROR',
    message: 'Payload Validation Failed',
    fields,
  });
}

export function validationException(errors: ValidationError[]) {
  const fields: Record<string, string[]> = Object.create(null);
  function collect(error: ValidationError, path: string) {
    const constraints = Object.keys(error.constraints ?? {});
    if (constraints.length) {
      const codes =
        error.value === undefined || error.value === null || error.value === ''
          ? ['REQUIRED']
          : constraints.map(
              (constraint) => constraintCodes[constraint] ?? 'INVALID_VALUE',
            );
      fields[path] = [...new Set([...(fields[path] ?? []), ...codes])];
    }
    for (const child of error.children ?? []) {
      collect(child, `${path}.${child.property}`);
    }
  }
  for (const error of errors) collect(error, error.property);
  return fieldValidationException(fields);
}
