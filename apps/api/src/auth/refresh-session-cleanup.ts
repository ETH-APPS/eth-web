import { Injectable, Logger } from '@nestjs/common';
import type { OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { Prisma } from '../generated/prisma/client.js';
import { lockRefreshFamily } from './refresh-session-lock.js';

const intervalMs = 60 * 60 * 1000;
const retentionMs = 30 * 24 * intervalMs;
export const refreshCleanupPageSize = 100;

type Cursor = { id: string; expiresAt: string };
type Candidate = Cursor & {
  familyId: string;
  version: string;
  members: bigint;
  revoked: bigint;
  eligible: boolean;
};

function familyMembers(familyId: Prisma.Sql) {
  return Prisma.sql`(s."familyId" = ${familyId} OR (s."familyId" IS NULL AND s.id = ${familyId}))`;
}

@Injectable()
export class RefreshSessionCleanup implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RefreshSessionCleanup.name);
  private timer?: NodeJS.Timeout;
  private running?: ReturnType<RefreshSessionCleanup['run']>;
  private stopped = false;
  private cursor?: Cursor;

  constructor(private readonly db: PrismaService) {}

  onModuleInit() {
    if (process.env.AUTH_REFRESH_CLEANUP_ENABLED === 'false') return;
    this.timer = setInterval(() => {
      const started = performance.now();
      void this.tick().catch(() =>
        this.logger.error({
          event: 'auth.refresh_cleanup_failed',
          durationMs: Math.round(performance.now() - started),
        }),
      );
    }, intervalMs);
    this.timer.unref();
  }

  async onModuleDestroy() {
    clearInterval(this.timer);
    this.stopped = true;
    try {
      await this.running;
    } catch {
      // The timer reports scheduled failures; direct callers receive the rejection.
    }
  }

  async tick(now = new Date()) {
    if (this.stopped || this.running) return;
    this.running = this.run(new Date(now.getTime() - retentionMs));
    try {
      return await this.running;
    } finally {
      this.running = undefined;
    }
  }

  private async run(cutoff: Date) {
    const started = performance.now();
    const after = this.cursor
      ? Prisma.sql`AND ("expiresAt", id) > (${this.cursor.expiresAt}::timestamptz, ${this.cursor.id}::uuid)`
      : Prisma.empty;
    const page = await this.db.$queryRaw<Candidate[]>`
      WITH page AS MATERIALIZED (
      SELECT id, "expiresAt", COALESCE("familyId", id) AS "familyId",
             xmin::text AS version
      FROM "RefreshSession"
      WHERE "expiresAt" <= ${cutoff} ${after}
      ORDER BY "RefreshSession"."expiresAt", id
      LIMIT ${refreshCleanupPageSize}
      ), families AS (
        SELECT DISTINCT ON ("familyId") * FROM page ORDER BY "familyId", "expiresAt", id
      ), states AS MATERIALIZED (
        SELECT f."familyId", state.* FROM families f CROSS JOIN LATERAL (
          SELECT count(*) AS members, count("revokedAt") AS revoked,
                 max(s."expiresAt") <= ${cutoff} AS eligible
          FROM "RefreshSession" s WHERE ${familyMembers(Prisma.sql`f."familyId"`)}
        ) state
      )
      SELECT p.id, p."expiresAt"::text AS "expiresAt", p."familyId", p.version,
             s.members, s.revoked, s.eligible
      FROM page p JOIN states s USING ("familyId") ORDER BY p."expiresAt", p.id`;

    let families = 0;
    let rows = 0;
    const checked = new Set<string>();
    for (const candidate of page) {
      if (this.stopped) break;
      if (!candidate.eligible || checked.has(candidate.familyId)) continue;
      checked.add(candidate.familyId);
      const deleted = await this.db.$transaction(
        async (tx) => {
          await lockRefreshFamily(tx, candidate.familyId);
          // A new statement under READ COMMITTED sees commits from the lock's prior holder.
          // Use UUID indexes for both branches, including a legacy root adopted by descendants.
          const membership = familyMembers(
            Prisma.sql`${candidate.familyId}::uuid`,
          );
          const [state] = await tx.$queryRaw<{ eligible: boolean }[]>`
          SELECT COALESCE(bool_and("expiresAt" <= ${cutoff}), false)
                 AND COALESCE(bool_or(id = ${candidate.id}::uuid AND xmin::text = ${candidate.version}), false)
                 AND count(*) = ${candidate.members} AND count("revokedAt") = ${candidate.revoked} AS eligible
          FROM "RefreshSession" s WHERE ${membership}`;
          if (!state?.eligible) return 0;
          return tx.$executeRaw`DELETE FROM "RefreshSession" s WHERE ${membership}`;
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
      );
      if (deleted) {
        families++;
        rows += deleted;
      }
    }
    // Keep the keyset even if its row was deleted. Wrap next run after a short page.
    // This advances past retained ancestors, instead of starving later families.
    const last = page.at(-1);
    this.cursor =
      page.length === refreshCleanupPageSize && last
        ? { id: last.id, expiresAt: last.expiresAt }
        : undefined;
    if (families)
      this.logger.log({
        event: 'auth.refresh_cleanup_completed',
        families,
        rows,
        durationMs: Math.round(performance.now() - started),
      });
    return { families, rows };
  }
}
