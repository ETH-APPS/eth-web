import assert from 'node:assert/strict'
import test from 'node:test'
import { calculateRmbTransferTotal, formatRmbRate, formatRmbTotal } from '../app/utils/rmbTransfer.ts'

test('uses the effective API rate as supplied and applies admin before multiplying', () => {
  assert.equal(calculateRmbTransferTotal('1000.00', '2931.15', '50.00'), '3077708')
  assert.equal(calculateRmbTransferTotal('1000.00', '2941.15', '50.00'), '3088208')
  assert.equal(calculateRmbTransferTotal('1000.00', '2841.15', '50.00'), '2983208')
})

test('rounds half-up once and accepts fractional nominal', () => {
  assert.equal(calculateRmbTransferTotal('0.25', '2.00', '0.00'), '1')
  assert.equal(calculateRmbTransferTotal('0.24', '2.00', '0.00'), '0')
  assert.equal(calculateRmbTransferTotal('0.50', '2931.15', '50.00'), '148023')
})

test('rejects invalid or oversized decimals without coercion', () => {
  for (const amount of ['', '0', '-1', '1e3', '1.001', 'NaN', 'Infinity', '9'.repeat(25)])
    assert.throws(() => calculateRmbTransferTotal(amount, '2931.15', '50.00'), RangeError)
  assert.throws(() => calculateRmbTransferTotal('1000', '0.00', '50.00'), RangeError)
  assert.throws(() => calculateRmbTransferTotal('1000', '2931.15', '-1.00'), RangeError)
})

test('formats decimals and large integer totals without Number precision loss', () => {
  assert.equal(formatRmbRate('2931.15'), 'Rp 2.931,15')
  assert.equal(formatRmbRate('2701.00'), 'Rp 2.701,00')
  assert.equal(calculateRmbTransferTotal('9007199254740993', '1.00', '50.00'), '9007199254741043')
  assert.equal(formatRmbTotal('9007199254741043'), 'Rp 9.007.199.254.741.043')
})
