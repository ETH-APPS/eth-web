import {
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../database/prisma.service.js';
import type { RmbRateBudgetPeriod } from '../generated/prisma/client.js';
import { RmbRateClock, RmbRateConfig } from './rmb-rate-config.js';
import { RmbRateProvider } from './rmb-rate-provider.js';
import {
  futurePrimarySlotCount,
  isJakartaWeekday,
  MINUTE,
  primarySlotAt,
} from './rmb-rate-schedule.js';
import { RmbRateService } from './rmb-rate.service.js';

@Injectable()
export class RmbRateScheduler implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RmbRateScheduler.name);
  private readonly shutdown = new AbortController();
  private timer?: NodeJS.Timeout;
  private running?: Promise<void>;

  constructor(
    private readonly db: PrismaService,
    private readonly config: RmbRateConfig,
    private readonly clock: RmbRateClock,
    private readonly provider: RmbRateProvider,
    private readonly rates: RmbRateService,
  ) {}

  onModuleInit() {
    if (!this.config.credentials) return;
    this.timer = setInterval(() => {
      void this.tick(this.clock.now()).catch(() =>
        this.logger.error({ event: 'rmb_rate.tick_failed' }),
      );
    }, 30_000);
  }

  async onModuleDestroy() {
    clearInterval(this.timer);
    this.shutdown.abort();
    await this.running?.catch(() =>
      this.logger.error({ event: 'rmb_rate.shutdown_tick_failed' }),
    );
  }

  async tick(now: Date) {
    if (
      !this.config.credentials ||
      this.running ||
      this.shutdown.signal.aborted
    )
      return;
    this.running = this.run(now);
    try {
      await this.running;
    } finally {
      this.running = undefined;
    }
  }

  private async run(now: Date) {
    const abandoned = await this.db.rmbRateFetchAttempt.updateMany({
      where: {
        status: 'IN_FLIGHT',
        startedAt: { lte: new Date(now.getTime() - MINUTE) },
      },
      data: { status: 'UNKNOWN', finishedAt: now, failureCode: 'ABANDONED' },
    });
    if (abandoned.count)
      this.logger.warn({
        event: 'rmb_rate.abandoned_attempts',
        count: abandoned.count,
      });
    if (!isJakartaWeekday(now)) return;
    const primary = primarySlotAt(now);
    if (primary) await this.execute(primary, 0);
    const retryNow = this.clock.now();
    const parents = await this.db.rmbRateFetchAttempt.findMany({
      where: {
        attemptNumber: 0,
        status: 'FAILED_RETRYABLE',
        retryAt: { gt: new Date(retryNow.getTime() - MINUTE), lte: retryNow },
      },
      select: { slotAt: true },
    });
    for (const { slotAt } of parents) await this.execute(slotAt, 1);
  }

  private async execute(slotAt: Date, attemptNumber: 0 | 1) {
    if (this.shutdown.signal.aborted) return;
    const claim = await this.db.$transaction(async (db) => {
      // Shared with other schedulers; exclusive against edits to period coverage.
      await db.$queryRaw`SELECT pg_advisory_xact_lock_shared(68541, 2)::text`;
      const at = this.clock.now();
      const periods = await db.$queryRaw<RmbRateBudgetPeriod[]>`
        SELECT * FROM "RmbRateBudgetPeriod" WHERE "startsAt" <= ${at} AND ${at} < "endsAt"
        ORDER BY "startsAt" FOR UPDATE`;
      if (periods.length !== 1) {
        this.logger.warn({
          event: 'rmb_rate.budget_unavailable',
          periodCount: periods.length,
        });
        return null;
      }
      const period = periods[0];
      const now = this.clock.now();
      if (
        now < period.startsAt ||
        now >= period.endsAt ||
        this.shutdown.signal.aborted ||
        !isJakartaWeekday(now)
      )
        return null;
      if (attemptNumber === 0) {
        if (primarySlotAt(now)?.getTime() !== slotAt.getTime()) return null;
      } else {
        const parent = await db.rmbRateFetchAttempt.findUnique({
          where: { slotAt_attemptNumber: { slotAt, attemptNumber: 0 } },
        });
        if (
          parent?.status !== 'FAILED_RETRYABLE' ||
          !parent.retryAt ||
          now < parent.retryAt ||
          now.getTime() >= parent.retryAt.getTime() + MINUTE
        )
          return null;
      }
      const remaining =
        period.limit - period.externalUsed - period.attemptsUsed;
      const reserve =
        attemptNumber === 1 ? futurePrimarySlotCount(now, period.endsAt) : 0;
      if (period.exhausted || remaining < 1 + reserve) return null;

      // Do not contend with the finishing transaction on an existing tuple.
      const existing = await db.rmbRateFetchAttempt.findUnique({
        where: { slotAt_attemptNumber: { slotAt, attemptNumber } },
        select: { id: true },
      });
      if (existing) return null;

      const id = randomUUID();
      const { count } = await db.rmbRateFetchAttempt.createMany({
        data: {
          id,
          slotAt,
          attemptNumber,
          budgetPeriodId: period.id,
          status: 'IN_FLIGHT',
          startedAt: now,
        },
        skipDuplicates: true,
      });
      if (!count) return null;
      await db.rmbRateBudgetPeriod.update({
        where: { id: period.id },
        data: { attemptsUsed: { increment: 1 } },
      });
      return {
        attempt: await db.rmbRateFetchAttempt.findUniqueOrThrow({
          where: { id },
        }),
        remaining: remaining - 1,
      };
    });
    if (!claim) return;
    const fetched = await this.provider.fetchRate(this.shutdown.signal);
    const result =
      !fetched.ok && fetched.retryable && this.shutdown.signal.aborted
        ? ({ ok: false, code: 'SHUTDOWN', retryable: false } as const)
        : fetched;
    const finished = await this.rates.finishAttempt(
      claim.attempt,
      result,
      this.clock.now(),
    );
    if (!finished) return;
    const event = {
      event: 'rmb_rate.attempt_finished',
      slotAt: slotAt.toISOString(),
      attemptNumber,
      status: finished.status,
      failureCode: finished.failureCode,
      httpStatus: finished.httpStatus,
      remaining: claim.remaining,
    };
    if (finished.status === 'SUCCEEDED') this.logger.log(event);
    else this.logger.warn(event);
  }
}
