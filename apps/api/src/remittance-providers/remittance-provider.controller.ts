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
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  getSchemaPath,
  ApiExtraModels,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { AccessGuard } from '../auth/auth.guard.js';
import { Permissions } from '../auth/permissions.decorator.js';
import { Roles } from '../auth/roles.decorator.js';
import { UserPermission, UserRole } from '../generated/prisma/enums.js';
import { MAX_IMAGE_BYTES } from '../media/validate-image.js';
import { ApiDataResponse } from '../openapi/api-data-response.decorator.js';
import {
  ApiErrorResponse,
  validationExample,
  invalidUuidExample,
  notFoundExample,
} from '../openapi/api-error-response.decorator.js';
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
    ApiErrorResponse(401),
    ApiErrorResponse(403, { description: 'Requires CRM_ACCESS' }),
  );
}

@ApiTags('Remittance providers')
@ApiExtraModels(CreateRemittanceProviderDto, UpdateRemittanceProviderDto)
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
  @ApiErrorResponse(401)
  @ApiErrorResponse(403)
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
  @ApiOperation({
    summary: 'Create a provider with a stable code and a nonempty method list',
  })
  @ApiBody({
    schema: { $ref: getSchemaPath(CreateRemittanceProviderDto) },
    examples: {
      alipay: {
        summary: 'Alipay',
        value: {
          code: 'alipay',
          name: 'Alipay',
          category: 'E_WALLET',
          supportedRecipientMethods: ['QR', 'PHONE'],
          isActive: true,
          sortOrder: 0,
        },
      },
      wepay: {
        summary: 'WePay',
        value: {
          code: 'wechat-pay',
          name: 'WePay',
          category: 'E_WALLET',
          supportedRecipientMethods: ['QR'],
          isActive: true,
          sortOrder: 10,
        },
      },
      bankOfChina: {
        summary: 'Bank of China',
        value: {
          code: 'bank-of-china',
          name: 'Bank of China',
          category: 'BANK',
          supportedRecipientMethods: ['BANK_ACCOUNT'],
          isActive: true,
          sortOrder: 20,
        },
      },
    },
  })
  @ApiDataResponse(201, RemittanceProviderResponseDto)
  @ApiErrorResponse(400, {
    cases: {
      validation: validationExample({
        supportedRecipientMethods: ['REQUIRED'],
      }),
    },
  })
  @ApiErrorResponse(409, {
    description: 'Code already in use',
    cases: {
      duplicateCode: {
        code: 'CONFLICT',
        message: 'Remittance provider code is already in use',
      },
    },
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
  @ApiBody({
    schema: { $ref: getSchemaPath(UpdateRemittanceProviderDto) },
    examples: {
      removePhone: {
        summary: 'Replace just the method list',
        value: { supportedRecipientMethods: ['QR'] },
      },
      deactivate: {
        summary: 'Block all new transactions without changing methods',
        value: { isActive: false },
      },
    },
  })
  @ApiParam({ name: 'id', schema: { type: 'string', format: 'uuid' } })
  @ApiDataResponse(200, RemittanceProviderResponseDto)
  @ApiErrorResponse(400, {
    cases: {
      invalidId: invalidUuidExample,
      validation: validationExample({
        supportedRecipientMethods: ['CANNOT_CLEAR_TYPED_METHODS'],
      }),
    },
  })
  @ApiErrorResponse(404, {
    cases: { notFound: notFoundExample('Remittance provider not found') },
  })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: UpdateRemittanceProviderDto,
  ) {
    return this.providers.update(id, input);
  }

  @Post('crm/remittance/providers/:id/logo')
  @CrmAccess()
  @UseInterceptors(
    FileInterceptor('logo', {
      limits: { files: 1, fileSize: MAX_IMAGE_BYTES + 1, fields: 0, parts: 2 },
    }),
  )
  @ApiOperation({
    summary: 'Upload or replace a public provider logo',
    description:
      'One non-animated PNG or WebP up to 5 MiB. Returns a new immutable CDN URL.',
  })
  @ApiParam({ name: 'id', schema: { type: 'string', format: 'uuid' } })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    required: true,
    schema: {
      type: 'object',
      required: ['logo'],
      properties: { logo: { type: 'string', format: 'binary' } },
    },
  })
  @ApiDataResponse(201, RemittanceProviderResponseDto)
  @ApiErrorResponse(413)
  @ApiErrorResponse(400, {
    cases: {
      invalidId: invalidUuidExample,
      validation: validationExample({ logo: ['UNSUPPORTED_FORMAT'] }),
    },
  })
  @ApiErrorResponse(404, {
    cases: { notFound: notFoundExample('Remittance provider not found') },
  })
  replaceLogo(
    @Param('id', ParseUUIDPipe) id: string,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    return this.providers.replaceLogo(id, file);
  }
}
