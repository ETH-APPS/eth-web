import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  Res,
  UploadedFiles,
  UseGuards,
  UseInterceptors,
  applyDecorators,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiExtraModels,
  getSchemaPath,
  ApiConsumes,
  ApiHeader,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { Response } from 'express';
import { RemittanceClock } from '../remittance-requests/remittance-bill.js';
import { RemittancePayoutService } from './remittance-payout.service.js';
import { RemittanceRefundService } from './remittance-refund.service.js';
import {
  RecordIncomingProofDto,
  RecordRefundDto,
  refundAmountPattern,
  RefundDocumentDto,
  RefundResultDto,
  StaffPaymentResultDto,
} from './remittance-refund.dto.js';
import {
  PayoutDocumentDto,
  PayoutFailDto,
  PayoutResultDto,
  PayoutSucceedDto,
  PayoutUnknownDto,
  PayoutVersionDto,
} from './remittance-payout.dto.js';
import type { AuthUser } from '../auth/auth-user.js';
import { AccessGuard } from '../auth/auth.guard.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { Permissions } from '../auth/permissions.decorator.js';
import { Roles } from '../auth/roles.decorator.js';
import { fieldValidationException } from '../http/validation-exception.js';
import { ApiDataResponse } from '../openapi/api-data-response.decorator.js';
import {
  ApiErrorResponse,
  invalidUuidExample,
  validationExample,
  notFoundExample,
} from '../openapi/api-error-response.decorator.js';
import { idempotencyKeyPattern } from '../remittance-requests/remittance-request.dto.js';
import {
  ReviewedRemittancePaymentDocumentDto,
  RemittancePaymentSubmitResultDto,
  ReplaceRemittanceProofDto,
  ReplaceRemittanceProofResultDto,
  SubmitRemittancePaymentDto,
} from './remittance-payment.dto.js';
import {
  RemittancePaymentUploadInterceptor,
  RemittanceReplacementUploadInterceptor,
  ParsePayoutProofs,
  ParseStaffTransferProofs,
  type PaymentUploadRequest,
} from './remittance-payment-upload.interceptor.js';
import { RemittancePaymentService } from './remittance-payment.service.js';
import {
  RejectRemittancePaymentDto,
  RemittancePaymentReviewResultDto,
  VerifyRemittancePaymentDto,
} from './remittance-payment-review.dto.js';
import { RemittancePaymentReviewService } from './remittance-payment-review.service.js';
import {
  RemittanceProofReopenService,
  ReopenedRemittanceProofDto,
  ReopenRemittanceProofDto,
} from './remittance-proof-reopen.js';

function PaymentReviewEndpoint(summary: string) {
  return applyDecorators(
    Permissions('CRM_ACCESS'),
    HttpCode(200),
    ApiOperation({ summary }),
    ApiHeader({
      name: 'Idempotency-Key',
      required: true,
      schema: { type: 'string', pattern: idempotencyKeyPattern.source },
    }),
    ApiDataResponse(200, RemittancePaymentReviewResultDto),
    ApiErrorResponse(409, {
      cases: {
        keyReused: {
          code: 'REMITTANCE_IDEMPOTENCY_CONFLICT',
          message: 'Idempotency-Key is already used with a different payload',
        },
        reviewChanged: {
          code: 'REMITTANCE_PAYMENT_REVIEW_CONFLICT',
          message: 'Payment version, submission, or review state has changed',
        },
      },
    }),
    ApiErrorResponse(503),
  );
}

function reviewKey(key: unknown) {
  if (typeof key !== 'string' || !idempotencyKeyPattern.test(key))
    throw fieldValidationException({
      'Idempotency-Key': [
        key === undefined || key === '' ? 'REQUIRED' : 'INVALID_FORMAT',
      ],
    });
  return key;
}

function PayoutEndpoint(status: 200 | 201, summary: string) {
  return applyDecorators(
    Permissions('CRM_ACCESS'),
    HttpCode(status),
    ApiOperation({ summary }),
    ApiHeader({
      name: 'Idempotency-Key',
      required: true,
      schema: { type: 'string', pattern: idempotencyKeyPattern.source },
    }),
    ApiDataResponse(status, PayoutResultDto),
    ApiErrorResponse(409, {
      cases: {
        keyReused: {
          code: 'REMITTANCE_IDEMPOTENCY_CONFLICT',
          message: 'Idempotency-Key is already used with a different payload',
        },
      },
    }),
    ApiErrorResponse(503),
  );
}

