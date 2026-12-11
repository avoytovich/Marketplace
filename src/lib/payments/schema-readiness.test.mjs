import assert from 'node:assert/strict';
import test from 'node:test';
import { isMissingDatabaseSchemaError } from './schema-readiness.ts';

test('identifies PostgreSQL missing-column and missing-table errors', () => {
  assert.equal(isMissingDatabaseSchemaError({ code: '42703' }), true);
  assert.equal(isMissingDatabaseSchemaError({ code: '42P01' }), true);
});

test('does not classify unrelated or malformed errors as missing schema', () => {
  assert.equal(isMissingDatabaseSchemaError({ code: '23505' }), false);
  assert.equal(isMissingDatabaseSchemaError(new Error('database unavailable')), false);
  assert.equal(isMissingDatabaseSchemaError(null), false);
});
