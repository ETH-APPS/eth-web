import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { DatabaseModule } from '../database/database.module.js';
import { RemittanceServiceController } from './remittance-service.controller.js';
import { RemittanceServiceService } from './remittance-service.service.js';

@Module({
  imports: [AuthModule, DatabaseModule],
  controllers: [RemittanceServiceController],
  providers: [RemittanceServiceService],
})
export class RemittanceServiceModule {}
