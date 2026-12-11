import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { DatabaseModule } from '../database/database.module.js';
import { CargoRatesController } from './cargo-rates.controller.js';
import { CargoRatesService } from './cargo-rates.service.js';

@Module({
  imports: [AuthModule, DatabaseModule],
  controllers: [CargoRatesController],
  providers: [CargoRatesService],
})
export class CargoRatesModule {}
