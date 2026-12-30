import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { DatabaseModule } from '../database/database.module.js';
import { MediaModule } from '../media/media.module.js';
import { RemittanceProviderController } from './remittance-provider.controller.js';
import { RemittanceProviderService } from './remittance-provider.service.js';

@Module({
  imports: [AuthModule, DatabaseModule, MediaModule],
  controllers: [RemittanceProviderController],
  providers: [RemittanceProviderService],
})
export class RemittanceProviderModule {}
