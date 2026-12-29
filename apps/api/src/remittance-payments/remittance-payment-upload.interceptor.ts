import {
  BadRequestException,
  Injectable,
  UnsupportedMediaTypeException,
  type CallHandler,
  type ExecutionContext,
  type NestInterceptor,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { isUUID } from 'class-validator';
import type { AuthenticatedRequest } from '../auth/auth.guard.js';
import { fieldValidationException } from '../http/validation-exception.js';
import { MAX_IMAGE_BYTES } from '../media/validate-image.js';
import { RemittanceClock } from '../remittance-requests/remittance-bill.js';
import { idempotencyKeyPattern } from '../remittance-requests/remittance-request.dto.js';
import { RemittancePaymentService } from './remittance-payment.service.js';

export type PaymentUploadRequest = AuthenticatedRequest & {
  paymentUpload: { billId: string; key: string; receivedAt: Date };
};

const ParsePaymentFiles = FilesInterceptor('proofs', 5, {
  limits: {
    files: 5,
    fileSize: MAX_IMAGE_BYTES,
    fields: 1,
    parts: 6,
    fieldNameSize: 32,
    fieldSize: 128,
    fieldNestingDepth: 0,
  },
});

const ParseTwoFieldProofs = FilesInterceptor('proofs', 5, {
  limits: {
    files: 5,
    fileSize: MAX_IMAGE_BYTES,
    fields: 2,
    parts: 7,
    fieldNameSize: 32,
    fieldSize: 128,
    fieldNestingDepth: 0,
  },
});

export const ParsePayoutProofs = FilesInterceptor('proofs', 5, {
  limits: {
    files: 5,
    fileSize: MAX_IMAGE_BYTES,
    fields: 2,
    parts: 7,
    fieldNameSize: 32,
    fieldSize: 720,
    fieldNestingDepth: 0,
  },
});

export const ParseStaffTransferProofs = FilesInterceptor('proofs', 5, {
  limits: {
    files: 5,
    fileSize: MAX_IMAGE_BYTES,
    fields: 7,
    parts: 12,
    fieldNameSize: 32,
    fieldSize: 2000,
    fieldNestingDepth: 0,
  },
});

@Injectable()
export class RemittancePaymentUploadInterceptor implements NestInterceptor {
  private readonly parseFiles = new ParsePaymentFiles();

  constructor(
    private readonly payments: RemittancePaymentService,
    private readonly clock: RemittanceClock,
  ) {}

  async intercept(context: ExecutionContext, next: CallHandler) {
    const req = context.switchToHttp().getRequest<PaymentUploadRequest>();
    const id = req.params.id;
    if (typeof id !== 'string' || !isUUID(id))
      throw new BadRequestException('Invalid Bill ID');
    const billId = id.toLowerCase();
    const key = req.headers['idempotency-key'];
    if (typeof key !== 'string' || !idempotencyKeyPattern.test(key))
      throw fieldValidationException({
        'Idempotency-Key': [
          key === undefined || key === '' ? 'REQUIRED' : 'INVALID_FORMAT',
        ],
      });
    if (!req.is('multipart/form-data'))
      throw new UnsupportedMediaTypeException('Multipart form data required');
    await this.payments.beforeUpload(req.authUser.id, billId, key);
    return this.parseFiles.intercept(context, {
      handle: () => {
        // Multer has finished reading the complete multipart body. Time spent
        // decoding, uploading to object storage, or waiting for DB locks is excluded.
        req.paymentUpload = { billId, key, receivedAt: this.clock.now() };
        if (
          Object.keys(req.body ?? {}).some(
            (field) => field !== 'paymentBankAccountId',
          )
        )
          throw fieldValidationException({
            paymentBankAccountId: ['UNKNOWN_MULTIPART_FIELD'],
          });
        return next.handle();
      },
    });
  }
}

@Injectable()
export class RemittanceReplacementUploadInterceptor implements NestInterceptor {
  private readonly parseFiles = new ParseTwoFieldProofs();

  constructor(
    private readonly payments: RemittancePaymentService,
    private readonly clock: RemittanceClock,
  ) {}

  async intercept(context: ExecutionContext, next: CallHandler) {
    const req = context.switchToHttp().getRequest<PaymentUploadRequest>();
    const id = req.params.id;
    if (typeof id !== 'string' || !isUUID(id))
      throw new BadRequestException('Invalid Payment ID');
    const key = req.headers['idempotency-key'];
    if (typeof key !== 'string' || !idempotencyKeyPattern.test(key))
      throw fieldValidationException({
        'Idempotency-Key': [
          key === undefined || key === '' ? 'REQUIRED' : 'INVALID_FORMAT',
        ],
      });
    if (!req.is('multipart/form-data'))
      throw new UnsupportedMediaTypeException('Multipart form data required');
    await this.payments.beforeReplacement(
      req.authUser.id,
      id.toLowerCase(),
      key,
    );
    return this.parseFiles.intercept(context, {
      handle: () => {
        req.paymentUpload = {
          billId: id.toLowerCase(),
          key,
          receivedAt: this.clock.now(),
        };
        return next.handle();
      },
    });
  }
}
