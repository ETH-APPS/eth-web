import { ServiceUnavailableException } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import { fieldValidationException } from '../http/validation-exception.js';

// Covers the full 18-digit CNY × 12-digit rate, and the IDR division guard digits.
const Decimal = Prisma.Decimal.clone({ precision: 50 });

export function calculateRemittanceEstimate(
  currency: 'IDR' | 'CNY',
  amount: string,
  quote: { estimatedRate: string; adminFeeRmb: string },
) {
  if (currency === 'IDR' && amount.includes('.'))
    throw fieldValidationException({ inputAmount: ['INVALID_PRECISION'] });

  const input = new Decimal(amount);
  if (!input.gt(0))
    throw fieldValidationException({ inputAmount: ['MIN_VALUE'] });
  if (input.gte(currency === 'IDR' ? '1e24' : '1e18'))
    throw fieldValidationException({ inputAmount: ['MAX_VALUE'] });

  const rate = new Decimal(quote.estimatedRate);
  if (!rate.isFinite() || !rate.gt(0) || rate.gte('1e12'))
    throw new ServiceUnavailableException({ code: 'RMB_RATE_UNAVAILABLE' });

  const fee = new Decimal(quote.adminFeeRmb);
  const receive =
    currency === 'IDR'
      ? input.div(rate).toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
      : input;
  if (receive.isZero())
    throw fieldValidationException({ inputAmount: ['BELOW_MINIMUM_RECEIVE'] });

  const total = receive
    .plus(fee)
    .mul(rate)
    .toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
  if (!total.gt(0))
    throw fieldValidationException({ inputAmount: ['BELOW_MINIMUM_TOTAL'] });
  if (receive.gte('1e18') || total.gte('1e24'))
    throw fieldValidationException({ inputAmount: ['AMOUNT_OVERFLOW'] });

  return {
    receiveAmountCny: receive.toFixed(2),
    estimatedRate: rate.toFixed(2),
    adminFeeCny: fee.toFixed(2),
    estimatedTotalPayableIdr: total.toFixed(0),
  };
}
