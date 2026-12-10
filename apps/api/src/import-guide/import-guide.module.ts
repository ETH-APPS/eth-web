import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { DatabaseModule } from '../database/database.module.js';
import { ImportGuideController } from './import-guide.controller.js';
import { ImportGuideService } from './import-guide.service.js';

@Module({
  imports: [AuthModule, DatabaseModule],
  controllers: [ImportGuideController],
  providers: [ImportGuideService],
})
export class ImportGuideModule {}
