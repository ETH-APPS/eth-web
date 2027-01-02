import {
  Module,
  type MiddlewareConsumer,
  type NestModule,
} from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { AuthModule } from '../auth/auth.module.js';
import { DatabaseModule } from '../database/database.module.js';
import { omitHttpLogBodies } from '../logging/logger.js';
import { RemittanceRequestModule } from '../remittance-requests/remittance-request.module.js';
import { RemittancePaymentController } from './remittance-payment.controller.js';
import { RemittancePaymentService } from './remittance-payment.service.js';
import { RemittancePaymentReviewService } from './remittance-payment-review.service.js';
import { RemittanceProofReopenService } from './remittance-proof-reopen.js';
import {
  RemittancePaymentUploadInterceptor,
  RemittanceReplacementUploadInterceptor,
} from './remittance-payment-upload.interceptor.js';
import { RemittanceProofStorage } from './remittance-proof-storage.js';
import { RemittancePayoutService } from './remittance-payout.service.js';
import { RemittanceRefundService } from './remittance-refund.service.js';

@Module({
  imports: [AuthModule, DatabaseModule, RemittanceRequestModule],
  controllers: [RemittancePaymentController],
  providers: [
    RemittancePaymentService,
    RemittancePayoutService,
    RemittanceRefundService,
    RemittancePaymentReviewService,
    RemittanceProofReopenService,
    RemittancePaymentUploadInterceptor,
    RemittanceReplacementUploadInterceptor,
    RemittanceProofStorage,
  ],
})
export class RemittancePaymentModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer
      .apply((req: Request, res: Response, next: NextFunction) => {
        omitHttpLogBodies(req);
        res.setHeader('Cache-Control', 'no-store');
        next();
      })
      .forRoutes(RemittancePaymentController);
  }
}
