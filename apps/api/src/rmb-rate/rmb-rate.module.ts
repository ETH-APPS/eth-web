import {
  Module,
  RequestMethod,
  type MiddlewareConsumer,
  type NestModule,
} from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { AuthModule } from '../auth/auth.module.js';
import { DatabaseModule } from '../database/database.module.js';
import { RmbRateClock, RmbRateConfig } from './rmb-rate-config.js';
import { RmbRateController } from './rmb-rate.controller.js';
import { RmbRateProvider } from './rmb-rate-provider.js';
import { RmbRateScheduler } from './rmb-rate-scheduler.js';
import { RmbRateService } from './rmb-rate.service.js';

@Module({
  imports: [AuthModule, DatabaseModule],
  controllers: [RmbRateController],
  providers: [
    RmbRateClock,
    {
      provide: RmbRateConfig,
      useFactory: () => new RmbRateConfig(process.env),
    },
    RmbRateService,
    RmbRateProvider,
    RmbRateScheduler,
  ],
  exports: [RmbRateService],
})
export class RmbRateModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    // Before guards and validation so errors also carry no-store.
    consumer
      .apply((_req: Request, res: Response, next: NextFunction) => {
        res.setHeader('Cache-Control', 'no-store');
        next();
      })
      .forRoutes(
        { path: 'rmb-rate', method: RequestMethod.GET },
        { path: 'cms/rmb-rate', method: RequestMethod.ALL },
      );
  }
}