function StaffProofEndpoint(refund: boolean) {
  const properties = {
    expectedVersion: { type: 'integer', minimum: 1, maximum: 2147483647 },
    reason: { type: 'string', minLength: 1, maxLength: 500 },
    bankName: { type: 'string', minLength: 1, maxLength: 120 },
    accountNumber: { type: 'string', minLength: 1, maxLength: 64 },
    accountHolderName: { type: 'string', minLength: 1, maxLength: 180 },
    proofs: {
      type: 'array',
      minItems: 1,
      maxItems: 5,
      items: { type: 'string', format: 'binary' },
      description: 'JPEG, PNG or WebP; maximum 5 MiB per file.',
    },
    ...(refund
      ? {
          amountIdr: { type: 'string', pattern: refundAmountPattern.source },
          refundReference: { type: 'string', minLength: 1, maxLength: 180 },
        }
      : { paymentBankAccountId: { type: 'string', format: 'uuid' } }),
  };
  return applyDecorators(
    Permissions('CRM_ACCESS'),
    UseInterceptors(ParseStaffTransferProofs),
    ApiConsumes('multipart/form-data'),
    ApiHeader({
      name: 'Idempotency-Key',
      required: true,
      schema: { type: 'string', pattern: idempotencyKeyPattern.source },
    }),
    ApiBody({
      schema: {
        type: 'object',
        additionalProperties: false,
        required: Object.keys(properties),
        properties,
      },
    }),
    ApiDataResponse(201, refund ? RefundResultDto : StaffPaymentResultDto),
    ApiErrorResponse(409, {
      cases: {
        keyReused: {
          code: 'REMITTANCE_IDEMPOTENCY_CONFLICT',
          message: 'Idempotency-Key is already used with a different payload',
        },
        ...(refund
          ? {
              exceedsRemaining: {
                code: 'REMITTANCE_REFUND_EXCEEDS_REMAINING',
                message: 'Refund exceeds remaining verified funds owed',
              },
            }
          : {}),
      },
    }),
    ApiErrorResponse(413),
    ApiErrorResponse(503),
  );
}

@Controller()
@UseGuards(AccessGuard)
@ApiTags('Remittance payments')
@ApiBearerAuth()
@ApiErrorResponse(401)
@ApiErrorResponse(403)
@ApiErrorResponse(400, { cases: { invalidId: invalidUuidExample } })
export class RemittancePaymentController {
  constructor(
    private readonly payments: RemittancePaymentService,
    private readonly reviews: RemittancePaymentReviewService,
    private readonly reopen: RemittanceProofReopenService,
    private readonly payouts: RemittancePayoutService,
    private readonly refunds: RemittanceRefundService,
    private readonly clock: RemittanceClock,
  ) {}

  @Post('crm/remittance/bills/:id/refunds')
  @StaffProofEndpoint(true)
  @ApiOperation({
    summary: 'Record a completed manual refund; does not transfer funds',
  })
  @ApiErrorResponse(404, {
    cases: { notFound: notFoundExample('Bill not found') },
  })
  recordRefund(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Headers('idempotency-key') key: unknown,
    @Body() input: RecordRefundDto,
    @UploadedFiles() files: Express.Multer.File[] | undefined,
  ) {
    return this.refunds.record(
      user.id,
      id.toLowerCase(),
      reviewKey(key),
      input,
      files ?? [],
    );
  }

  @Post('crm/remittance/bills/:id/payments')
  @StaffProofEndpoint(false)
  @ApiOperation({
    summary:
      'Record actual incoming proof for an inactive account or late transfer; not a verification',
  })
  @ApiErrorResponse(404, {
    cases: { notFound: notFoundExample('Bill not found') },
  })
  recordIncomingProof(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Headers('idempotency-key') key: unknown,
    @Body() input: RecordIncomingProofDto,
    @UploadedFiles() files: Express.Multer.File[] | undefined,
  ) {
    return this.refunds.recordIncoming(
      user.id,
      id.toLowerCase(),
      reviewKey(key),
      input,
      files ?? [],
    );
  }

  @Post('crm/remittance/bills/:id/payout-attempts')
  @PayoutEndpoint(
    201,
    'Record the start of a manual payout; does not initiate a bank transfer',
  )
  @ApiErrorResponse(404, {
    cases: { notFound: notFoundExample('Bill not found') },
  })
  startPayout(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Headers('idempotency-key') key: unknown,
    @Body() input: PayoutVersionDto,
  ) {
    return this.payouts.start(
      user.id,
      id.toLowerCase(),
      reviewKey(key),
      input.expectedVersion,
    );
  }

