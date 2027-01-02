import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { Prisma } from '../generated/prisma/client.js';
import type {
  CreatePaymentBankAccountDto,
  UpdatePaymentBankAccountDto,
} from './payment-bank-account.dto.js';

const accountSelect = {
  id: true,
  bankName: true,
  accountNumber: true,
  accountHolderName: true,
  isActive: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.PaymentBankAccountSelect;

@Injectable()
export class PaymentBankAccountService {
  constructor(private readonly prisma: PrismaService) {}

  list(activeOnly: boolean) {
    return this.prisma.paymentBankAccount.findMany({
      where: activeOnly ? { isActive: true } : {},
      orderBy: [{ bankName: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
      select: accountSelect,
    });
  }

  create(data: CreatePaymentBankAccountDto) {
    return this.prisma.paymentBankAccount.create({
      data,
      select: accountSelect,
    });
  }

  async update(id: string, data: UpdatePaymentBankAccountDto) {
    try {
      return await this.prisma.paymentBankAccount.update({
        where: { id },
        data,
        select: accountSelect,
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2025'
      ) {
        throw new NotFoundException('Payment bank account not found');
      }
      throw error;
    }
  }
}
