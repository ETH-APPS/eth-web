import { Body, Controller, Get, Patch } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
} from '@nestjs/swagger';
import type { AuthUser } from '../auth/auth-user.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { ApiDataResponse } from '../openapi/api-data-response.decorator.js';
import { ApiErrorResponseDto } from '../openapi/api-error-response.dto.js';
import {
  CmsRmbRateDto,
  PublicRmbRateDto,
} from './dto/rmb-rate-response.dto.js';
import { UpdateRmbRateDto } from './dto/update-rmb-rate.dto.js';
import { RmbRateCmsAccess } from './rmb-rate-cms-access.decorator.js';
import { RmbRateService } from './rmb-rate.service.js';

@ApiTags('RMB rate')
@Controller()
export class RmbRateController {
  constructor(private readonly rates: RmbRateService) {}

  @Get('rmb-rate')
  @ApiOperation({ summary: 'Read the stored RMB estimate rate' })
  @ApiDataResponse(200, PublicRmbRateDto)
  @ApiServiceUnavailableResponse({
    type: ApiErrorResponseDto,
    description: 'RMB_RATE_UNAVAILABLE or RMB_RATE_EXPIRED',
  })
  getPublic(): Promise<PublicRmbRateDto> {
    return this.rates.getPublic();
  }

  @Get('cms/rmb-rate')
  @RmbRateCmsAccess()
  @ApiOperation({ summary: 'Read RMB margin and source status (CMS_ACCESS)' })
  @ApiDataResponse(200, CmsRmbRateDto)
  getCms(): Promise<CmsRmbRateDto> {
    return this.rates.getCms();
  }

  @Patch('cms/rmb-rate')
  @RmbRateCmsAccess()
  @ApiOperation({
    summary: 'Update the RMB margin with the expected version (CMS_ACCESS)',
  })
  @ApiDataResponse(200, CmsRmbRateDto)
  @ApiBadRequestResponse({ type: ApiErrorResponseDto })
  @ApiConflictResponse({
    type: ApiErrorResponseDto,
    description: 'RMB_MARGIN_VERSION_CONFLICT',
  })
  updateMargin(
    @Body() dto: UpdateRmbRateDto,
    @CurrentUser() user: AuthUser,
  ): Promise<CmsRmbRateDto> {
    return this.rates.updateMargin(
      dto.marginRupiah,
      dto.expectedVersion,
      user.id,
    );
  }
}
