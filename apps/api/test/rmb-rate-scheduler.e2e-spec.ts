import type { IncomingMessage } from 'node:http';
import { get } from 'node:https';
import { EventEmitter } from 'node:events';
import { Readable } from 'node:stream';
import { Test, type TestingModule } from '@nestjs/testing';
import { PrismaService } from '../src/database/prisma.service.js';
import { Prisma } from '../src/generated/prisma/client.js';
import { configureRmbRateBudget } from '../src/rmb-rate/configure-rmb-rate-budget.js';
import {
  RmbRateClock,
  RmbRateConfig,
} from '../src/rmb-rate/rmb-rate-config.js';
import { RmbRateProvider } from '../src/rmb-rate/rmb-rate-provider.js';
import { RmbRateModule } from '../src/rmb-rate/rmb-rate.module.js';
import { RmbRateScheduler } from '../src/rmb-rate/rmb-rate-scheduler.js';
import {
  RMB_RATE_SETTINGS_ID,
  RmbRateService,
} from '../src/rmb-rate/rmb-rate.service.js';

vi.mock('node:https', () => ({ get: vi.fn() }));

const date = (value: string) => new Date(value);
const friday = date('2026-12-04T07:00:00Z');
const monday = date('2026-12-07T02:00:00Z');
const starts = '2026-12-04T00:00:00Z';
const ends = '2026-12-11T05:00:00Z';
const where = { id: RMB_RATE_SETTINGS_ID };
const config = new RmbRateConfig({
  RMB_RATE_DEPLOYMENT_ENV: 'production',
  RMB_RATE_SCHEDULER_ENABLED: 'true',
  API_CO_ID_KEY: 'test-only',
});

function bankResponse(sourceTime = friday, sell = 2841.15) {
  return {
    is_success: true,
    data: {
      bank_code: 'bca',
      last_fetched_at: +sourceTime,
      rate: {
        'tt-counter': { CNY: { sell: 1 }, cnh: { buy: 100, sell } },
        'e-rate': { CNH: { sell: 2 } },
      },
    },
  };
}

function respond(statusCode: number, body = JSON.stringify(bankResponse())) {
  // No socket is created. Exercise the real provider boundary with a fake response stream.
  vi.mocked(get).mockImplementation((_url, _options, callback) => {
    queueMicrotask(() =>
      callback?.(
        Object.assign(Readable.from([Buffer.from(body)]), {
          statusCode,
        }) as IncomingMessage,
      ),
    );
    return new EventEmitter() as ReturnType<typeof get>;
  });
}

function failTransport(code: 'timeout' | 'network' | 'shutdown') {
  vi.mocked(get).mockImplementation((_url, options) => {
    const req = new EventEmitter();
    const fail = () =>
      req.emit('error', new Error('simulated transport failure'));
    if (code === 'network') queueMicrotask(fail);
    else if (typeof options === 'object' && options && 'signal' in options) {
      options.signal?.addEventListener('abort', fail, { once: true });
    }
    return req as ReturnType<typeof get>;
  });
}