  @Post('crm/remittance/payout-attempts/:id/succeed')
  @PayoutEndpoint(
    200,
    'Record confirmed payout success and private transfer proofs',
  )
  @UseInterceptors(ParsePayoutProofs)
  @ApiConsumes('multipart/form-data')
  @ApiErrorResponse(413)
  @ApiBody({
    schema: {
      type: 'object',
      additionalProperties: false,
      required: ['expectedVersion', 'transferReference', 'proofs'],
      properties: {
        expectedVersion: { type: 'integer', minimum: 1 },
        transferReference: { type: 'string', minLength: 1, maxLength: 180 },
        proofs: {
          type: 'array',
          minItems: 1,
          maxItems: 5,
          items: { type: 'string', format: 'binary' },
          description: 'JPEG, PNG or WebP; maximum 5 MiB per file.',
        },
      },
    },
  })
  @ApiErrorResponse(404, {
    cases: { notFound: notFoundExample('Payout attempt not found') },
  })
  succeedPayout(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Headers('idempotency-key') key: unknown,
    @Body() input: PayoutSucceedDto,
    @UploadedFiles() files: Express.Multer.File[] | undefined,
  ) {
    return this.payouts.succeed(
      user.id,
      id.toLowerCase(),
      reviewKey(key),
      input,
      files ?? [],
      this.clock.now(),
    );
  }

  @Post('crm/remittance/payout-attempts/:id/fail')
  @PayoutEndpoint(
    200,
    'Record a confirmed failure; do not use for timeouts or uncertain results',
  )
  @ApiErrorResponse(404, {
    cases: { notFound: notFoundExample('Payout attempt not found') },
  })
  failPayout(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Headers('idempotency-key') key: unknown,
    @Body() input: PayoutFailDto,
  ) {
    return this.payouts.resolve(
      user.id,
      id.toLowerCase(),
      reviewKey(key),
      input.expectedVersion,
      'FAILED',
      input.reason,
    );
  }

  @Post('crm/remittance/payout-attempts/:id/mark-unknown')
  @PayoutEndpoint(
    200,
    'Record an uncertain result; retry is blocked until reconciliation',
  )
  @ApiErrorResponse(404, {
    cases: { notFound: notFoundExample('Payout attempt not found') },
  })
  markPayoutUnknown(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Headers('idempotency-key') key: unknown,
    @Body() input: PayoutUnknownDto,
  ) {
    return this.payouts.resolve(
      user.id,
      id.toLowerCase(),
      reviewKey(key),
      input.expectedVersion,
      'UNKNOWN',
      input.reason,
    );
  }

  @Post('crm/remittance/bills/:id/reopen-proof-upload')
  @Permissions('CRM_ACCESS')
  @HttpCode(200)
  @ApiOperation({
    summary:
      'Open 24 hours for a targeted replacement or a verified underpayment on the same Bill',
  })
  @ApiHeader({
    name: 'Idempotency-Key',
    required: true,
    schema: { type: 'string', pattern: idempotencyKeyPattern.source },
  })
  @ApiDataResponse(200, ReopenedRemittanceProofDto)
  @ApiErrorResponse(409, {
    cases: {
      keyReused: {
        code: 'REMITTANCE_IDEMPOTENCY_CONFLICT',
        message: 'Idempotency-Key is already used with a different payload',
      },
      billChanged: {
        code: 'CONFLICT',
        message: 'Bill state or version has changed',
      },
    },
  })
  @ApiErrorResponse(503)
  @ApiErrorResponse(404, {
    cases: { notFound: notFoundExample('Bill not found') },
  })
  reopenProofUpload(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Headers('idempotency-key') key: unknown,
    @Body() input: ReopenRemittanceProofDto,
  ) {
    return this.reopen.open(user.id, id.toLowerCase(), reviewKey(key), input);
  }

  @Post('crm/remittance/payments/:id/verify')
  @PaymentReviewEndpoint(
    'Verify actual funds received for a pending payment submission',
  )
  @ApiErrorResponse(404, {
    cases: { notFound: notFoundExample('Remittance payment not found') },
  })
  verify(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Headers('idempotency-key') key: unknown,
    @Body() body: VerifyRemittancePaymentDto,
  ) {
    return this.reviews.decide(
      user.id,
      id.toLowerCase(),
      reviewKey(key),
      body.expectedVersion,
      body.submissionNo,
      { verifiedAmountIdr: body.verifiedAmountIdr },
    );
  }

