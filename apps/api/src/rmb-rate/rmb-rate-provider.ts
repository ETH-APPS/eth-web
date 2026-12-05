import { Injectable } from '@nestjs/common';
import { get } from 'node:https';
import { Prisma } from '../generated/prisma/client.js';
import { RmbRateClock, RmbRateConfig } from './rmb-rate-config.js';

export const RMB_RATE_SOURCE = {
  bankCode: 'bca',
  currency: 'CNH',
  rateType: 'tt-counter',
} as const;
export const PROVIDER_TIMEOUT_MS = 10_000;
const BANK_RATES_URL = 'https://use.api.co.id/api/bank-rates?bank_code=bca';

export type ProviderFailure = {
  ok: false;
  code:
    | 'TIMEOUT'
    | 'NETWORK'
    | 'SHUTDOWN'
    | 'HTTP_ERROR'
    | 'INVALID_DATA'
    | 'SOURCE_CONFLICT';
  retryable: boolean;
  httpStatus?: number;
};

export type ProviderResult =
  | ProviderFailure
  | {
      ok: true;
      sellRate: Prisma.Decimal;
      sourceFetchedAt: Date;
      receivedAt: Date;
    };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseRate(payload: unknown, receivedAt: Date): ProviderResult {
  const invalid = {
    ok: false,
    code: 'INVALID_DATA',
    retryable: false,
  } as const;
  if (
    !isRecord(payload) ||
    payload.is_success !== true ||
    !isRecord(payload.data)
  )
    return invalid;
  const data = payload.data;
  if (data.bank_code !== RMB_RATE_SOURCE.bankCode || !isRecord(data.rate))
    return invalid;
  const counter = data.rate[RMB_RATE_SOURCE.rateType];
  if (!isRecord(counter)) return invalid;
  const cnh = Object.entries(counter).filter(
    ([currency]) => currency.toUpperCase() === RMB_RATE_SOURCE.currency,
  );
  const entry = cnh[0]?.[1];
  if (
    cnh.length !== 1 ||
    !isRecord(entry) ||
    typeof entry.sell !== 'number' ||
    !Number.isFinite(entry.sell)
  )
    return invalid;
  const sellRate = new Prisma.Decimal(entry.sell);
  if (
    sellRate.lte(0) ||
    sellRate.gte(1_000_000_000_000) ||
    sellRate.decimalPlaces() > 2
  )
    return invalid;

  const timestamp = data.last_fetched_at;
  if (typeof timestamp !== 'number' || !Number.isSafeInteger(timestamp))
    return invalid;
  const sourceFetchedAt = new Date(timestamp);
  if (
    !Number.isFinite(sourceFetchedAt.getTime()) ||
    sourceFetchedAt > receivedAt
  )
    return invalid;
  return { ok: true, sellRate, sourceFetchedAt, receivedAt };
}

@Injectable()
export class RmbRateProvider {
  constructor(
    private readonly config: RmbRateConfig,
    private readonly clock: RmbRateClock,
  ) {}

  async fetchRate(shutdown: AbortSignal): Promise<ProviderResult> {
    const credentials = this.config.credentials;
    if (!credentials || shutdown.aborted)
      return { ok: false, code: 'SHUTDOWN', retryable: false };
    const timeout = AbortSignal.timeout(PROVIDER_TIMEOUT_MS);
    const signal = AbortSignal.any([shutdown, timeout]);
    try {
      // Native fetch may resend on HTTP 421. A single non-pooled HTTPS request
      // keeps every provider hit tied to exactly one ledger reservation.
      const response = await new Promise<import('node:http').IncomingMessage>(
        (resolve, reject) => {
          get(
            BANK_RATES_URL,
            {
              headers: {
                [credentials.header]: credentials.key,
                accept: 'application/json',
              },
              agent: false,
              signal,
            },
            resolve,
          ).once('error', reject);
        },
      );
      const status = response.statusCode ?? 0;
      if (status < 200 || status >= 300) {
        response.destroy();
        return {
          ok: false,
          code: 'HTTP_ERROR',
          retryable: status === 408 || (status >= 500 && status < 600),
          httpStatus: status,
        };
      }
      const chunks: Buffer[] = [];
      let size = 0;
      for await (const chunk of response as AsyncIterable<Buffer>) {
        size += chunk.length;
        if (size > 256 * 1024)
          return { ok: false, code: 'INVALID_DATA', retryable: false };
        chunks.push(chunk);
      }
      try {
        const body: unknown = JSON.parse(
          Buffer.concat(chunks).toString('utf8'),
        );
        return parseRate(body, this.clock.now());
      } catch {
        return { ok: false, code: 'INVALID_DATA', retryable: false };
      }
    } catch {
      if (shutdown.aborted)
        return { ok: false, code: 'SHUTDOWN', retryable: false };
      return {
        ok: false,
        code: timeout.aborted ? 'TIMEOUT' : 'NETWORK',
        retryable: true,
      };
    }
  }
}