describe('RMB rate scheduler, provider and budget', () => {
  let module: TestingModule;
  let other: TestingModule;
  let db: PrismaService;
  let service: RmbRateService;
  let runner: RmbRateScheduler;
  let second: RmbRateScheduler;
  let now: Date;
  const clock = { now: () => now };
  const provision = (externalUsed = 0, start = starts, end = ends) =>
    configureRmbRateBudget(db, [
      `--starts-at=${start}`,
      `--ends-at=${end}`,
      `--external-used=${externalUsed}`,
    ]);
  const attempts = () =>
    db.rmbRateFetchAttempt.findMany({
      orderBy: [{ slotAt: 'asc' }, { attemptNumber: 'asc' }],
    });
  const settings = () =>
    db.rmbRateSettings.findUniqueOrThrow({
      where,
      include: { currentSnapshot: true },
    });

  async function createRunner() {
    return Test.createTestingModule({ imports: [RmbRateModule] })
      .overrideProvider(RmbRateConfig)
      .useValue(config)
      .overrideProvider(RmbRateClock)
      .useValue(clock)
      .compile();
  }

  beforeAll(async () => {
    if (
      !new URL(process.env.DATABASE_URL ?? 'about:blank').pathname.endsWith(
        '_test',
      )
    )
      throw new Error('Requires a dedicated *_test database');
    // Deliberately do not call init(): tick manually without scheduling a timer.
    module = await createRunner();
    other = await createRunner();
    db = module.get(PrismaService);
    service = module.get(RmbRateService);
    runner = module.get(RmbRateScheduler);
    second = other.get(RmbRateScheduler);
  });

  beforeEach(() => {
    now = friday;
    vi.mocked(get).mockReset();
    respond(200);
  });

  afterEach(async () => {
    await db.rmbRateSettings.update({
      where,
      data: {
        currentSnapshotId: null,
        marginRupiah: 90,
        marginVersion: 1,
        marginUpdatedById: null,
      },
    });
    await db.rmbRateFetchAttempt.deleteMany();
    await db.rmbRateBudgetPeriod.deleteMany();
    await db.rmbRateSnapshot.deleteMany();
  });

  afterAll(async () => {
    await other?.close();
    await module?.close();
  });

  async function tick(at = now) {
    now = at;
    await Promise.all([runner.tick(now), second.tick(now)]);
  }

  it('claims once across processes and only requests the configured BCA source', async () => {
    const budget = await provision();
    const marginBefore = await settings();
    await tick();
    await tick(date('2026-12-04T07:00:59Z'));
    expect(get).toHaveBeenCalledTimes(1);
    expect(get).toHaveBeenCalledWith(
      'https://use.api.co.id/api/bank-rates?bank_code=bca',
      expect.objectContaining({
        headers: { 'x-api-co-id': 'test-only', accept: 'application/json' },
        agent: false,
      }),
      expect.any(Function),
    );
    expect(await attempts()).toMatchObject([
      { slotAt: friday, attemptNumber: 0, status: 'SUCCEEDED' },
    ]);
    expect(
      await db.rmbRateBudgetPeriod.findUnique({ where: { id: budget.id } }),
    ).toMatchObject({ attemptsUsed: 1 });
    const saved = await settings();
    expect(saved).toMatchObject({
      marginVersion: marginBefore.marginVersion,
      marginUpdatedAt: marginBefore.marginUpdatedAt,
      currentSnapshot: {
        sellRate: new Prisma.Decimal('2841.15'),
        sourceFetchedAt: friday,
      },
    });
  });

  it('respects Jakarta weekend, all main slots and no catch-up after restart', async () => {
    await provision();
    for (const at of [
      '2026-12-04T07:01:00Z',
      '2026-12-05T02:00:00Z',
      '2026-12-06T07:00:00Z',
      '2026-12-07T01:59:59Z',
    ])
      await tick(date(at));
    expect(get).not.toHaveBeenCalled();
    for (const at of [
      monday,
      date('2026-12-07T04:00:00Z'),
      date('2026-12-07T07:00:00Z'),
    ])
      await tick(at);
    expect(get).toHaveBeenCalledTimes(3);
    expect((await attempts()).map((a) => a.slotAt.toISOString())).toEqual([
      '2026-12-07T02:00:00.000Z',
      '2026-12-07T04:00:00.000Z',
      '2026-12-07T07:00:00.000Z',
    ]);
  });

  it.each([89, 88])(
    'reserves all 10 future primary slots with %s external hits',
    async (used) => {
      const budget = await provision(used, starts, '2026-12-10T04:00:00Z');
      respond(408);
      await tick(); // Friday 14:00; Mon-Wed 9 slots plus Thu 09:00.
      await tick(date('2026-12-04T07:09:59.999Z'));
      expect(get).toHaveBeenCalledTimes(1);
      await tick(date('2026-12-04T07:10:00Z'));
      const permitted = used === 88;
      expect(get).toHaveBeenCalledTimes(permitted ? 2 : 1);
      expect(
        await db.rmbRateBudgetPeriod.findUnique({ where: { id: budget.id } }),
      ).toMatchObject({ attemptsUsed: permitted ? 2 : 1 });
      expect((await attempts())[0]).toMatchObject({
        status: 'FAILED_RETRYABLE',
        retryAt: date('2026-12-04T07:10:00Z'),
      });
      if (permitted)
        expect((await attempts())[1]).toMatchObject({
          attemptNumber: 1,
          status: 'FAILED_FINAL',
          retryAt: null,
        });
      await tick(date('2026-12-04T07:11:00Z'));
      await tick(date('2026-12-04T07:20:00Z'));
      expect(get).toHaveBeenCalledTimes(permitted ? 2 : 1);
    },
  );

  it('times out after 10 seconds and schedules retry from failure completion', async () => {
    await provision();
    // Control AbortSignal.timeout without faking database/event-loop timers.
    const timeout = new AbortController();
    const timeoutSpy = vi
      .spyOn(AbortSignal, 'timeout')
      .mockReturnValue(timeout.signal);
    const originalGet = vi.mocked(get);
    failTransport('timeout');
    const transport = originalGet.getMockImplementation();
    try {
      originalGet.mockImplementation((url, options, callback) => {
        const req = transport?.(url, options, callback);
        now = date('2026-12-04T07:00:10Z');
        queueMicrotask(() => timeout.abort());
        if (!req) throw new Error('Missing fake transport');
        return req;
      });
      await tick();
      expect(timeoutSpy).toHaveBeenCalledWith(10_000);
      expect((await attempts())[0]).toMatchObject({
        failureCode: 'TIMEOUT',
        retryAt: date('2026-12-04T07:10:10Z'),
      });
    } finally {
      timeoutSpy.mockRestore();
    }
    respond(200);
    await tick(date('2026-12-04T07:10:09.999Z'));
    expect(get).toHaveBeenCalledTimes(1);
    await tick(date('2026-12-04T07:10:10Z'));
    expect(get).toHaveBeenCalledTimes(2);
    expect((await attempts())[1].status).toBe('SUCCEEDED');
  });

  it.each([301, 400, 401, 403, 421, 429, 500, 503])(
    'classifies HTTP %s before parsing the body and counts it once',
    async (status) => {
      const budget = await provision();
      respond(status, 'not json');
      await tick();
      expect(get).toHaveBeenCalledTimes(1);
      expect((await attempts())[0]).toMatchObject({
        httpStatus: status,
        failureCode: 'HTTP_ERROR',
        status: status >= 500 ? 'FAILED_RETRYABLE' : 'FAILED_FINAL',
      });
      expect(
        await db.rmbRateBudgetPeriod.findUnique({ where: { id: budget.id } }),
      ).toMatchObject({ attemptsUsed: 1, exhausted: status === 429 });
      if (status === 429) {
        await tick(monday);
        expect(get).toHaveBeenCalledTimes(1);
      }
    },
  );

  it.each([
    'not json',
    JSON.stringify({ ...bankResponse(), is_success: false }),
    JSON.stringify({
      ...bankResponse(),
      data: { ...bankResponse().data, bank_code: 'BCA' },
    }),
    JSON.stringify({
      ...bankResponse(),
      data: { ...bankResponse().data, last_fetched_at: undefined },
    }),
    JSON.stringify(bankResponse(date('2026-12-07T02:00:00.001Z'))),
    JSON.stringify({
      ...bankResponse(),
      data: {
        ...bankResponse().data,
        rate: { 'tt-counter': { CNH: { buy: 100 } } },
      },
    }),
    JSON.stringify(bankResponse(friday, 2841.151)),
    JSON.stringify(bankResponse(friday, 1e12)),
  ])('rejects invalid data without retry: %s', async (body) => {
    await provision();
    await tick();
    const saved = await settings();
    respond(200, body);
    await tick(monday);
    expect((await attempts())[1]).toMatchObject({
      status: 'FAILED_FINAL',
      failureCode: 'INVALID_DATA',
      retryAt: null,
    });
    expect((await settings()).currentSnapshotId).toBe(saved.currentSnapshotId);
  });

  it('does not replace snapshots with older, equal, or conflicting source timestamps', async () => {
    await provision();
    await tick();
    const saved = await settings();
    await tick(monday); // equal timestamp and rate: same immutable record
    respond(200, JSON.stringify(bankResponse(date('2026-12-04T06:00:00Z'))));
    await tick(date('2026-12-07T04:00:00Z'));
    respond(200, JSON.stringify(bankResponse(friday, 3000)));
    await tick(date('2026-12-07T07:00:00Z'));
    expect(await settings()).toEqual(saved);
    expect(await db.rmbRateSnapshot.count()).toBe(1);
    expect((await attempts()).at(-1)).toMatchObject({
      status: 'FAILED_FINAL',
      failureCode: 'SOURCE_CONFLICT',
    });
    await expect(service.getPublic()).rejects.toMatchObject({
      response: { code: 'RMB_RATE_EXPIRED' },
    });
  });

  it('commits a newer source without losing a concurrent margin update; expired first source stays expired', async () => {
    const budget = await provision();
    const who = await db.user.create({
      data: { firstName: 'Margin editor', email: 'rmb-scheduler@example.test' },
    });
    try {
      respond(200, JSON.stringify(bankResponse(date('2026-12-01T07:00:00Z'))));
      await Promise.all([tick(), service.updateMargin(100, 1, who.id)]);
      await expect(service.getPublic()).rejects.toMatchObject({
        response: { code: 'RMB_RATE_EXPIRED' },
      });
      expect(await settings()).toMatchObject({
        marginRupiah: 100,
        marginVersion: 2,
        marginUpdatedById: who.id,
      });
      // Simulate out-of-order completion across workers with two reserved attempts.
      const current = await db.rmbRateFetchAttempt.create({
        data: {
          slotAt: monday,
          attemptNumber: 0,
          budgetPeriodId: budget.id,
          status: 'IN_FLIGHT',
          startedAt: monday,
        },
      });
      const old = await db.rmbRateFetchAttempt.create({
        data: {
          slotAt: date('2026-12-07T04:00:00Z'),
          attemptNumber: 0,
          budgetPeriodId: budget.id,
          status: 'IN_FLIGHT',
          startedAt: monday,
        },
      });
      now = monday;
      await Promise.all([
        service.finishAttempt(
          current,
          {
            ok: true,
            sellRate: new Prisma.Decimal('2900.01'),
            sourceFetchedAt: monday,
            receivedAt: now,
          },
          now,
        ),
        service.finishAttempt(
          old,
          {
            ok: true,
            sellRate: new Prisma.Decimal('2800.01'),
            sourceFetchedAt: friday,
            receivedAt: now,
          },
          now,
        ),
      ]);
      expect(await service.getPublic()).toMatchObject({
        estimatedRate: '3000.01',
        sourceFetchedAt: monday.toISOString(),
      });
    } finally {
      await db.user.delete({ where: { id: who.id } });
    }
    expect((await settings()).marginUpdatedById).toBeNull();
  });

  it('marks abandoned claims UNKNOWN, never refunds them, and never catches up a missed retry', async () => {
    const b = await provision();
    failTransport('network');
    await tick();
    expect((await attempts())[0]).toMatchObject({
      failureCode: 'NETWORK',
      status: 'FAILED_RETRYABLE',
    });
    await tick(date('2026-12-04T07:11:00Z'));
    await db.rmbRateFetchAttempt.updateMany({
      data: { status: 'IN_FLIGHT', retryAt: null },
    });
    await tick(date('2026-12-04T07:12:00Z'));
    expect(await attempts()).toMatchObject([
      { status: 'UNKNOWN', retryAt: null },
    ]);
    expect(get).toHaveBeenCalledTimes(1);
    expect(
      (await db.rmbRateBudgetPeriod.findUniqueOrThrow({ where: { id: b.id } }))
        .attemptsUsed,
    ).toBe(1);
  });

  it('makes no request for missing, ambiguous, or full budgets', async () => {
    await tick();
    const full = await provision(100);
    await tick();
    await db.rmbRateBudgetPeriod.update({
      where: { id: full.id },
      data: { externalUsed: 0 },
    });
    await db.rmbRateBudgetPeriod.create({
      data: {
        startsAt: date('2026-12-03T00:00:00Z'),
        endsAt: date(ends),
        externalUsed: 0,
        reconciledAt: now,
      },
    });
    await tick();
    expect(get).not.toHaveBeenCalled();
    expect(await attempts()).toEqual([]);
  });

  it('reconciles without resetting attempts or exhausted and serializes overlapping provisions', async () => {
    const result = await Promise.allSettled([
      provision(),
      provision(0, '2026-12-03T00:00:00Z'),
    ]);
    expect(result.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const period = await db.rmbRateBudgetPeriod.findFirstOrThrow();
    const start = period.startsAt.toISOString();
    respond(429);
    await tick();
    await expect(provision(100, start)).rejects.toThrow('Combined usage');
    await expect(provision(-1, start)).rejects.toThrow('integer');
    await expect(provision(2, start, '2026-12-12T00:00:00Z')).rejects.toThrow(
      'Cannot change boundaries',
    );
    await expect(provision(2, '2026-02-30T00:00:00Z')).rejects.toThrow(
      'valid UTC date',
    );
    await expect(provision(2, start)).resolves.toMatchObject({
      externalUsed: 2,
      attemptsUsed: 1,
      exhausted: true,
    });
    await expect(
      provision(0, ends, '2026-12-28T00:00:00Z'),
    ).resolves.toMatchObject({ attemptsUsed: 0, exhausted: false });
    expect(get).toHaveBeenCalledTimes(1);
  });

  it('does not fetch at startup or schedule live work by default in any environment', async () => {
    expect(
      () =>
        new RmbRateConfig({
          RMB_RATE_DEPLOYMENT_ENV: 'staging',
          RMB_RATE_SCHEDULER_ENABLED: 'true',
          NODE_ENV: 'production',
        }),
    ).toThrow('requires production');
    expect(
      () =>
        new RmbRateConfig({
          RMB_RATE_DEPLOYMENT_ENV: 'production',
          RMB_RATE_SCHEDULER_ENABLED: 'true',
        }),
    ).toThrow('API_CO_ID_KEY');
    expect(
      () => new RmbRateConfig({ API_CO_ID_AUTH_HEADER: 'Authorization' }),
    ).toThrow('Invalid API_CO_ID_AUTH_HEADER');
    vi.useFakeTimers();
    try {
      for (const env of ['development', 'staging', 'production']) {
        const disabled = new RmbRateScheduler(
          db,
          new RmbRateConfig({ RMB_RATE_DEPLOYMENT_ENV: env }),
          clock,
          module.get(RmbRateProvider),
          service,
        );
        disabled.onModuleInit();
        await disabled.tick(now);
      }
      expect(vi.getTimerCount()).toBe(0);
      const live = new RmbRateScheduler(
        db,
        config,
        clock,
        module.get(RmbRateProvider),
        service,
      );
      live.onModuleInit();
      expect(vi.getTimerCount()).toBe(1);
      expect(get).not.toHaveBeenCalled();
      await live.onModuleDestroy();
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('aborts an in-flight request on shutdown and never retries it', async () => {
    await provision();
    failTransport('shutdown');
    const stopping = await createRunner();
    const live = stopping.get(RmbRateScheduler);
    const pending = live.tick(now);
    try {
      await vi.waitFor(() => expect(get).toHaveBeenCalledTimes(1));
    } finally {
      await stopping.close();
      await pending;
    }
    expect((await attempts())[0]).toMatchObject({
      status: 'FAILED_FINAL',
      failureCode: 'SHUTDOWN',
      retryAt: null,
    });
    await tick(date('2026-12-04T07:10:00Z'));
    expect(get).toHaveBeenCalledTimes(1);
  });

  it('includes the later primary slots today in the retry reserve', async () => {
    now = date('2026-12-04T02:00:00Z');
    const budget = await provision(97, starts, '2026-12-04T07:01:00Z');
    respond(503);
    await tick();
    await tick(date('2026-12-04T02:10:00Z'));
    expect(get).toHaveBeenCalledTimes(1);
    respond(200);
    await tick(date('2026-12-04T04:00:00Z'));
    await tick(date('2026-12-04T07:00:00Z'));
    expect(get).toHaveBeenCalledTimes(3);
    expect(
      await db.rmbRateBudgetPeriod.findUniqueOrThrow({
        where: { id: budget.id },
      }),
    ).toMatchObject({ externalUsed: 97, attemptsUsed: 3 });
  });
});
