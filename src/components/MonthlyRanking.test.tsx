import test from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { MonthlyRanking } from './MonthlyRanking.tsx';

test('MonthlyRanking renders clean empty state without fabricated rows', () => {
  const html = renderToStaticMarkup(
    <MonthlyRanking
      initialData={{
        enabled: true,
        month: '2026-11',
        category: 'umum',
        months: ['2026-11'],
        entries: [],
        total: 0,
      }}
    />,
  );
  assert.match(html, /Peringkat Bulanan/);
  assert.match(html, /Belum ada website dinilai bulan ini/);
  assert.doesNotMatch(html, /#1/);
  assert.doesNotMatch(html, />Web Modern</);
  assert.doesNotMatch(html, />Website Umum</);
  assert.doesNotMatch(html, />Peradilan Agama</);
  assert.doesNotMatch(html, />Peradilan Umum</);
});

test('MonthlyRanking excludes non-finite scores and formats ranked rows cleanly', () => {
  const html = renderToStaticMarkup(
    <MonthlyRanking
      initialData={{
        enabled: true,
        month: '2026-11',
        category: 'umum',
        months: ['2026-11'],
        entries: [
          {
            rank: 1,
            domain: 'example.com',
            siteName: 'Example &amp; Co',
            score: 91.5,
            grade: 'A',
            days: 3,
            delta: 2.1,
            lastAuditedAt: '2026-11-28T00:00:00.000Z',
            pillars: {},
          },
          {
            rank: 2,
            domain: 'invalid.example',
            siteName: 'Should Exclude',
            score: Number.NaN,
            grade: 'E',
            days: 1,
            delta: null,
            lastAuditedAt: '2026-11-28T00:00:00.000Z',
            pillars: {},
          },
        ],
        total: 1,
      }}
    />,
  );
  assert.match(html, /#1/);
  assert.match(html, /Example &amp; Co/);
  assert.match(html, /3 hari/);
  assert.doesNotMatch(html, /Should Exclude/);
});
