import { Injectable } from '@nestjs/common';
import { createHmac } from 'node:crypto';
import { PrismaService } from '../database/prisma.service.js';

export const AUTH_RATE_LIMITS = {
  register: { ip: 20, windowSeconds: 3600 },
  login: { ip: 60, account: 10, windowSeconds: 900 },
  google: { ip: 30, windowSeconds: 60 },
  linkGoogle: { ip: 10, windowSeconds: 60 },
  refresh: { ip: 120, windowSeconds: 60 },
  logout: { ip: 120, windowSeconds: 60 },
} as const;

export type AuthRateLimitAction = keyof typeof AUTH_RATE_LIMITS;

@Injectable()
export class AuthRateLimitService {
  private readonly secret: string;
  private nextCleanupAt = 0;

  constructor(private readonly prisma: PrismaService) {
    const secret = process.env.JWT_ACCESS_SECRET;
    if (!secret || Buffer.byteLength(secret, 'utf8') < 32) {
      throw new Error('JWT_ACCESS_SECRET must contain at least 32 bytes');
    }
    this.secret = secret;
  }

  async consume(
    scope: string,
    identity: string,
    limit: number,
    windowSeconds: number,
  ): Promise<number | null> {
    if (Date.now() >= this.nextCleanupAt) {
      this.nextCleanupAt = Date.now() + 60_000;
      // Bound each cleanup, including when many expired identities accumulated.
      await this.prisma.$executeRaw`
        DELETE FROM "AuthRateLimit" WHERE "resetAt" <= CURRENT_TIMESTAMP AND "key" IN (
          SELECT "key" FROM "AuthRateLimit" WHERE "resetAt" <= CURRENT_TIMESTAMP
          ORDER BY "resetAt" LIMIT 1000
        )`;
    }
    // Keep email/IP out of persistent keys, including offline dictionary lookups.
    const key = createHmac('sha256', this.secret)
      .update(JSON.stringify(['auth-rate-limit', scope, identity]))
      .digest('hex');
    const [bucket] = await this.prisma.$queryRaw<
      { attempts: number; retryAfterSeconds: number }[]
    >`
      INSERT INTO "AuthRateLimit" ("key", "attempts", "resetAt")
      VALUES (${key}, 1, CURRENT_TIMESTAMP + ${windowSeconds} * INTERVAL '1 second')
      ON CONFLICT ("key") DO UPDATE SET
        "attempts" = CASE WHEN "AuthRateLimit"."resetAt" <= CURRENT_TIMESTAMP
          THEN 1 ELSE LEAST("AuthRateLimit"."attempts" + 1, ${limit + 1}) END,
        "resetAt" = CASE WHEN "AuthRateLimit"."resetAt" <= CURRENT_TIMESTAMP
          THEN EXCLUDED."resetAt" ELSE "AuthRateLimit"."resetAt" END
      RETURNING "attempts",
        GREATEST(1, CEIL(EXTRACT(EPOCH FROM ("resetAt" - CURRENT_TIMESTAMP))))::integer
          AS "retryAfterSeconds"
    `;
    return bucket.attempts > limit ? bucket.retryAfterSeconds : null;
  }
}
