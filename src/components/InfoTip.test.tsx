import test from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { InfoTip } from './InfoTip.tsx';

test('InfoTip starts hidden with accessible aria wiring and no nested interactive children', () => {
  const html = renderToStaticMarkup(
    <InfoTip label="Skor">Penjelasan skor terukur.</InfoTip>,
  );
  assert.match(html, /class="info-btn"/);
  assert.match(html, /aria-expanded="false"/);
  assert.match(html, /aria-describedby="[^"]+"/);
  assert.match(html, /role="tooltip"[^>]*hidden=""/);
  assert.match(html, /Penjelasan skor terukur\./);
  assert.equal((html.match(/<button/g) ?? []).length, 1);
});
