import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsUUID, ValidateIf } from 'class-validator';
import { PrismaService } from '../database/prisma.service.js';
import { fieldValidationException } from '../http/validation-exception.js';
import {
  extendPaymentWindow,
  lockRemittanceBill,
  lockRemittancePayment,
  RemittanceClock,
  replacementWindow,
  topUpWindow,
} from '../remittance-requests/remittance-bill.js';
import { remittanceMutation } from '../remittance-requests/remittance-mutation.js';
import { CancelRemittanceRequestDto } from '../remittance-requests/remittance-request.dto.js';

const modes = ['TOP_UP', 'REPLACEMENT'] as const;
type Mode = (typeof modes)[number];

export class ReopenRemittanceProofDto extends CancelRemittanceRequestDto {
  @ApiProperty({ enum: modes })
  @IsIn(modes)
  mode!: Mode;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Required in REPLACEMENT mode; forbidden in TOP_UP mode.',
  })
  @ValidateIf(
    (input: ReopenRemittanceProofDto) =>
      input.mode === 'REPLACEMENT' || input.paymentId !== undefined,
  )
  @IsUUID()
  paymentId?: string;
}

export class ReopenedRemittanceProofDto {
  @ApiProperty({ format: 'uuid' }) billId!: string;
  @ApiProperty({ type: 'integer' }) version!: number;
  @ApiProperty({ enum: modes }) mode!: Mode;
  @ApiProperty({ type: String, format: 'uuid', nullable: true }) paymentId!:
    string | null;
  @ApiProperty({ format: 'date-time' }) openedAt!: string;
  @ApiProperty({ format: 'date-time' }) dueAt!: string;
}

@Injectable()
export class RemittanceProofReopenService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: RemittanceClock,
  ) {}

  open(
    actorId: string,
    billId: string,
    key: string,
    input: ReopenRemittanceProofDto,
  ) {
    if (input.mode === 'TOP_UP' && input.paymentId !== undefined)
      throw fieldValidationException({ paymentId: ['UNEXPECTED_FOR_TOP_UP'] });
    const paymentId = input.paymentId?.toLowerCase() ?? null;
    return remittanceMutation(
      this.prisma,
      { actorId, scope: `bill-reopen-proof:${billId}`, key },
      { resourceType: 'RemittanceBill', resourceId: billId },
      [input.expectedVersion, input.mode, paymentId, input.reason],
      async (db) => {
        const location = await db.remittanceBill.findUnique({
          where: { id: billId },
          select: { requestId: true },
        });
        if (!location) throw new NotFoundException('Bill not found');
        await lockRemittanceBill(db, location.requestId, billId);
        const bill = await db.remittanceBill.findUniqueOrThrow({
          where: { id: billId },
          include: { request: { select: { status: true } } },
        });
        if (
          bill.requestId !== location.requestId ||
          bill.request.status !== 'APPROVED' ||
          bill.status !== 'AWAITING_PAYMENT' ||
          bill.version !== input.expectedVersion
        )
          throw new ConflictException('Bill state or version has changed');
        const now = this.clock.now();
        let previous = topUpWindow(bill);
        if (paymentId) {
          const belongs = await db.remittancePayment.findFirst({
            where: { id: paymentId, billId },
            select: { id: true },
          });
          if (!belongs)
            throw new NotFoundException('Payment not found on Bill');
          await lockRemittancePayment(db, paymentId);
          const payment = await db.remittancePayment.findUniqueOrThrow({
            where: { id: paymentId },
          });
          previous = replacementWindow(payment);
          if (!previous || payment.billId !== billId)
            throw new ConflictException(
              'Only rejected payments accept replacement proof',
            );
        } else if (
          !(await db.remittancePayment.findFirst({
            where: { billId, status: 'VERIFIED' },
            select: { id: true },
          }))
        ) {
          throw new ConflictException(
            'Top-up requires a verified underpayment',
          );
        }
        const { openedAt, dueAt } = extendPaymentWindow(previous, now);
        if (paymentId)
          await db.remittancePayment.update({
            where: { id: paymentId },
            data: { replacementOpenedAt: openedAt, replacementDueAt: dueAt },
          });
        const { version } = await db.remittanceBill.update({
          where: { id: billId },
          data: {
            version: { increment: 1 },
            ...(paymentId
              ? { resubmissionDueAt: dueAt }
              : { topUpOpenedAt: openedAt, topUpDueAt: dueAt }),
          },
          select: { version: true },
        });
        const response = {
          billId,
          version,
          mode: input.mode,
          paymentId,
          openedAt: openedAt.toISOString(),
          dueAt: dueAt.toISOString(),
        };
        await db.remittanceActivityLog.create({
          data: {
            requestId: bill.requestId,
            actorId,
            action: 'BILL_PROOF_UPLOAD_REOPENED',
            createdAt: now,
            metadata: {
              ...response,
              reason: input.reason,
              previousVersion: input.expectedVersion,
            },
          },
        });
        return response;
      },
    );
  }
}
