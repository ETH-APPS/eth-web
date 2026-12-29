import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { Prisma } from '../generated/prisma/client.js';
import { fieldValidationException } from '../http/validation-exception.js';
import type {
  CreateRemittanceServiceDto,
  RemittanceServiceQueryDto,
  UpdateRemittanceServiceDto,
} from './remittance-service.dto.js';

const serviceSelect = {
  id: true,
  providerId: true,
  provider: {
    select: {
      id: true,
      code: true,
      name: true,
      category: true,
      isActive: true,
    },
  },
  accountIdentifier: true,
  fullName: true,
  phone: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.RemittanceServiceSelect;

async function requireActiveProvider(
  db: Prisma.TransactionClient,
  providerId: string,
) {
  // Lock the status through the write so a concurrent CRM deactivation cannot race the check.
  const [provider] = await db.$queryRaw<{ isActive: boolean }[]>`
    SELECT "isActive" FROM "RemittanceProvider" WHERE id = ${providerId}::uuid FOR SHARE`;
  if (!provider)
    throw fieldValidationException({ providerId: ['INVALID_REFERENCE'] });
  if (!provider.isActive)
    throw fieldValidationException({ providerId: ['PROVIDER_INACTIVE'] });
}

@Injectable()
export class RemittanceServiceService {
  constructor(private readonly prisma: PrismaService) {}

  async list(customerId: string, { page, limit }: RemittanceServiceQueryDto) {
    const where = { customerId };
    const [items, total] = await this.prisma.$transaction(
      [
        this.prisma.remittanceService.findMany({
          where,
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          skip: (page - 1) * limit,
          take: limit,
          select: serviceSelect,
        }),
        this.prisma.remittanceService.count({ where }),
      ],
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
    return {
      items,
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  create(customerId: string, input: CreateRemittanceServiceDto) {
    return this.prisma.$transaction(async (db) => {
      await requireActiveProvider(db, input.providerId);
      return db.remittanceService.create({
        data: {
          customerId,
          providerId: input.providerId,
          accountIdentifier: input.accountIdentifier,
          fullName: input.fullName,
          phone: input.phone,
        },
        select: serviceSelect,
      });
    });
  }

  update(customerId: string, id: string, input: UpdateRemittanceServiceDto) {
    return this.prisma.$transaction(async (db) => {
      // Serialize provider changes for this service and avoid inspecting unowned rows.
      const [owned] = await db.$queryRaw<{ providerId: string }[]>`
        SELECT "providerId" FROM "RemittanceService"
        WHERE id = ${id}::uuid AND "customerId" = ${customerId}::uuid FOR UPDATE`;
      if (!owned) throw new NotFoundException('Remittance service not found');

      const providerId = input.providerId?.toLowerCase();
      const newProviderId =
        providerId === owned.providerId ? undefined : providerId;
      if (newProviderId) await requireActiveProvider(db, newProviderId);

      return db.remittanceService.update({
        where: { id, customerId },
        data: {
          providerId: newProviderId,
          accountIdentifier: input.accountIdentifier,
          fullName: input.fullName,
          phone: input.phone,
        },
        select: serviceSelect,
      });
    });
  }
}
