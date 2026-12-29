import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { Prisma } from '../generated/prisma/client.js';
import type {
  CreateRemittanceProviderDto,
  UpdateRemittanceProviderDto,
} from './remittance-provider.dto.js';

const providerSelect = {
  id: true,
  code: true,
  name: true,
  category: true,
  isActive: true,
  sortOrder: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.RemittanceProviderSelect;

@Injectable()
export class RemittanceProviderService {
  constructor(private readonly prisma: PrismaService) {}

  list(activeOnly: boolean) {
    return this.prisma.remittanceProvider.findMany({
      where: activeOnly ? { isActive: true } : {},
      orderBy: [{ sortOrder: 'asc' }, { code: 'asc' }],
      select: providerSelect,
    });
  }

  async create(data: CreateRemittanceProviderDto) {
    try {
      return await this.prisma.remittanceProvider.create({
        data,
        select: providerSelect,
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException(
          'Remittance provider code is already in use',
        );
      }
      throw error;
    }
  }

  async update(id: string, data: UpdateRemittanceProviderDto) {
    try {
      return await this.prisma.remittanceProvider.update({
        where: { id },
        data: {
          name: data.name,
          category: data.category,
          isActive: data.isActive,
          sortOrder: data.sortOrder,
        },
        select: providerSelect,
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2025'
      ) {
        throw new NotFoundException('Remittance provider not found');
      }
      throw error;
    }
  }
}
