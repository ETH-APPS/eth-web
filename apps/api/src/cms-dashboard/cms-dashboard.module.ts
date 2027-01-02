import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { DatabaseModule } from '../database/database.module.js';
import { CmsDashboardController } from './cms-dashboard.controller.js';
import { CmsDashboardService } from './cms-dashboard.service.js';

@Module({
  imports: [AuthModule, DatabaseModule],
  controllers: [CmsDashboardController],
  providers: [CmsDashboardService],
})
export class CmsDashboardModule {}
