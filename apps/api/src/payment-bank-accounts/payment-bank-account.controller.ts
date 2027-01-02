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
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { AccessGuard } from '../auth/auth.guard.js';
import { Permissions } from '../auth/permissions.decorator.js';
import { Roles } from '../auth/roles.decorator.js';
import { UserPermission, UserRole } from '../generated/prisma/enums.js';
import { ApiDataResponse } from '../openapi/api-data-response.decorator.js';
import {
  ApiErrorResponse,
  validationExample,
  invalidUuidExample,
  notFoundExample,
} from '../openapi/api-error-response.decorator.js';
import {
  CreatePaymentBankAccountDto,
  PaymentBankAccountResponseDto,
  UpdatePaymentBankAccountDto,
} from './payment-bank-account.dto.js';
import { PaymentBankAccountService } from './payment-bank-account.service.js';

function BankAccountAccess(crm = false) {
  return applyDecorators(
    UseGuards(AccessGuard),
    crm ? Permissions(UserPermission.CRM_ACCESS) : Roles(UserRole.CUSTOMER),
    Header('Cache-Control', 'no-store'),
    ApiBearerAuth(),
    ApiErrorResponse(401),
    ApiErrorResponse(403, {
      description: crm ? 'Requires CRM_ACCESS' : 'Requires customer role',
    }),
  );
}

const listDescription =
  'Unpaginated array; ordered by bankName ASC, createdAt ASC, then id ASC.';

@ApiTags('Remittance payment bank accounts')
@Controller()
export class PaymentBankAccountController {
  constructor(private readonly accounts: PaymentBankAccountService) {}

  @Get('remittance/payment-bank-accounts')
  @BankAccountAccess()
  @ApiOperation({
    summary: 'List active company bank accounts',
    description: listDescription,
  })
  @ApiDataResponse(200, PaymentBankAccountResponseDto, true)
  listCustomer() {
    return this.accounts.list(true);
  }

  @Get('crm/remittance/payment-bank-accounts')
  @BankAccountAccess(true)
  @ApiOperation({
    summary: 'List all company bank accounts, including inactive ones',
    description: listDescription,
  })
  @ApiDataResponse(200, PaymentBankAccountResponseDto, true)
  listCrm() {
    return this.accounts.list(false);
  }

  @Post('crm/remittance/payment-bank-accounts')
  @BankAccountAccess(true)
  @ApiOperation({
    summary: 'Create a company bank account',
    description: 'Text fields are trimmed. New accounts are active by default.',
  })
  @ApiDataResponse(201, PaymentBankAccountResponseDto)
  @ApiErrorResponse(400, {
    cases: { validation: validationExample({ bankName: ['REQUIRED'] }) },
  })
  create(@Body() input: CreatePaymentBankAccountDto) {
    return this.accounts.create(input);
  }

  @Patch('crm/remittance/payment-bank-accounts/:id')
  @BankAccountAccess(true)
  @ApiOperation({
    summary: 'Update company bank account details or activation',
    description: 'Omitted fields are preserved. Text fields are trimmed.',
  })
  @ApiParam({ name: 'id', schema: { type: 'string', format: 'uuid' } })
  @ApiDataResponse(200, PaymentBankAccountResponseDto)
  @ApiErrorResponse(400, {
    cases: {
      invalidId: invalidUuidExample,
      validation: validationExample({ bankName: ['REQUIRED'] }),
    },
  })
  @ApiErrorResponse(404, {
    cases: { notFound: notFoundExample('Payment bank account not found') },
  })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: UpdatePaymentBankAccountDto,
  ) {
    return this.accounts.update(id, input);
  }
}
