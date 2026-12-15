import { ConflictException, Injectable } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import {
  ShippingMethod,
  type CargoShippingRate,
} from '../generated/prisma/client.js';
import { fieldValidationException } from '../http/validation-exception.js';
import {
  type CargoRateOptionDto,
  type UpdateCargoRateDto,
} from './cargo-rates.dto.js';

const services = [ShippingMethod.FCL, ShippingMethod.LCL, ShippingMethod.AIR];

@Injectable()
export class CargoRatesService {
  constructor(private readonly prisma: PrismaService) {}

  async list() {
    const rows = await this.prisma.cargoShippingRate.findMany();
    return services.map((service) => {
      const row = rows.find((item) => item.service === service);
      if (!row) throw new Error(`Missing cargo rate configuration: ${service}`);
      return this.response(row);
    });
  }

  async update(service: ShippingMethod, input: UpdateCargoRateDto) {
    const options = input.options.map((option) => ({
      id: option.id,
      price: option.price,
      label: option.label.trim(),
    }));
    const labels = options.map((option) =>
      option.label.toLocaleLowerCase('id-ID'),
    );
    const ids = options.map((option) => option.id);
    const invalidOptions =
      options.some((option) => !option.label) ||
      new Set(labels).size !== labels.length ||
      new Set(ids).size !== ids.length;
    if (invalidOptions)
      throw fieldValidationException({ options: ['INVALID_OPTIONS'] });
    if (input.mode === 'MANUAL' && (input.fixedPrice != null || options.length))
      throw fieldValidationException({ mode: ['INVALID_CONFIGURATION'] });
    if (input.mode === 'FIXED' && (input.fixedPrice == null || options.length))
      throw fieldValidationException({ mode: ['INVALID_CONFIGURATION'] });
    if (
      input.mode === 'DROPDOWN' &&
      (input.fixedPrice != null || !options.length)
    )
      throw fieldValidationException({ mode: ['INVALID_CONFIGURATION'] });

    return this.prisma.$transaction(async (db) => {
      const result = await db.cargoShippingRate.updateMany({
        where: { service, version: input.expectedVersion },
        data: {
          mode: input.mode,
          fixedPrice: input.fixedPrice ?? null,
          options,
          version: { increment: 1 },
          updatedAt: new Date(),
        },
      });
      if (result.count !== 1)
        throw new ConflictException({
          code: 'CARGO_RATE_VERSION_CONFLICT',
          message: 'Cargo rate settings changed; reload before saving',
        });
      return this.response(
        await db.cargoShippingRate.findUniqueOrThrow({ where: { service } }),
      );
    });
  }

  private response(row: CargoShippingRate) {
    return {
      service: row.service,
      mode: row.mode as 'MANUAL' | 'FIXED' | 'DROPDOWN',
      fixedPrice: row.fixedPrice,
      options: row.options as unknown as CargoRateOptionDto[],
      version: row.version,
      updatedAt: row.updatedAt.toISOString(),
    };
  }
}
