import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import App from './App.tsx';

test('homepage renders clean headline, analyze form, default Website Umum radio, quick samples, and rankings section', () => {
  const html = renderToStaticMarkup(<App />);
  assert.match(html, /Nilai kualitas website Anda\./);
  assert.match(html, /id="analyze"/);
  assert.match(html, /id="rankings"/);
  assert.match(html, /role="radio"[^>]*aria-checked="true"[^>]*><span>Website Umum<\/span>/);
  assert.match(html, /role="radio"[^>]*aria-checked="false"[^>]*><span>Peradilan<\/span>/);
  assert.match(html, /wikipedia\.org/);
});

test('initial homepage has no fabricated ranking entries and keeps explanations inside hidden tooltips', () => {
  const html = renderToStaticMarkup(<App />);
  const rankingsSection = html.split('id="rankings"')[1]?.split('</section>')[0] ?? '';
  assert.ok(rankingsSection);
  assert.doesNotMatch(rankingsSection, /#1|pa-semarang\.go\.id/);

  // Disclaimers / methodology notes live inside hidden role="tooltip" popovers or closed <dialog>, never as visible wall-of-text paragraphs
  const visibleHtml = html
    .replace(/<span[^>]*role="tooltip"[^>]*hidden=""[^>]*>[\s\S]*?<\/span>/g, '')
    .replace(/<dialog\b(?![^>]*\bopen\b)[^>]*>[\s\S]*?<\/dialog>/g, '');
  assert.doesNotMatch(visibleHtml, /bukan audit kepatuhan resmi|bukan pengganti SINOVA/i);
  assert.match(html, /role="tooltip"[^>]*hidden=""[^>]*>[^<]*bukan audit kepatuhan resmi/i);
});

test('App does not contact Google PageSpeed or Supabase RPC directly from the browser', () => {
  const source = readFileSync(new URL('./App.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /googleapis\.com|recordWebsiteAudit|\.rpc\(/);
  assert.match(source, /runAuditStream/);
});

test('App renders AdSense-compliant legal navigation links and compare mode toggle', () => {
  const html = renderToStaticMarkup(<App />);
  for (const label of ['Tentang', 'Privasi', 'Ketentuan', 'Kontak', 'Preferensi Cookie', 'Bandingkan 2']) {
    assert.ok(html.includes(label), `Missing footer/control label: ${label}`);
  }
});
