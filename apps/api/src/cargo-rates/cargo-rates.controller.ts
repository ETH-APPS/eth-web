import {
  Body,
  Controller,
  Get,
  Header,
  Param,
  ParseEnumPipe,
  Put,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AccessGuard } from '../auth/auth.guard.js';
import { Permissions } from '../auth/permissions.decorator.js';
import { ShippingMethod, UserPermission } from '../generated/prisma/client.js';
import { ApiDataResponse } from '../openapi/api-data-response.decorator.js';
import {
  ApiErrorResponse,
  validationExample,
} from '../openapi/api-error-response.decorator.js';
import { CargoRateDto, UpdateCargoRateDto } from './cargo-rates.dto.js';
import { CargoRatesService } from './cargo-rates.service.js';

@ApiTags('Cargo shipping rates')
@Controller()
export class CargoRatesController {
  constructor(private readonly rates: CargoRatesService) {}

  @Get('cargo-rates')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Read the public cargo calculator settings' })
  @ApiDataResponse(200, CargoRateDto, true)
  list() {
    return this.rates.list();
  }

  @Get('cms/cargo-rates')
  @Header('Cache-Control', 'no-store')
  @UseGuards(AccessGuard)
  @Permissions(UserPermission.CMS_ACCESS)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Read cargo calculator settings (CMS_ACCESS)' })
  @ApiDataResponse(200, CargoRateDto, true)
  @ApiErrorResponse(401)
  @ApiErrorResponse(403)
  listCms() {
    return this.rates.list();
  }

  @Put('cms/cargo-rates/:service')
  @Header('Cache-Control', 'no-store')
  @UseGuards(AccessGuard)
  @Permissions(UserPermission.CMS_ACCESS)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Replace one cargo service rate configuration' })
  @ApiDataResponse(200, CargoRateDto)
  @ApiErrorResponse(400, {
    cases: {
      validation: validationExample({ mode: ['INVALID_CONFIGURATION'] }),
    },
  })
  @ApiErrorResponse(409, {
    cases: {
      conflict: {
        code: 'CARGO_RATE_VERSION_CONFLICT',
        message: 'Cargo rate settings changed; reload before saving',
      },
    },
  })
  @ApiErrorResponse(401)
  @ApiErrorResponse(403)
  update(
    @Param('service', new ParseEnumPipe(ShippingMethod))
    service: ShippingMethod,
    @Body() input: UpdateCargoRateDto,
  ) {
    return this.rates.update(service, input);
  }
}
