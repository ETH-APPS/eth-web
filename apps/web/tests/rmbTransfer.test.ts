import assert from 'node:assert/strict'
import test from 'node:test'
import { calculateRmbTransferTotal, convertIdrToRmb, convertRmbToIdr, formatGroupedRmbInput, formatRmbRate, formatRmbTotal } from '../app/utils/rmbTransfer.ts'

test('converts both ways without admin and groups editable amounts without losing digits', () => {
  assert.equal(convertRmbToIdr('110', '2931.15'), '322427')
  assert.equal(convertIdrToRmb('1000000', '2931.15'), '341.16')
  assert.equal(convertRmbToIdr('0.25', '2.00'), '1')
  assert.equal(convertIdrToRmb('1', '200.00'), '0.01')
  assert.equal(convertIdrToRmb('1e3', '2931.15'), '')
  assert.equal(convertRmbToIdr('110', ''), '')
  assert.equal(formatGroupedRmbInput('9007199254740993.50'), '9,007,199,254,740,993.50')
  assert.equal(formatGroupedRmbInput('1000.'), '1,000.')
  assert.equal(formatRmbRate('2931.15', true), 'Rp 2,931.15')
  assert.equal(formatRmbTotal('3077708', true), 'Rp 3,077,708')
})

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
