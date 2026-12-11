import assert from 'node:assert/strict';
import test from 'node:test';
import {
  calculateDealPrice,
  groszToDecimal,
  parsePlnToGrosz,
} from './pricing.ts';

test('parses PLN values without losing grosz precision', () => {
  assert.equal(parsePlnToGrosz('125.07'), 12507);
  assert.equal(parsePlnToGrosz('0.01'), 1);
  assert.equal(parsePlnToGrosz('1.234'), null);
  assert.equal(parsePlnToGrosz('-1'), null);
  assert.equal(parsePlnToGrosz('1e3'), null);
});

test('calculates the 10% commission and total in integer grosz', () => {
  assert.deepEqual(calculateDealPrice(10001), {
    currency: 'PLN',
    offerAmountGrosz: 10001,
    commissionAmountGrosz: 1000,
    totalAmountGrosz: 11001,
  });
  assert.equal(groszToDecimal(11001), '110.01');
});

test('rejects invalid monetary calculations', () => {
  assert.throws(() => calculateDealPrice(0));
  assert.throws(() => groszToDecimal(-1));
});