  @Post('crm/remittance/payments/:id/reject')
  @PaymentReviewEndpoint(
    'Reject a pending payment submission without crediting funds',
  )
  @ApiErrorResponse(404, {
    cases: { notFound: notFoundExample('Remittance payment not found') },
  })
  reject(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Headers('idempotency-key') key: unknown,
    @Body() body: RejectRemittancePaymentDto,
  ) {
    return this.reviews.decide(
      user.id,
      id.toLowerCase(),
      reviewKey(key),
      body.expectedVersion,
      body.submissionNo,
      { reason: body.reason },
    );
  }

  @Post('remittance/bills/:id/payments')
  @Roles('CUSTOMER')
  @UseInterceptors(RemittancePaymentUploadInterceptor)
  @ApiOperation({
    summary: 'Submit private proof of a new incoming transfer',
    description:
      'Customer owner only. Complete multipart body must arrive before the Bill deadline. Same key, account and ordered file bytes replay the original result.',
  })
  @ApiConsumes('multipart/form-data')
  @ApiHeader({
    name: 'Idempotency-Key',
    required: true,
    schema: { type: 'string', pattern: idempotencyKeyPattern.source },
  })
  @ApiBody({
    schema: {
      type: 'object',
      additionalProperties: false,
      required: ['paymentBankAccountId', 'proofs'],
      properties: {
        paymentBankAccountId: { type: 'string', format: 'uuid' },
        proofs: {
          type: 'array',
          minItems: 1,
          maxItems: 5,
          items: { type: 'string', format: 'binary' },
          description:
            'Repeat proofs for each JPG/JPEG, PNG or WebP file. Maximum 5,242,880 bytes per file.',
        },
      },
    },
  })
  @ApiDataResponse(201, RemittancePaymentSubmitResultDto)
  @ApiErrorResponse(400, {
    cases: {
      invalidId: { code: 'BAD_REQUEST', message: 'Invalid Bill ID' },
      missingKey: validationExample({ 'Idempotency-Key': ['REQUIRED'] }),
    },
  })
  @ApiErrorResponse(409, {
    cases: {
      keyReused: {
        code: 'REMITTANCE_IDEMPOTENCY_CONFLICT',
        message: 'Idempotency-Key is already used with a different payload',
      },
      notAcceptingPayment: {
        code: 'CONFLICT',
        message: 'Bill is not accepting payment',
      },
    },
  })
  @ApiErrorResponse(413)
  @ApiErrorResponse(415)
  @ApiErrorResponse(503)
  @ApiErrorResponse(404, {
    cases: { notFound: notFoundExample('Bill not found') },
  })
  submit(
    @CurrentUser() user: AuthUser,
    @Req() req: PaymentUploadRequest,
    @Body() input: SubmitRemittancePaymentDto,
    @UploadedFiles() files: Express.Multer.File[],
  ) {
    const { billId, key, receivedAt } = req.paymentUpload;
    return this.payments.submit(
      user.id,
      billId,
      key,
      input.paymentBankAccountId.toLowerCase(),
      files,
      receivedAt,
    );
  }

  @Post('remittance/payments/:id/resubmit-proof')
  @Roles('CUSTOMER')
  @UseInterceptors(RemittanceReplacementUploadInterceptor)
  @ApiOperation({
    summary:
      'Replace proof of the same rejected transfer without changing its bank account',
  })
  @ApiConsumes('multipart/form-data')
  @ApiHeader({
    name: 'Idempotency-Key',
    required: true,
    schema: { type: 'string', pattern: idempotencyKeyPattern.source },
  })
  @ApiBody({
    schema: {
      type: 'object',
      additionalProperties: false,
      required: ['expectedVersion', 'submissionNo', 'proofs'],
      properties: {
        expectedVersion: { type: 'integer', minimum: 1 },
        submissionNo: { type: 'integer', minimum: 1 },
        proofs: {
          type: 'array',
          minItems: 1,
          maxItems: 5,
          items: { type: 'string', format: 'binary' },
        },
      },
    },
  })
  @ApiDataResponse(201, ReplaceRemittanceProofResultDto)
  @ApiErrorResponse(400, {
    cases: {
      invalidId: { code: 'BAD_REQUEST', message: 'Invalid Payment ID' },
      missingKey: validationExample({ 'Idempotency-Key': ['REQUIRED'] }),
    },
  })
  @ApiErrorResponse(409, {
    cases: {
      keyReused: {
        code: 'REMITTANCE_IDEMPOTENCY_CONFLICT',
        message: 'Idempotency-Key is already used with a different payload',
      },
    },
  })
  @ApiErrorResponse(413)
  @ApiErrorResponse(415)
  @ApiErrorResponse(503)
  @ApiErrorResponse(404, {
    cases: { notFound: notFoundExample('Payment not found') },
  })
  replace(
    @CurrentUser() user: AuthUser,
    @Req() req: PaymentUploadRequest,
    @Body() input: ReplaceRemittanceProofDto,
    @UploadedFiles() files: Express.Multer.File[],
  ) {
    const { billId: paymentId, key, receivedAt } = req.paymentUpload;
    return this.payments.replace(
      user.id,
      paymentId,
      key,
      input,
      files,
      receivedAt,
    );
  }

