import {
  Module,
  type MiddlewareConsumer,
  type NestModule,
} from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { AuthModule } from '../auth/auth.module.js';
import { DatabaseModule } from '../database/database.module.js';
import { MediaModule } from '../media/media.module.js';
import { RemittanceServiceController } from './remittance-service.controller.js';
import { RemittanceServiceService } from './remittance-service.service.js';
import { omitHttpLogBodies } from '../logging/logger.js';
import { RemittanceProofStorage } from '../remittance-payments/remittance-proof-storage.js';
import { RemittanceRecipientQrController } from './remittance-recipient-qr.controller.js';
import { RemittanceRecipientQrService } from './remittance-recipient-qr.service.js';

@Module({
  imports: [AuthModule, DatabaseModule, MediaModule],
  controllers: [RemittanceServiceController, RemittanceRecipientQrController],
  providers: [
    RemittanceServiceService,
    RemittanceRecipientQrService,
    RemittanceProofStorage,
  ],
})
export class RemittanceServiceModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer
      .apply((req: Request, res: Response, next: NextFunction) => {
        omitHttpLogBodies(req);
        res.setHeader('Cache-Control', 'no-store');
        next();
      })
      .forRoutes(RemittanceServiceController, RemittanceRecipientQrController);
  }
}
