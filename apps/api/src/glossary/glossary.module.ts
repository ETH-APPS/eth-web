import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { DatabaseModule } from '../database/database.module.js';
import { GlossaryController } from './glossary.controller.js';
import { GlossaryService } from './glossary.service.js';

@Module({
  imports: [AuthModule, DatabaseModule],
  controllers: [GlossaryController],
  providers: [GlossaryService],
})
export class GlossaryModule {}
