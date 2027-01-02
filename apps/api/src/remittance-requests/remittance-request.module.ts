import {
  Module,
  type MiddlewareConsumer,
  type NestModule,
} from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { omitHttpLogBodies } from '../logging/logger.js';
import { AuthModule } from '../auth/auth.module.js';
import { DatabaseModule } from '../database/database.module.js';
import { MediaModule } from '../media/media.module.js';
import { RmbRateModule } from '../rmb-rate/rmb-rate.module.js';
import { RemittanceClock } from './remittance-bill.js';
import { RemittanceRequestController } from './remittance-request.controller.js';
import { RemittanceRequestService } from './remittance-request.service.js';

@Module({
  imports: [AuthModule, DatabaseModule, MediaModule, RmbRateModule],
  controllers: [RemittanceRequestController],
  providers: [RemittanceRequestService, RemittanceClock],
  exports: [RemittanceClock],
})
export class RemittanceRequestModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer
      .apply((req: Request, res: Response, next: NextFunction) => {
        // Request detail and CRM cancellation include private refund destinations.
        omitHttpLogBodies(req);
        res.setHeader('Cache-Control', 'no-store');
        next();
      })
      .forRoutes(RemittanceRequestController);
  }
}
