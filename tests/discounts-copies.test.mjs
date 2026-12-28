import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('las Edge Functions usan exactamente la misma regla de descuentos que la web', () => {
  const copy = read('supabase/functions/_shared/discounts.js').split('\n').slice(2).join('\n');
  assert.equal(copy, read('src/utils/discounts.js'));
});
