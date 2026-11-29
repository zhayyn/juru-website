import test from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { COURT_DIRECTORY } from '../data/courts.ts';
import { AuditForm } from './AuditForm.tsx';

test('AuditForm in compare court mode renders Row 2 input, Directory A–Z on both rows, quick samples, and target badge', () => {
  const html = renderToStaticMarkup(
    <AuditForm
      mode="compare"
      onModeChange={() => {}}
      url="https://pa-semarang.go.id"
      onUrlChange={() => {}}
      compareUrl=""
      onCompareUrlChange={() => {}}
      category="peradilan_agama"
      onCategoryChange={() => {}}
      isAuditing={false}
      errorMessage={null}
      onSubmit={() => {}}
      courts={COURT_DIRECTORY}
      topRankedDomain="pa-semarang.go.id"
    />,
  );

  assert.match(html, /id="audit-url-input"/);
  assert.match(html, /id="audit-compare-input"/);
  assert.match(html, /PA Semarang/);
  assert.match(html, /PA Jakarta Selatan/);
  assert.match(html, /data-compare-target="primary"[^>]*>Isi Situs 1</);
  assert.match(html, /placeholder="Ketik pengadilan pembanding, PA, PTA, MS…"/);

  const directoryMatches = html.match(/Direktori A–Z/g) ?? [];
  assert.equal(directoryMatches.length, 2, 'Expected Direktori A–Z button on both primary and compare rows');
});

test('AuditForm in single mode omits Row 2 input and compare target indicator', () => {
  const html = renderToStaticMarkup(
    <AuditForm
      mode="single"
      onModeChange={() => {}}
      url=""
      onUrlChange={() => {}}
      compareUrl=""
      onCompareUrlChange={() => {}}
      category="peradilan_agama"
      onCategoryChange={() => {}}
      isAuditing={false}
      errorMessage={null}
      onSubmit={() => {}}
      courts={COURT_DIRECTORY}
    />,
  );

  assert.match(html, /id="audit-url-input"/);
  assert.doesNotMatch(html, /id="audit-compare-input"/);
  assert.doesNotMatch(html, /data-compare-target/);
});
