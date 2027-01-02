import {
  applyDecorators,
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiHeader,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { AccessGuard } from '../auth/auth.guard.js';
import type { AuthUser } from '../auth/auth-user.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { Permissions } from '../auth/permissions.decorator.js';
import { Roles } from '../auth/roles.decorator.js';
import { UserPermission, UserRole } from '../generated/prisma/enums.js';
import { fieldValidationException } from '../http/validation-exception.js';
import { ApiDataResponse } from '../openapi/api-data-response.decorator.js';
import {
  ApiErrorResponse,
  validationExample,
  invalidUuidExample,
  notFoundExample,
} from '../openapi/api-error-response.decorator.js';
import {
  CancelRemittanceRequestDto,
  CancelUnpaidRemittanceRequestDto,
  ReopenApprovedRemittanceRequestDto,
  CreateRemittanceRequestDto,
  CrmRemittanceRequestDetailDto,
  CrmRemittanceRequestListDto,
  CrmRemittanceRequestQueryDto,
  CrmRemittanceRequestReadDetailDto,
  idempotencyKeyPattern,
  RemittanceRequestDetailDto,
  RemittanceRequestListDto,
  RemittanceRequestQueryDto,
  RemittanceRequestReadDetailDto,
  RemittanceReviewVersionDto,
  RemittanceSubmitResultDto,
  UpdateRemittanceRequestDto,
} from './remittance-request.dto.js';
import { RemittanceRequestService } from './remittance-request.service.js';
import { requireRemittanceKey } from './remittance-mutation.js';

function RequestAccess(crm = false) {
  return applyDecorators(
    UseGuards(AccessGuard),
    crm ? Permissions(UserPermission.CRM_ACCESS) : Roles(UserRole.CUSTOMER),
    ApiBearerAuth(),
    ApiErrorResponse(401),
    ApiErrorResponse(403, {
      description: crm ? 'Requires CRM_ACCESS' : 'Requires customer role',
    }),
  );
}

function RequestDetailErrors() {
  return applyDecorators(
    ApiParam({ name: 'id', schema: { type: 'string', format: 'uuid' } }),
    ApiErrorResponse(400, { cases: { invalidId: invalidUuidExample } }),
    ApiErrorResponse(404, {
      cases: { notFound: notFoundExample('Remittance request not found') },
    }),
  );
}

function RequestReview() {
  return applyDecorators(
    RequestAccess(true),
    RequestDetailErrors(),
    ApiDataResponse(200, CrmRemittanceRequestDetailDto),
    ApiErrorResponse(409, {
      description:
        'REMITTANCE_REQUEST_VERSION_CONFLICT or REMITTANCE_REQUEST_NOT_PENDING',
      cases: {
        versionChanged: {
          code: 'REMITTANCE_REQUEST_VERSION_CONFLICT',
          message: 'Request version has changed; reload before reviewing',
        },
        notPending: {
          code: 'REMITTANCE_REQUEST_NOT_PENDING',
          message: 'Only pending Requests can be reviewed',
        },
      },
    }),
  );
}

function RequestLifecycle(crm = false) {
  return applyDecorators(
    RequestAccess(crm),
    RequestDetailErrors(),
    HttpCode(200),
    ApiHeader({
      name: 'Idempotency-Key',
      required: true,
      schema: { type: 'string', pattern: idempotencyKeyPattern.source },
    }),
    ApiDataResponse(
      200,
      crm ? CrmRemittanceRequestDetailDto : RemittanceRequestDetailDto,
    ),
    ApiErrorResponse(409, {
      cases: {
        keyReused: {
          code: 'REMITTANCE_IDEMPOTENCY_CONFLICT',
          message: 'Idempotency-Key is already used with a different payload',
        },
      },
    }),
  );
}

const ordering =
  'createdAt DESC, then id DESC. Supplied filters are combined with AND. Pages beyond the results are empty.';

@ApiTags('Remittance requests')
@Controller()
export class RemittanceRequestController {
  constructor(private readonly requests: RemittanceRequestService) {}

  @Post('remittance/requests')
  @RequestAccess()
  @ApiOperation({
    summary: 'Submit a new request for review (no payment or bill)',
    description:
      'The server calculates the estimate. Exact successful retries return the original submit data and status 201.',
  })
  @ApiHeader({
    name: 'Idempotency-Key',
    required: true,
    schema: { type: 'string', pattern: idempotencyKeyPattern.source },
    description: 'Case-sensitive; scoped to the customer and submit operation.',
  })
  @ApiDataResponse(201, RemittanceSubmitResultDto)
  @ApiErrorResponse(400, {
    description:
      'Invalid input, missing/invalid key, or unavailable service/provider selection',
    cases: {
      validation: validationExample({ 'Idempotency-Key': ['REQUIRED'] }),
      badService: validationExample({ serviceId: ['INVALID_REFERENCE'] }),
    },
  })
  @ApiErrorResponse(409, {
    description:
      'REMITTANCE_ESTIMATE_CHANGED, REMITTANCE_IDEMPOTENCY_CONFLICT or REMITTANCE_RECIPIENT_UPDATE_REQUIRED',
    cases: {
      keyReused: {
        code: 'REMITTANCE_IDEMPOTENCY_CONFLICT',
        message: 'Idempotency-Key is already used with a different payload',
      },
      estimateChanged: {
        code: 'REMITTANCE_ESTIMATE_CHANGED',
        message:
          'Remittance estimate has changed; reload the rate and confirm the estimate',
      },
      recipientUpdateRequired: {
        code: 'REMITTANCE_RECIPIENT_UPDATE_REQUIRED',
        message: 'Update the saved recipient before submitting a new request',
      },
    },
  })
  @ApiErrorResponse(503, {
    description: 'RMB_RATE_UNAVAILABLE or RMB_RATE_EXPIRED',
    cases: {
      missingRate: {
        code: 'RMB_RATE_UNAVAILABLE',
        message: 'RMB estimate rate is not available',
      },
      expiredRate: {
        code: 'RMB_RATE_EXPIRED',
        message: 'RMB estimate rate has expired',
      },
    },
  })
  create(
    @CurrentUser() user: AuthUser,
    @Headers('idempotency-key') key: unknown,
    @Body() input: CreateRemittanceRequestDto,
  ) {
    if (typeof key !== 'string' || !idempotencyKeyPattern.test(key))
      throw fieldValidationException({
        'Idempotency-Key': [
          key === undefined || key === '' ? 'REQUIRED' : 'INVALID_FORMAT',
        ],
      });
    return this.requests.create(user.id, key, input);
  }

  @Get('remittance/requests')
  @RequestAccess()
  @ApiOperation({
    summary: 'List my remittance requests',
    description: ordering,
  })
  @ApiDataResponse(200, RemittanceRequestListDto)
  @ApiErrorResponse(400, {
    cases: { validation: validationExample({ page: ['MIN_VALUE'] }) },
  })
  listCustomer(
    @CurrentUser() user: AuthUser,
    @Query() query: RemittanceRequestQueryDto,
  ) {
    return this.requests.listCustomer(user.id, query);
  }

  @Get('remittance/requests/:id')
  @RequestAccess()
  @RequestDetailErrors()
  @ApiOperation({
    summary: 'Read my remittance request and final Bill, if issued',
    description: 'Read provider display data at data.recipientData.provider.',
  })
  @ApiDataResponse(200, RemittanceRequestReadDetailDto)
  detailCustomer(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.requests.detailCustomer(user.id, id);
  }

  @Get('crm/remittance/requests')
  @RequestAccess(true)
  @ApiOperation({
    summary: 'List the CRM remittance request queue',
    description: ordering,
  })
  @ApiDataResponse(200, CrmRemittanceRequestListDto)
  @ApiErrorResponse(400, {
    cases: { validation: validationExample({ page: ['MIN_VALUE'] }) },
  })
  listCrm(@Query() query: CrmRemittanceRequestQueryDto) {
    return this.requests.listCrm(query);
  }

  @Get('crm/remittance/requests/:id')
  @RequestAccess(true)
  @RequestDetailErrors()
  @ApiOperation({
    summary: 'Read a CRM remittance request including its activity timeline',
    description: 'Read provider display data at data.recipientData.provider.',
  })
  @ApiDataResponse(200, CrmRemittanceRequestReadDetailDto)
  detailCrm(@Param('id', ParseUUIDPipe) id: string) {
    return this.requests.detailCrm(id);
  }

  @Patch('crm/remittance/requests/:id')
  @RequestReview()
  @ApiOperation({
    summary: 'Save CRM corrections without approving or issuing a Bill',
    description: 'Optional if no corrections are needed before approval.',
  })
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: UpdateRemittanceRequestDto,
  ) {
    return this.requests.update(user.id, id, input);
  }

  @Post('crm/remittance/requests/:id/approve')
  @HttpCode(200)
  @RequestReview()
  @ApiOperation({
    summary: 'Approve a complete pending Request and issue a new Bill',
    description:
      'Uses the Request’s confirmedRate if set; otherwise uses its stored estimatedRate, with no prior PATCH required for a complete recipient. Approval does not fetch a current quote or check quote expiry. The final rate is saved on the Request and Bill.',
  })
  approve(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: RemittanceReviewVersionDto,
  ) {
    return this.requests.approve(user.id, id, input.expectedVersion);
  }

  @Post('crm/remittance/requests/:id/cancel')
  @HttpCode(200)
  @RequestReview()
  @ApiOperation({
    summary:
      'Cancel a Request with a customer-visible reason; open, unknown or successful payouts block cancellation',
  })
  @ApiHeader({
    name: 'Idempotency-Key',
    required: false,
    schema: { type: 'string', pattern: idempotencyKeyPattern.source },
    description:
      'Required except for legacy cancellation of a PENDING_REVIEW Request. The legacy path does not store a replay receipt.',
  })
  cancel(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: CancelRemittanceRequestDto,
    @Headers('idempotency-key') key: unknown,
  ) {
    return this.requests.cancel(user.id, id.toLowerCase(), input, key);
  }

  @Post('remittance/requests/:id/cancel')
  @RequestLifecycle()
  @ApiOperation({ summary: 'Cancel my Request before transferring funds' })
  cancelCustomer(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Headers('idempotency-key') key: unknown,
    @Body() input: CancelUnpaidRemittanceRequestDto,
  ) {
    return this.requests.changeBeforePayment(
      user.id,
      id.toLowerCase(),
      requireRemittanceKey(key),
      input.expectedVersion,
      'cancel',
    );
  }

  @Post('remittance/requests/:id/reopen-review')
  @RequestLifecycle()
  @ApiOperation({
    summary:
      'Return my expired and unpaid Request to review without issuing a Bill',
  })
  reopenExpired(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Headers('idempotency-key') key: unknown,
    @Body() input: RemittanceReviewVersionDto,
  ) {
    return this.requests.changeBeforePayment(
      user.id,
      id.toLowerCase(),
      requireRemittanceKey(key),
      input.expectedVersion,
      'expired',
    );
  }

  @Post('crm/remittance/requests/:id/reopen-review')
  @RequestLifecycle(true)
  @ApiOperation({
    summary:
      'Cancel the unpaid Bill and reopen its Request for price or recipient corrections',
  })
  reopenApproved(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Headers('idempotency-key') key: unknown,
    @Body() input: ReopenApprovedRemittanceRequestDto,
  ) {
    return this.requests.changeBeforePayment(
      user.id,
      id.toLowerCase(),
      requireRemittanceKey(key),
      input.expectedVersion,
      'correction',
      input.reason,
    );
  }
}
