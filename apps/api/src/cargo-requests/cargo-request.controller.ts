import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { UserRole } from '../generated/prisma/client.js';
import { AccessGuard } from '../auth/auth.guard.js';
import type { AuthUser } from '../auth/auth-user.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { Roles } from '../auth/roles.decorator.js';
import { ApiDataResponse } from '../openapi/api-data-response.decorator.js';
import {
  ApiErrorResponse,
  validationExample,
  invalidUuidExample,
  notFoundExample,
} from '../openapi/api-error-response.decorator.js';
import { CargoRequestDto } from './dto/cargo-request.dto.js';
import { CargoRequestResponseDto } from './dto/cargo-request-response.dto.js';
import { ReviewCargoRequestDto } from './dto/review-cargo-request.dto.js';
import { StaffCargoRequestQueryDto } from './dto/staff-cargo-request-query.dto.js';
import { CargoRequestService } from './cargo-request.service.js';

@Controller('cargo-requests')
@UseGuards(AccessGuard)
@Roles(UserRole.CUSTOMER)
@ApiTags('Cargo requests')
@ApiBearerAuth()
@ApiErrorResponse(401, { description: 'Missing or invalid access token' })
@ApiErrorResponse(403, { description: 'Customer access required' })
export class CargoRequestController {
  constructor(private readonly cargoRequests: CargoRequestService) {}

  @Post()
  @ApiOperation({ summary: 'Submit a cargo request for review' })
  @ApiDataResponse(201, CargoRequestResponseDto)
  @ApiErrorResponse(400, {
    cases: { validation: validationExample({ shippingMethod: ['REQUIRED'] }) },
  })
  create(@CurrentUser() user: AuthUser, @Body() input: CargoRequestDto) {
    return this.cargoRequests.create(user.id, input);
  }

  @Get()
  @ApiOperation({ summary: 'List my cargo requests' })
  @ApiDataResponse(200, CargoRequestResponseDto, true)
  list(@CurrentUser() user: AuthUser) {
    return this.cargoRequests.listForCustomer(user.id);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get my cargo request' })
  @ApiDataResponse(200, CargoRequestResponseDto)
  @ApiErrorResponse(400, { cases: { invalidId: invalidUuidExample } })
  @ApiErrorResponse(404, {
    cases: { notFound: notFoundExample('Cargo request not found') },
  })
  get(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.cargoRequests.getForCustomer(user.id, id);
  }

  @Put(':id')
  @ApiOperation({ summary: 'Resubmit a cargo request after revision' })
  @ApiDataResponse(200, CargoRequestResponseDto)
  @ApiErrorResponse(400, {
    cases: {
      invalidId: invalidUuidExample,
      validation: validationExample({ shippingMethod: ['REQUIRED'] }),
    },
  })
  @ApiErrorResponse(404, {
    cases: { notFound: notFoundExample('Cargo request not found') },
  })
  @ApiErrorResponse(409, {
    cases: {
      stateChanged: {
        code: 'CONFLICT',
        message: 'Cargo request is not awaiting revision',
      },
    },
  })
  resubmit(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: CargoRequestDto,
  ) {
    return this.cargoRequests.resubmit(user.id, id, input);
  }
}

@Controller('staff/cargo-requests')
@UseGuards(AccessGuard)
@Roles(UserRole.STAFF)
@ApiTags('Staff cargo requests')
@ApiBearerAuth()
@ApiErrorResponse(401, { description: 'Missing or invalid access token' })
@ApiErrorResponse(403, { description: 'Staff access required' })
export class StaffCargoRequestController {
  constructor(private readonly cargoRequests: CargoRequestService) {}

  @Get()
  @ApiOperation({ summary: 'List cargo requests for staff review' })
  @ApiDataResponse(200, CargoRequestResponseDto, true)
  @ApiErrorResponse(400, {
    cases: { validation: validationExample({ status: ['ENUM_VALUE'] }) },
  })
  list(@Query() query: StaffCargoRequestQueryDto) {
    return this.cargoRequests.listForStaff(query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get a cargo request for staff review' })
  @ApiDataResponse(200, CargoRequestResponseDto)
  @ApiErrorResponse(400, { cases: { invalidId: invalidUuidExample } })
  @ApiErrorResponse(404, {
    cases: { notFound: notFoundExample('Cargo request not found') },
  })
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.cargoRequests.getForStaff(id);
  }

  @Post(':id/review')
  @ApiOperation({
    summary: 'Approve, request revision, or reject a cargo request',
  })
  @ApiDataResponse(201, CargoRequestResponseDto)
  @ApiErrorResponse(400, {
    cases: {
      invalidId: invalidUuidExample,
      missingReason: {
        code: 'BAD_REQUEST',
        message: 'A reason is required for this decision',
      },
    },
  })
  @ApiErrorResponse(404, {
    cases: { notFound: notFoundExample('Cargo request not found') },
  })
  @ApiErrorResponse(409, {
    cases: {
      stateChanged: {
        code: 'CONFLICT',
        message: 'Cargo request is not pending review',
      },
    },
  })
  review(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
    @Body() input: ReviewCargoRequestDto,
  ) {
    return this.cargoRequests.review(id, user.id, input);
  }
}
