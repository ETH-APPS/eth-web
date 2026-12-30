import {
  Body,
  Controller,
  Get,
  Header,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { AccessGuard } from '../auth/auth.guard.js';
import type { AuthUser } from '../auth/auth-user.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { Roles } from '../auth/roles.decorator.js';
import { UserRole } from '../generated/prisma/enums.js';
import { ApiDataResponse } from '../openapi/api-data-response.decorator.js';
import {
  ApiErrorResponse,
  validationExample,
  invalidUuidExample,
  notFoundExample,
} from '../openapi/api-error-response.decorator.js';
import {
  CreateRemittanceServiceDto,
  RemittanceServiceListResponseDto,
  RemittanceServiceQueryDto,
  RemittanceServiceResponseDto,
  UpdateRemittanceServiceDto,
} from './remittance-service.dto.js';
import { RemittanceServiceService } from './remittance-service.service.js';

@Controller('remittance/services')
@UseGuards(AccessGuard)
@Roles(UserRole.CUSTOMER)
@ApiTags('Remittance services')
@ApiBearerAuth()
@ApiErrorResponse(401)
@ApiErrorResponse(403, { description: 'Customer access required' })
export class RemittanceServiceController {
  constructor(private readonly services: RemittanceServiceService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'List my saved recipients',
    description:
      'Ordered by createdAt DESC, then id DESC. Includes saved recipients on inactive providers. A page beyond the results is empty.',
  })
  @ApiDataResponse(200, RemittanceServiceListResponseDto)
  @ApiErrorResponse(400, {
    description: 'Invalid pagination query',
    cases: { validation: validationExample({ page: ['MIN_VALUE'] }) },
  })
  list(
    @CurrentUser() user: AuthUser,
    @Query() query: RemittanceServiceQueryDto,
  ) {
    return this.services.list(user.id, query);
  }

  @Post()
  @ApiErrorResponse(503, {
    description: 'REMITTANCE_RECIPIENT_V2_DISABLED',
    cases: {
      recipientWritesDisabled: {
        code: 'REMITTANCE_RECIPIENT_V2_DISABLED',
        message: 'Internal Server Error',
      },
    },
  })
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Save a recipient on an active provider',
    description:
      'Ownership comes from the token. Saving a recipient does not submit a remittance.',
  })
  @ApiDataResponse(201, RemittanceServiceResponseDto)
  @ApiErrorResponse(400, {
    description:
      'Invalid payload or providerId (INVALID_REFERENCE or PROVIDER_INACTIVE)',
    cases: {
      validation: validationExample({ providerId: ['INVALID_REFERENCE'] }),
      unsupportedMethod: validationExample({
        recipientMethod: ['UNSUPPORTED_METHOD'],
      }),
    },
  })
  create(
    @CurrentUser() user: AuthUser,
    @Body() input: CreateRemittanceServiceDto,
  ) {
    return this.services.create(user.id, input);
  }

  @Patch(':id')
  @ApiErrorResponse(503, {
    description: 'REMITTANCE_RECIPIENT_V2_DISABLED',
    cases: {
      recipientWritesDisabled: {
        code: 'REMITTANCE_RECIPIENT_V2_DISABLED',
        message: 'Internal Server Error',
      },
    },
  })
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Edit my saved recipient',
    description:
      'Partial edits are validated against the resulting destination. A typed provider/method change requires new destination fields. Only a legacy name can be cleared. A different provider must be active.',
  })
  @ApiParam({ name: 'id', schema: { type: 'string', format: 'uuid' } })
  @ApiDataResponse(200, RemittanceServiceResponseDto)
  @ApiErrorResponse(400, {
    description:
      'Invalid ID, payload or new providerId (INVALID_REFERENCE or PROVIDER_INACTIVE)',
    cases: {
      invalidId: invalidUuidExample,
      validation: validationExample({
        recipientMethod: ['UNSUPPORTED_METHOD'],
      }),
    },
  })
  @ApiErrorResponse(404, {
    description: 'Service not found or not owned by the customer',
    cases: { notFound: notFoundExample('Remittance service not found') },
  })
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: UpdateRemittanceServiceDto,
  ) {
    return this.services.update(user.id, id, input);
  }
}
