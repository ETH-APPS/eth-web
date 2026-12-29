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
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiHeader,
  ApiNotFoundResponse,
  ApiOperation,
  ApiParam,
  ApiServiceUnavailableResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { AccessGuard } from '../auth/auth.guard.js';
import type { AuthUser } from '../auth/auth-user.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { Permissions } from '../auth/permissions.decorator.js';
import { Roles } from '../auth/roles.decorator.js';
import { UserPermission, UserRole } from '../generated/prisma/enums.js';
import { fieldValidationException } from '../http/validation-exception.js';
import { ApiDataResponse } from '../openapi/api-data-response.decorator.js';
import { ApiErrorResponseDto } from '../openapi/api-error-response.dto.js';
import {
  CancelRemittanceRequestDto,
  CancelUnpaidRemittanceRequestDto,
  ReopenApprovedRemittanceRequestDto,
  CreateRemittanceRequestDto,
  CrmRemittanceRequestDetailDto,
  CrmRemittanceRequestListDto,
  CrmRemittanceRequestQueryDto,
  idempotencyKeyPattern,
  RemittanceRequestDetailDto,
  RemittanceRequestListDto,
  RemittanceRequestQueryDto,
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
    ApiUnauthorizedResponse({ type: ApiErrorResponseDto }),
    ApiForbiddenResponse({
      type: ApiErrorResponseDto,
      description: crm ? 'Requires CRM_ACCESS' : 'Requires customer role',
    }),
  );
}

function RequestDetailErrors() {
  return applyDecorators(
    ApiParam({ name: 'id', schema: { type: 'string', format: 'uuid' } }),
    ApiBadRequestResponse({ type: ApiErrorResponseDto }),
    ApiNotFoundResponse({ type: ApiErrorResponseDto }),
  );
}

function RequestReview() {
  return applyDecorators(
    RequestAccess(true),
    RequestDetailErrors(),
    ApiDataResponse(200, CrmRemittanceRequestDetailDto),
    ApiConflictResponse({
      type: ApiErrorResponseDto,
      description:
        'REMITTANCE_REQUEST_VERSION_CONFLICT or REMITTANCE_REQUEST_NOT_PENDING',
    }),
    ApiServiceUnavailableResponse({
      type: ApiErrorResponseDto,
      description: 'REMITTANCE_REVIEW_DISABLED',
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
    ApiConflictResponse({ type: ApiErrorResponseDto }),
    ApiServiceUnavailableResponse({ type: ApiErrorResponseDto }),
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
  @ApiBadRequestResponse({
    type: ApiErrorResponseDto,
    description:
      'Invalid input, missing/invalid key, or unavailable service/provider selection',
  })
  @ApiConflictResponse({
    type: ApiErrorResponseDto,
    description:
      'REMITTANCE_ESTIMATE_CHANGED or REMITTANCE_IDEMPOTENCY_CONFLICT',
  })
  @ApiServiceUnavailableResponse({
    type: ApiErrorResponseDto,
    description: 'RMB_RATE_UNAVAILABLE or RMB_RATE_EXPIRED',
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
  @ApiBadRequestResponse({ type: ApiErrorResponseDto })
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
  })
  @ApiDataResponse(200, RemittanceRequestDetailDto)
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
  @ApiBadRequestResponse({ type: ApiErrorResponseDto })
  listCrm(@Query() query: CrmRemittanceRequestQueryDto) {
    return this.requests.listCrm(query);
  }

  @Get('crm/remittance/requests/:id')
  @RequestAccess(true)
  @RequestDetailErrors()
  @ApiOperation({
    summary: 'Read a CRM remittance request including its activity timeline',
  })
  @ApiDataResponse(200, CrmRemittanceRequestDetailDto)
  detailCrm(@Param('id', ParseUUIDPipe) id: string) {
    return this.requests.detailCrm(id);
  }

  @Patch('crm/remittance/requests/:id')
  @RequestReview()
  @ApiOperation({
    summary: 'Save CRM corrections without approving or issuing a Bill',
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
    required: true,
    schema: { type: 'string', pattern: idempotencyKeyPattern.source },
    description:
      'Required for Phase 10 cancellation. Legacy pending-only cancellation without a key is retained while the Phase 10 flag is off.',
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
