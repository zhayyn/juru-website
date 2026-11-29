import test from 'node:test';
import assert from 'node:assert/strict';
import { COURT_DIRECTORY, getAvailableCourtLetters, searchCourts } from './courts.ts';

test('verified court directory loads genuine DNS-verified courts spanning PA, PTA, MS, PN, and PT', () => {
  assert.ok(COURT_DIRECTORY.length >= 200, `Expected >=200 courts, got ${COURT_DIRECTORY.length}`);
  const types = new Set(COURT_DIRECTORY.map((c) => c.type));
  for (const requiredType of ['PA', 'PTA', 'MS', 'PN', 'PT'] as const) {
    assert.ok(types.has(requiredType), `Missing type ${requiredType}`);
  }
  assert.ok(COURT_DIRECTORY.some((c) => c.domain === 'pa-semarang.go.id'));
  assert.ok(COURT_DIRECTORY.some((c) => c.domain === 'pn-jakartaselatan.go.id'));
});

test('searchCourts filters by query, type, and A-Z letter deterministically', () => {
  const pta = searchCourts(COURT_DIRECTORY, { typeFilter: 'PTA', limit: 100 });
  assert.ok(pta.length >= 25 && pta.every((c) => c.type === 'PTA'));

  const byQuery = searchCourts(COURT_DIRECTORY, { query: 'semarang', limit: 20 });
  assert.ok(byQuery.some((c) => c.domain === 'pa-semarang.go.id'));

  const letterJ = searchCourts(COURT_DIRECTORY, { letter: 'J', typeFilter: 'PN', limit: 50 });
  assert.ok(letterJ.length > 0);

  const letters = getAvailableCourtLetters(COURT_DIRECTORY, 'ALL');
  assert.ok(letters.includes('J') && letters.includes('S'));
});