  @Get('remittance/requests/:id/documents')
  @ApiOperation({
    summary: 'List private incoming, payout and refund proofs',
    description:
      'Owner or CRM_ACCESS. Ordered by uploadedAt ASC, id ASC; no-store.',
  })
  @ApiExtraModels(
    ReviewedRemittancePaymentDocumentDto,
    PayoutDocumentDto,
    RefundDocumentDto,
  )
  @ApiOkResponse({
    schema: {
      type: 'object',
      required: ['request_id', 'data'],
      properties: {
        request_id: { type: 'string' },
        data: {
          type: 'array',
          items: {
            oneOf: [
              { $ref: getSchemaPath(ReviewedRemittancePaymentDocumentDto) },
              { $ref: getSchemaPath(PayoutDocumentDto) },
              { $ref: getSchemaPath(RefundDocumentDto) },
            ],
          },
        },
      },
    },
  })
  @ApiErrorResponse(404, {
    cases: { notFound: notFoundExample('Remittance request not found') },
  })
  list(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.payments.listDocuments(user, id);
  }

  @Get('remittance/documents/payment-proof/:id/content')
  @ApiOperation({
    summary: 'Download a private payment proof',
    description:
      'Owner or CRM_ACCESS. Returns raw bytes as an attachment, not JSON.',
  })
  @ApiErrorResponse(503)
  @ApiOkResponse({
    headers: {
      'Cache-Control': { schema: { type: 'string', enum: ['no-store'] } },
      'Content-Disposition': {
        schema: {
          type: 'string',
          example: 'attachment; filename="payment-proof.png"',
        },
      },
      'X-Content-Type-Options': {
        schema: { type: 'string', enum: ['nosniff'] },
      },
    },
    content: Object.fromEntries(
      ['image/jpeg', 'image/png', 'image/webp'].map((type) => [
        type,
        { schema: { type: 'string', format: 'binary' } },
      ]),
    ),
  })
  @ApiErrorResponse(404, {
    cases: { notFound: notFoundExample('Transfer proof not found') },
  })
  async content(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Res() res: Response,
  ) {
    await this.sendProof(user, id, res, 'payment');
  }

  @Get('remittance/documents/payout-proof/:id/content')
  @ApiOperation({
    summary: 'Download a private payout proof (owner or CRM_ACCESS)',
  })
  @ApiErrorResponse(503)
  @ApiOkResponse({
    content: Object.fromEntries(
      ['image/jpeg', 'image/png', 'image/webp'].map((type) => [
        type,
        { schema: { type: 'string', format: 'binary' } },
      ]),
    ),
  })
  @ApiErrorResponse(404, {
    cases: { notFound: notFoundExample('Transfer proof not found') },
  })
  async payoutContent(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Res() res: Response,
  ) {
    await this.sendProof(user, id, res, 'payout');
  }

  @Get('remittance/documents/refund-proof/:id/content')
  @ApiOperation({
    summary: 'Download a private refund proof (owner or CRM_ACCESS)',
  })
  @ApiErrorResponse(503)
  @ApiOkResponse({
    content: Object.fromEntries(
      ['image/jpeg', 'image/png', 'image/webp'].map((type) => [
        type,
        { schema: { type: 'string', format: 'binary' } },
      ]),
    ),
  })
  @ApiErrorResponse(404, {
    cases: { notFound: notFoundExample('Transfer proof not found') },
  })
  async refundContent(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Res() res: Response,
  ) {
    await this.sendProof(user, id, res, 'refund');
  }

  private async sendProof(
    user: AuthUser,
    id: string,
    res: Response,
    kind: 'payment' | 'payout' | 'refund',
  ) {
    const { body, mimeType, extension } = await this.payments.readDocument(
      user,
      id,
      kind,
    );
    res.set({
      'Content-Type': mimeType,
      'Content-Length': String(body.length),
      'Content-Disposition': `attachment; filename="${kind}-proof.${extension}"`,
      'X-Content-Type-Options': 'nosniff',
    });
    res.end(body);
  }
}
