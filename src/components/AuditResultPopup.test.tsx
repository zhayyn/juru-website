import test from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { AuditResultPopup } from './AuditResultPopup.tsx';
import type { AuditReport } from '../types/audit.ts';

const baseReport: AuditReport = {
  id: '00000000-0000-4000-8000-000000000909',
  url: 'https://pa-semarang.go.id/',
  domain: 'pa-semarang.go.id',
  siteName: 'PA Semarang',
  category: 'peradilan_agama',
  strategy: 'COMBINED',
  auditedAt: '2026-11-29T05:00:00.000Z',
  totalScore: 88.9,
  grade: 'B',
  pillarScores: [],
  findings: [],
  executiveSummary: 'Test fixture.',
  groundingSources: [],
  cloudSynced: false,
  technicalSignals: {
    httpsValid: true,
    statusCode: 200,
    title: 'PA Semarang',
    hasViewportMeta: true,
    securityHeaders: { hsts: true, xFrameOptions: true, xContentTypeOptions: true, csp: true },
    responseTimeMs: 120,
  },
  pageSpeed: {
    performanceScore: 87,
    accessibilityScore: 93,
    bestPracticesScore: 96,
    seoScore: 95,
    lcp: '1.9 s',
    fcp: '0.9 s',
    cls: '0.01',
    tbt: '76 ms',
    speedIndex: '1.8 s',
    lcpMs: 1850,
    fcpMs: 908,
    clsNum: 0.01,
    tbtMs: 76,
    source: 'pagespeed',
  },
};

test('AuditResultPopup renders score, rank, total sites, and click-anywhere dismiss hint', () => {
  const html = renderToStaticMarkup(
    <AuditResultPopup
      open
      report={baseReport}
      rankingPosition={{ rank: 2, total: 8, month: '2026-11' }}
      onClose={() => {}}
    />,
  );
  assert.match(html, /id="audit-result-popup"/);
  assert.match(html, /pa-semarang\.go\.id/);
  assert.match(html, /88,9/);
  assert.match(html, /Peringkat #2/);
  assert.match(html, /dari 8 situs/);
  assert.match(html, /Klik di mana saja untuk menutup/);
});

test('AuditResultPopup renders unranked notice cleanly when rankingPosition is null', () => {
  const html = renderToStaticMarkup(
    <AuditResultPopup open report={baseReport} rankingPosition={null} onClose={() => {}} />,
  );
  assert.match(html, /Belum masuk peringkat bulan ini/);
  assert.match(html, /Klik di mana saja untuk menutup/);
});

test('AuditResultPopup renders nothing when closed', () => {
  const html = renderToStaticMarkup(
    <AuditResultPopup
      open={false}
      report={baseReport}
      rankingPosition={{ rank: 1, total: 1, month: '2026-11' }}
      onClose={() => {}}
    />,
  );
  assert.equal(html, '');
});
