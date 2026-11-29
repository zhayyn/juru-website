import test from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { COURT_DIRECTORY } from '../data/courts.ts';
import { CourtCombobox } from './CourtCombobox.tsx';

test('CourtCombobox renders alphabetical controls, court types, and filtered DNS-verified entries', () => {
  const html = renderToStaticMarkup(
    <CourtCombobox
      courts={COURT_DIRECTORY}
      query="semarang"
      open
      onSelect={() => {}}
      typeFilter="ALL"
      onTypeFilterChange={() => {}}
      letter=""
      onLetterChange={() => {}}
      activeIndex={0}
      onActiveIndexChange={() => {}}
    />,
  );
  assert.match(html, /role="listbox"/);
  assert.match(html, /pa-semarang\.go\.id/);
  assert.match(html, /pn-semarangkota\.go\.id/);
  assert.match(html, /pta-semarang\.go\.id/);
  assert.match(html, /pt-semarang\.go\.id/);
  assert.match(html, /PA \/ MS/);
  assert.match(html, /PTA/);
  assert.match(html, /PN/);
  assert.match(html, /PT/);
});
