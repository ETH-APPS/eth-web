import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { PrismaService } from '../database/prisma.service.js';

function parseUtc(value: string | undefined, option: string) {
  if (
    !value ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/.test(value)
  ) {
    throw new BudgetInputError(
      `${option} must be an ISO UTC timestamp with seconds and Z`,
    );
  }
  const date = new Date(value);
  const canonical = value.replace(
    /(?:\.(\d{1,3}))?Z$/,
    (_, ms: string | undefined) => `.${(ms ?? '').padEnd(3, '0')}Z`,
  );
  if (!Number.isFinite(date.getTime()) || date.toISOString() !== canonical) {
    throw new BudgetInputError(`${option} is not a valid UTC date`);
  }
  return date;
}

class BudgetInputError extends Error {}

export async function configureRmbRateBudget(
  db: PrismaService,
  args: string[],
) {
  let values;
  try {
    ({ values } = parseArgs({
      args,
      options: {
        'starts-at': { type: 'string' },
        'ends-at': { type: 'string' },
        'external-used': { type: 'string' },
      },
    }));
  } catch {
    throw new BudgetInputError(
      'Expected --starts-at, --ends-at and --external-used',
    );
  }
  const startsAt = parseUtc(values['starts-at'], '--starts-at');
  const endsAt = parseUtc(values['ends-at'], '--ends-at');
  const rawUsed = values['external-used'];
  if (startsAt >= endsAt)
    throw new BudgetInputError('Period start must be before its end');
  if (!rawUsed || !/^\d{1,3}$/.test(rawUsed) || Number(rawUsed) > 100) {
    throw new BudgetInputError(
      '--external-used must be an integer between 0 and 100',
    );
  }
  const externalUsed = Number(rawUsed);

  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(68541, 2)::text`;
    const periods = await tx.rmbRateBudgetPeriod.findMany({
      where: { startsAt: { lt: endsAt }, endsAt: { gt: startsAt } },
    });
    if (periods.some((p) => p.startsAt.getTime() !== startsAt.getTime()))
      throw new BudgetInputError('Budget periods cannot overlap');
    const current = periods[0];
    if (current) {
      if (
        current.endsAt.getTime() !== endsAt.getTime() &&
        (current.attemptsUsed > 0 || current.exhausted)
      ) {
        throw new BudgetInputError(
          'Cannot change boundaries of a period that has been used',
        );
      }
      if (current.attemptsUsed + externalUsed > current.limit)
        throw new BudgetInputError('Combined usage exceeds the period limit');
      return tx.rmbRateBudgetPeriod.update({
        where: { id: current.id },
        data: { endsAt, externalUsed, reconciledAt: new Date() },
      });
    }
    return tx.rmbRateBudgetPeriod.create({
      data: { startsAt, endsAt, externalUsed, reconciledAt: new Date() },
    });
  });
}

async function main() {
  let db: PrismaService | undefined;
  try {
    db = new PrismaService();
    console.log(
      JSON.stringify(await configureRmbRateBudget(db, process.argv.slice(2))),
    );
  } catch (error) {
    console.error(
      error instanceof BudgetInputError
        ? error.message
        : 'RMB budget configuration failed; check the database configuration and migration',
    );
    process.exitCode = 1;
  } finally {
    try {
      await db?.$disconnect();
    } catch {
      console.error('Could not close the budget database connection');
      process.exitCode = 1;
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  await main();
