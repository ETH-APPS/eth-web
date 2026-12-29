import {
  ConflictException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import {
  Prisma,
  type RmbRateFetchAttempt,
} from '../generated/prisma/client.js';
import { RmbRateClock } from './rmb-rate-config.js';
import { RMB_RATE_SOURCE, type ProviderResult } from './rmb-rate-provider.js';
import {
  MINUTE,
  RMB_RATE_SCHEDULE,
  SOURCE_MAX_AGE,
} from './rmb-rate-schedule.js';

export const RMB_RATE_SETTINGS_ID = 'bca-cnh-tt-counter';
const quote = { ...RMB_RATE_SOURCE, quoteCurrency: 'IDR' } as const;
const settingsQuery = {
  where: { id: RMB_RATE_SETTINGS_ID },
  include: { currentSnapshot: true },
} as const;
type Settings = Prisma.RmbRateSettingsGetPayload<typeof settingsQuery>;

function currentRate(settings: Settings, now: Date) {
  const snapshot = settings.currentSnapshot;
  if (!snapshot)
    return {
      status: 'UNAVAILABLE',
      source: null,
      effectiveRate: null,
    } as const;
  const validUntil = new Date(
    snapshot.sourceFetchedAt.getTime() + SOURCE_MAX_AGE,
  );
  return {
    status: now >= validUntil ? ('EXPIRED' as const) : ('AVAILABLE' as const),
    effectiveRate: snapshot.sellRate.plus(settings.marginRupiah).toFixed(2),
    source: {
      ...quote,
      sellRate: snapshot.sellRate.toFixed(2),
      sourceFetchedAt: snapshot.sourceFetchedAt.toISOString(),
      receivedAt: snapshot.receivedAt.toISOString(),
      validUntil: validUntil.toISOString(),
    },
  };
}

@Injectable()
export class RmbRateService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: RmbRateClock,
  ) {}

  async getPublic(db?: Prisma.TransactionClient) {
    // Submit holds the quote version stable until the Request commits.
    if (db) {
      await db.$queryRaw`SELECT id FROM "RmbRateSettings" WHERE id = ${RMB_RATE_SETTINGS_ID} FOR SHARE`;
    }
    const settings = db
      ? await db.rmbRateSettings.findUniqueOrThrow(settingsQuery)
      : await this.readSettings();
    const rate = currentRate(settings, this.clock.now());
    if (rate.status !== 'AVAILABLE') {
      throw new ServiceUnavailableException({
        code: `RMB_RATE_${rate.status}`,
        message:
          rate.status === 'EXPIRED'
            ? 'RMB estimate rate has expired'
            : 'RMB estimate rate is not available',
      });
    }
    return {
      ...quote,
      estimatedRate: rate.effectiveRate,
      adminFeeRmb: '50.00' as const,
      sourceFetchedAt: rate.source.sourceFetchedAt,
      validUntil: rate.source.validUntil,
      snapshotVersion: `${settings.currentSnapshotId}:${settings.marginVersion}`,
    };
  }

  async getCms() {
    return this.cmsResponse(await this.readSettings());
  }

  async updateMargin(
    marginRupiah: number,
    expectedVersion: number,
    actorId: string,
  ) {
    return this.prisma.$transaction(async (db) => {
      // Prisma Int is 32-bit; a larger client version cannot match a row.
      const result =
        expectedVersion <= 2_147_483_647
          ? await db.rmbRateSettings.updateMany({
              where: { ...settingsQuery.where, marginVersion: expectedVersion },
              data: {
                marginRupiah,
                marginVersion: { increment: 1 },
                marginUpdatedAt: this.clock.now(),
                marginUpdatedById: actorId,
              },
            })
          : { count: 0 };
      if (result.count !== 1) {
        throw new ConflictException({
          code: 'RMB_MARGIN_VERSION_CONFLICT',
          message: 'RMB margin version has changed; reload the settings',
        });
      }
      return this.cmsResponse(
        await db.rmbRateSettings.findUniqueOrThrow(settingsQuery),
      );
    });
  }

  async finishAttempt(
    attempt: RmbRateFetchAttempt,
    result: ProviderResult,
    finishedAt: Date,
  ) {
    return this.prisma.$transaction(async (db) => {
      if (!result.ok && result.httpStatus === 429) {
        // Match claim's budget-first lock order.
        await db.$queryRaw`SELECT id FROM "RmbRateBudgetPeriod" WHERE id = ${attempt.budgetPeriodId}::uuid FOR UPDATE`;
      }
      const claimed = await db.rmbRateFetchAttempt.updateMany({
        where: { id: attempt.id, status: 'IN_FLIGHT' },
        data: { finishedAt },
      });
      if (!claimed.count) return null;
      let snapshotId: string | undefined;
      if (result.ok) {
        await db.$queryRaw`SELECT id FROM "RmbRateSettings" WHERE id = ${RMB_RATE_SETTINGS_ID} FOR UPDATE`;
        const { currentSnapshot } =
          await db.rmbRateSettings.findUniqueOrThrow(settingsQuery);
        const order = currentSnapshot
          ? result.sourceFetchedAt.getTime() -
            currentSnapshot.sourceFetchedAt.getTime()
          : 1;
        if (order > 0) {
          const snapshot = await db.rmbRateSnapshot.create({
            data: {
              ...RMB_RATE_SOURCE,
              sellRate: result.sellRate,
              sourceFetchedAt: result.sourceFetchedAt,
              receivedAt: result.receivedAt,
            },
          });
          snapshotId = snapshot.id;
          await db.rmbRateSettings.update({
            where: settingsQuery.where,
            data: { currentSnapshotId: snapshotId },
          });
        } else if (order === 0 && currentSnapshot) {
          if (currentSnapshot.sellRate.eq(result.sellRate))
            snapshotId = currentSnapshot.id;
          else
            result = { ok: false, code: 'SOURCE_CONFLICT', retryable: false };
        }
      }
      if (!result.ok && result.httpStatus === 429) {
        await db.rmbRateBudgetPeriod.update({
          where: { id: attempt.budgetPeriodId },
          data: { exhausted: true },
        });
      }
      const retry =
        !result.ok && result.retryable && attempt.attemptNumber === 0;
      return db.rmbRateFetchAttempt.update({
        where: { id: attempt.id },
        data: {
          status: result.ok
            ? 'SUCCEEDED'
            : retry
              ? 'FAILED_RETRYABLE'
              : 'FAILED_FINAL',
          snapshotId,
          httpStatus: result.ok ? undefined : result.httpStatus,
          failureCode: result.ok ? undefined : result.code,
          retryAt: retry ? new Date(finishedAt.getTime() + 10 * MINUTE) : null,
        },
      });
    });
  }

  private readSettings() {
    return this.prisma.$transaction(
      (db) => db.rmbRateSettings.findUniqueOrThrow(settingsQuery),
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  private cmsResponse(settings: Settings) {
    const rate = currentRate(settings, this.clock.now());
    return {
      marginRupiah: settings.marginRupiah,
      marginVersion: settings.marginVersion,
      marginUpdatedAt: settings.marginUpdatedAt.toISOString(),
      marginUpdatedById: settings.marginUpdatedById,
      sourceStatus: rate.status,
      source: rate.source,
      effectiveRate: rate.effectiveRate,
      schedule: RMB_RATE_SCHEDULE,
    };
  }
}
