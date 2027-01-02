import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { DatabaseModule } from '../database/database.module.js';
import { PaymentBankAccountController } from './payment-bank-account.controller.js';
import { PaymentBankAccountService } from './payment-bank-account.service.js';

@Module({
  imports: [AuthModule, DatabaseModule],
  controllers: [PaymentBankAccountController],
  providers: [PaymentBankAccountService],
})
export class PaymentBankAccountModule {}
