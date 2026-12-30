import {
  applyDecorators,
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
  ForbiddenException,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiOkResponse,
  ApiOperation,
  ApiProperty,
  ApiTags,
} from '@nestjs/swagger';
import type { Response } from 'express';
import { AccessGuard } from '../auth/auth.guard.js';
import type { AuthUser } from '../auth/auth-user.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { Permissions } from '../auth/permissions.decorator.js';
import { Roles } from '../auth/roles.decorator.js';
import { fieldValidationException } from '../http/validation-exception.js';
import { MAX_IMAGE_BYTES } from '../media/validate-image.js';
import { ApiDataResponse } from '../openapi/api-data-response.decorator.js';
import {
  ApiErrorResponse,
  validationExample,
  notFoundExample,
} from '../openapi/api-error-response.decorator.js';
import { RemittanceRecipientQrService } from './remittance-recipient-qr.service.js';

class RecipientQrDto {
  @ApiProperty({ format: 'uuid' }) qrAssetId!: string;
  @ApiProperty() mimeType!: string;
  @ApiProperty({ type: 'integer' }) sizeBytes!: number;
  @ApiProperty({ type: String, format: 'date-time' }) uploadedAt!: string;
  @ApiProperty() contentPath!: string;
}

function QrUpload() {
  return applyDecorators(
    UseInterceptors(
      FileInterceptor('file', {
        limits: { files: 1, fileSize: MAX_IMAGE_BYTES, fields: 0, parts: 2 },
      }),
    ),
    ApiConsumes('multipart/form-data'),
    ApiBody({
      required: true,
      schema: {
        type: 'object',
        required: ['file'],
        properties: { file: { type: 'string', format: 'binary' } },
      },
    }),
    ApiDataResponse(201, RecipientQrDto),
    ApiErrorResponse(404, {
      cases: { notFound: notFoundExample('Customer not found') },
    }),
    ApiErrorResponse(413),
    ApiErrorResponse(503, {
      cases: {
        storageUnavailable: {
          code: 'INTERNAL_ERROR',
          message: 'Internal Server Error',
        },
        disabled: {
          code: 'REMITTANCE_RECIPIENT_V2_DISABLED',
          message: 'Internal Server Error',
        },
      },
    }),
    ApiErrorResponse(400, {
      cases: { validation: validationExample({ file: ['INVALID_IMAGE'] }) },
    }),
  );
}

@Controller()
@UseGuards(AccessGuard)
@ApiBearerAuth()
@ApiTags('Remittance recipient QR')
@ApiErrorResponse(401)
@ApiErrorResponse(403)
export class RemittanceRecipientQrController {
  constructor(private readonly qrs: RemittanceRecipientQrService) {}

  @Post('remittance/recipient-qrs')
  @Roles('CUSTOMER')
  @QrUpload()
  @ApiOperation({ summary: 'Upload one private recipient QR for myself' })
  upload(
    @CurrentUser() user: AuthUser,
    @UploadedFile() file?: Express.Multer.File,
    @Body() body?: object,
  ) {
    if (Object.keys(body ?? {}).length)
      throw fieldValidationException({ file: ['UNKNOWN_MULTIPART_FIELD'] });
    return this.qrs.upload(user.id, user.id, file);
  }

  @Post('crm/remittance/customers/:customerId/recipient-qrs')
  @Permissions('CRM_ACCESS')
  @QrUpload()
  @ApiOperation({
    summary:
      'Upload one private recipient QR for the specified customer (CRM_ACCESS)',
  })
  uploadForCustomer(
    @CurrentUser() user: AuthUser,
    @Param('customerId', ParseUUIDPipe) customerId: string,
    @UploadedFile() file?: Express.Multer.File,
    @Body() body?: object,
  ) {
    if (Object.keys(body ?? {}).length)
      throw fieldValidationException({ file: ['UNKNOWN_MULTIPART_FIELD'] });
    return this.qrs.upload(customerId, user.id, file);
  }

  @Get('remittance/recipient-qrs/:id/content')
  @ApiErrorResponse(404, {
    cases: { notFound: notFoundExample('Recipient QR not found') },
  })
  @ApiErrorResponse(503)
  @ApiOperation({
    summary:
      'Download a recipient QR as a private attachment (owner or CRM_ACCESS)',
  })
  @ApiOkResponse({
    content: Object.fromEntries(
      ['image/jpeg', 'image/png', 'image/webp'].map((type) => [
        type,
        { schema: { type: 'string', format: 'binary' } },
      ]),
    ),
  })
  async content(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Res() res: Response,
  ) {
    if (user.role !== 'CUSTOMER' && !user.permissions.includes('CRM_ACCESS'))
      throw new ForbiddenException('Insufficient access');
    const { body, mimeType, extension } = await this.qrs.read(user, id);
    res.set({
      'Content-Type': mimeType,
      'Content-Length': String(body.length),
      'Content-Disposition': `attachment; filename="recipient-qr.${extension}"`,
      'X-Content-Type-Options': 'nosniff',
    });
    res.end(body);
  }
}
