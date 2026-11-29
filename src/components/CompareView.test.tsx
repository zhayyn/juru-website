import test from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { computeScorecard } from '../scoring/juruScore.ts';
import type { AuditReport } from '../types/audit.ts';
import { CompareView } from './CompareView.tsx';

function makeSample(domain: string, perf: number): AuditReport {
  const signals = {
    httpsValid: true,
    statusCode: 200,
    title: domain,
    hasViewportMeta: true,
    securityHeaders: { hsts: true, xFrameOptions: true, xContentTypeOptions: true, csp: true },
    responseTimeMs: 120,
  };
  const pageSpeed = {
    performanceScore: perf,
    accessibilityScore: 90,
    bestPracticesScore: 90,
    seoScore: 90,
    lcp: '1.8 s',
    fcp: '0.9 s',
    cls: '0.02',
    tbt: '80 ms',
    speedIndex: '2.0 s',
    lcpMs: 1800,
    fcpMs: 900,
    clsNum: 0.02,
    tbtMs: 80,
    source: 'pagespeed' as const,
  };
  const scorecard = computeScorecard({
    category: 'umum',
    pageSpeed,
    signals,
    pageUrl: `https://${domain}/`,
    links: null,
  });
  return {
    id: `id-${domain}`,
    url: `https://${domain}/`,
    domain,
    siteName: domain,
    category: 'umum',
    strategy: 'MOBILE',
    auditedAt: '2026-11-29T00:00:00.000Z',
    totalScore: scorecard.total,
    grade: 'A',
    pillarScores: [],
    scorecard,
    pageSpeed,
    technicalSignals: signals,
    findings: [],
    executiveSummary: 'Compare fixture',
    groundingSources: [],
    cloudSynced: false,
  };
}

test('CompareView renders both domains, winner delta, radar chart, and comparison matrix', () => {
  const a = makeSample('winner.id', 95);
  const b = makeSample('runnerup.id', 65);
  const html = renderToStaticMarkup(<CompareView reportA={a} reportB={b} onClose={() => {}} />);
  assert.match(html, /winner\.id/);
  assert.match(html, /runnerup\.id/);
  assert.match(html, /Unggul \+9/);
  assert.match(html, /<svg/);
  assert.match(html, /Perbandingan per pilar/);
});
