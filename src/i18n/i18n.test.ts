import test from 'node:test';
import assert from 'node:assert/strict';
import { id } from './id.ts';
import { en } from './en.ts';
import { createTranslator, formatMonthLocale } from './index.tsx';

test('Indonesian and English dictionaries share exact keys and have no empty strings', () => {
  const idKeys = Object.keys(id).sort();
  const enKeys = Object.keys(en).sort();
  assert.deepEqual(enKeys, idKeys);
  for (const key of idKeys) {
    assert.ok(id[key as keyof typeof id].trim().length > 0, `Empty ID key: ${key}`);
    assert.ok(en[key as keyof typeof en].trim().length > 0, `Empty EN key: ${key}`);
  }
});

test('translator interpolates parameters and formats UTC months cleanly', () => {
  const tId = createTranslator('id');
  const tEn = createTranslator('en');
  assert.equal(tId('ranking.daysCount', { days: 5 }), '5 hari');
  assert.equal(tEn('ranking.daysCount', { days: 5 }), '5d');
  assert.match(formatMonthLocale('2026-11', 'en'), /November 2026/);
  assert.match(formatMonthLocale('2026-11', 'id'), /November 2026/);
});
