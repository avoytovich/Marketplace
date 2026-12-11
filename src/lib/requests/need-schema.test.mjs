import assert from 'node:assert/strict';
import test from 'node:test';
import { getWarsawDateString, needSchema } from './need-schema.ts';

function shiftDate(date, days) {
  const value = new Date(`${date}T00:00:00.000Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

const baseNeed = {
  title: 'Replace a kitchen tap',
  category: 'Home repairs',
  description: 'Replace the kitchen tap and check the water connection.',
};

test('accepts required fields and normalizes blank optional fields', () => {
  const result = needSchema.safeParse({
    ...baseNeed,
    location: '',
    budget_min: '',
    budget_max: '',
    reference_url: '',
    quantity: '',
    condition: '',
    delivery_method: '',
    needed_by: '',
  });

  assert.equal(result.success, true);
  if (result.success) {
    assert.equal(result.data.location, undefined);
    assert.equal(result.data.budget_min, undefined);
    assert.equal(result.data.needed_by, undefined);
  }
});

test('accepts all supported need details', () => {
  const result = needSchema.safeParse({
    ...baseNeed,
    location: 'Warsaw',
    budget_min: '100',
    budget_max: '500',
    reference_url: 'https://example.com/kitchen-tap.jpg',
    quantity: '2',
    condition: 'new',
    delivery_method: 'shipping',
    needed_by: shiftDate(getWarsawDateString(), 1),
  });

  assert.equal(result.success, true);
  if (result.success) {
    assert.equal(result.data.budget_min, 100);
    assert.equal(result.data.quantity, 2);
    assert.equal(result.data.delivery_method, 'shipping');
  }
});

test('accepts a needed-by date of today and requires the core fields', () => {
  assert.equal(
    needSchema.safeParse({
      ...baseNeed,
      needed_by: getWarsawDateString(),
    }).success,
    true
  );
  assert.equal(
    needSchema.safeParse({ ...baseNeed, title: undefined }).success,
    false
  );
});

test('calculates the calendar day in Europe/Warsaw', () => {
  assert.equal(
    getWarsawDateString(new Date('2026-01-01T23:30:00.000Z')),
    '2026-01-02'
  );
});

test('rejects invalid budgets, quantities, choices, URLs, and past dates', () => {
  const invalidCases = [
    { budget_min: '501', budget_max: '500' },
    { budget_min: '1e2' },
    { quantity: '0' },
    { quantity: true },
    { condition: 'unknown' },
    { delivery_method: 'drone' },
    { reference_url: 'javascript:alert(1)' },
    { reference_url: 'not a URL' },
    { reference_url: 'https://user:password@example.com/image.png' },
    { needed_by: shiftDate(getWarsawDateString(), -1) },
  ];

  for (const fields of invalidCases) {
    assert.equal(needSchema.safeParse({ ...baseNeed, ...fields }).success, false);
  }
});

test('rejects impossible calendar dates', () => {
  const result = needSchema.safeParse({
    ...baseNeed,
    needed_by: '2999-02-30',
  });

  assert.equal(result.success, false);
});
