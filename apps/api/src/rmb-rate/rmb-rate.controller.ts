import { Body, Controller, Get, Patch } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthUser } from '../auth/auth-user.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { ApiDataResponse } from '../openapi/api-data-response.decorator.js';
import {
  ApiErrorResponse,
  validationExample,
} from '../openapi/api-error-response.decorator.js';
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
  @ApiErrorResponse(400, {
    cases: { validation: validationExample({ expectedVersion: ['REQUIRED'] }) },
  })
  @ApiErrorResponse(409, {
    description: 'RMB_MARGIN_VERSION_CONFLICT',
    cases: {
      conflict: {
        code: 'RMB_MARGIN_VERSION_CONFLICT',
        message: 'RMB margin version has changed; reload the settings',
      },
    },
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
