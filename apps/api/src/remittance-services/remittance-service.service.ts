import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { Prisma } from '../generated/prisma/client.js';
import { fieldValidationException } from '../http/validation-exception.js';
import { SpacesStorage } from '../media/spaces-storage.js';
import {
  lockProviderForSelection,
  providerResponse,
  savedProviderSelect,
} from '../remittance-providers/remittance-provider-record.js';
import type {
  CreateRemittanceServiceDto,
  RemittanceServiceQueryDto,
  UpdateRemittanceServiceDto,
} from './remittance-service.dto.js';
import {
  mergeRecipient,
  recipientFields,
  recipientV2Enabled,
  requireRecipientV2,
  validateRecipient,
} from './remittance-recipient.js';

const serviceSelect = {
  id: true,
  providerId: true,
  provider: {
    select: savedProviderSelect,
  },
  ...recipientFields,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.RemittanceServiceSelect;

async function requireActiveProvider(
  db: Prisma.TransactionClient,
  providerId: string,
  activeRequired = true,
) {
  // Lock the status through the write so a concurrent CRM deactivation cannot race the check.
  const provider = await lockProviderForSelection(db, providerId);
  if (!provider)
    throw fieldValidationException({ providerId: ['INVALID_REFERENCE'] });
  if (activeRequired && !provider.isActive)
    throw fieldValidationException({ providerId: ['PROVIDER_INACTIVE'] });
  return provider;
}

@Injectable()
export class RemittanceServiceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: SpacesStorage,
  ) {}

  private response(
    row: Prisma.RemittanceServiceGetPayload<{ select: typeof serviceSelect }>,
  ) {
    return { ...row, provider: providerResponse(this.storage, row.provider) };
  }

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
      items: items.map((row) => this.response(row)),
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  async create(customerId: string, input: CreateRemittanceServiceDto) {
    const saved = await this.prisma.$transaction(async (db) => {
      const provider = await requireActiveProvider(db, input.providerId);
      const recipient = mergeRecipient(input, {}, false);
      if (recipient.recipientMethod) requireRecipientV2();
      await validateRecipient(db, customerId, recipient, {
        supportedMethods: provider.supportedRecipientMethods,
        requireMethod: recipientV2Enabled(),
      });
      return db.remittanceService.create({
        data: {
          customerId,
          providerId: input.providerId,
          ...recipient,
        },
        select: serviceSelect,
      });
    });
    return this.response(saved);
  }

  async update(
    customerId: string,
    id: string,
    input: UpdateRemittanceServiceDto,
  ) {
    const saved = await this.prisma.$transaction(async (db) => {
      // Serialize provider changes for this service and avoid inspecting unowned rows.
      const [owned] = await db.$queryRaw<{ providerId: string }[]>`
        SELECT "providerId" FROM "RemittanceService"
        WHERE id = ${id}::uuid AND "customerId" = ${customerId}::uuid FOR UPDATE`;
      if (!owned) throw new NotFoundException('Remittance service not found');

      const providerId = input.providerId?.toLowerCase();
      const newProviderId =
        providerId === owned.providerId ? undefined : providerId;
      const previous = await db.remittanceService.findUniqueOrThrow({
        where: { id, customerId },
        select: serviceSelect,
      });
      const provider = await requireActiveProvider(
        db,
        newProviderId ?? owned.providerId,
        Boolean(newProviderId),
      );
      const recipient = mergeRecipient(input, previous, Boolean(newProviderId));
      if (recipient.recipientMethod || previous.recipientMethod)
        requireRecipientV2();
      await validateRecipient(db, customerId, recipient, {
        supportedMethods: provider.supportedRecipientMethods,
        requireMethod: recipientV2Enabled(),
      });

      return db.remittanceService.update({
        where: { id, customerId },
        data: {
          providerId: newProviderId,
          ...recipient,
        },
        select: serviceSelect,
      });
    });
    return this.response(saved);
  }
}
