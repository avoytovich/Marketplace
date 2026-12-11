import assert from 'node:assert/strict';
import test from 'node:test';
import { needSchema } from './need-schema.ts';
import { sampleNeeds } from './sample-needs.ts';

test('sample data contains at least five distinct valid needs', () => {
  assert.ok(sampleNeeds.length >= 5);
  assert.equal(new Set(sampleNeeds.map((need) => need.title)).size, sampleNeeds.length);

  for (const need of sampleNeeds) {
    assert.equal(needSchema.safeParse(need).success, true, need.title);
  }
});
