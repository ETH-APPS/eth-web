import {
  applyDecorators,
  Body,
  Controller,
  Get,
  Header,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { AccessGuard } from '../auth/auth.guard.js';
import { Permissions } from '../auth/permissions.decorator.js';
import { Roles } from '../auth/roles.decorator.js';
import { UserPermission, UserRole } from '../generated/prisma/enums.js';
import { ApiDataResponse } from '../openapi/api-data-response.decorator.js';
import { ApiErrorResponseDto } from '../openapi/api-error-response.dto.js';
import {
  CreateRemittanceProviderDto,
  RemittanceProviderResponseDto,
  UpdateRemittanceProviderDto,
} from './remittance-provider.dto.js';
import { RemittanceProviderService } from './remittance-provider.service.js';

function CrmAccess() {
  return applyDecorators(
    UseGuards(AccessGuard),
    Permissions(UserPermission.CRM_ACCESS),
    Header('Cache-Control', 'no-store'),
    ApiBearerAuth(),
    ApiUnauthorizedResponse({ type: ApiErrorResponseDto }),
    ApiForbiddenResponse({
      type: ApiErrorResponseDto,
      description: 'Requires CRM_ACCESS',
    }),
  );
}

@ApiTags('Remittance providers')
@Controller()
export class RemittanceProviderController {
  constructor(private readonly providers: RemittanceProviderService) {}

  @Get('remittance/providers')
  @Header('Cache-Control', 'no-store')
  @UseGuards(AccessGuard)
  @Roles(UserRole.CUSTOMER)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'List active providers for customers',
    description: 'Ordered by sortOrder ASC, then code ASC.',
  })
  @ApiDataResponse(200, RemittanceProviderResponseDto, true)
  @ApiUnauthorizedResponse({ type: ApiErrorResponseDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  listCustomer() {
    return this.providers.list(true);
  }

  @Get('crm/remittance/providers')
  @CrmAccess()
  @ApiOperation({
    summary: 'List all providers, including inactive providers',
    description: 'Ordered by sortOrder ASC, then code ASC.',
  })
  @ApiDataResponse(200, RemittanceProviderResponseDto, true)
  listCrm() {
    return this.providers.list(false);
  }

  @Post('crm/remittance/providers')
  @CrmAccess()
  @ApiOperation({ summary: 'Create a provider with a stable code' })
  @ApiDataResponse(201, RemittanceProviderResponseDto)
  @ApiBadRequestResponse({ type: ApiErrorResponseDto })
  @ApiConflictResponse({
    type: ApiErrorResponseDto,
    description: 'Code already in use',
  })
  create(@Body() input: CreateRemittanceProviderDto) {
    return this.providers.create(input);
  }

  @Patch('crm/remittance/providers/:id')
  @CrmAccess()
  @ApiOperation({
    summary: 'Update provider settings',
    description: 'Omitted fields are preserved. Code is immutable.',
  })
  @ApiParam({ name: 'id', schema: { type: 'string', format: 'uuid' } })
  @ApiDataResponse(200, RemittanceProviderResponseDto)
  @ApiBadRequestResponse({ type: ApiErrorResponseDto })
  @ApiNotFoundResponse({ type: ApiErrorResponseDto })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: UpdateRemittanceProviderDto,
  ) {
    return this.providers.update(id, input);
  }
}
