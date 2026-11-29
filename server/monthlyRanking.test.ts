import test from 'node:test';
import assert from 'node:assert/strict';
import { createMonthlyRankingStore } from './monthlyRanking.ts';
import type { AuditCategory, AuditReport, Scorecard } from '../src/types/audit.ts';

function makeReport(overrides: {
  domain?: string;
  siteName?: string;
  category?: AuditCategory;
  auditedAt?: string;
  totalScore?: number | null;
  rankingEligible?: boolean;
  methodology?: string;
  complete?: boolean;
} = {}): AuditReport {
  const domain = overrides.domain ?? 'example.com';
  const category = overrides.category ?? 'umum';
  const totalScore = overrides.totalScore === undefined ? 85 : overrides.totalScore;
  const complete = overrides.complete ?? totalScore !== null;
  const scorecard: Scorecard = {
    version: 'juru-score-v2',
    category,
    total: totalScore,
    grade: totalScore === null ? null : totalScore >= 90 ? 'A' : totalScore >= 80 ? 'B' : 'C',
    coverage: complete ? 100 : 70,
    complete,
    pillars: [
      { id: 'performance', weight: 0.3, score: totalScore, checks: [] },
      { id: 'accessibility', weight: 0.2, score: totalScore, checks: [] },
      { id: 'bestPractices', weight: 0.15, score: totalScore, checks: [] },
      { id: 'seo', weight: 0.15, score: totalScore, checks: [] },
      { id: 'security', weight: 0.2, score: totalScore, checks: [] },
    ],
  };

  return {
    id: '00000000-0000-4000-8000-000000000001',
    url: `https://${domain}/`,
    domain,
    siteName: overrides.siteName ?? domain,
    category,
    strategy: 'MOBILE',
    auditedAt: overrides.auditedAt ?? '2026-11-15T10:00:00.000Z',
    totalScore,
    methodology: overrides.methodology ?? 'juru-score-v2',
    rankingEligible: overrides.rankingEligible ?? true,
    grade: 'B (Baik)',
    pillarScores: [],
    scorecard,
    pageSpeed: {
      performanceScore: totalScore,
      accessibilityScore: totalScore,
      bestPracticesScore: totalScore,
      seoScore: totalScore,
      lcp: '1.5 s',
      fcp: '0.9 s',
      cls: '0.02',
      tbt: '50 ms',
      speedIndex: '1.6 s',
      lcpMs: 1500,
      fcpMs: 900,
      clsNum: 0.02,
      tbtMs: 50,
      source: 'pagespeed',
    },
    technicalSignals: {
      httpsValid: true,
      statusCode: 200,
      title: overrides.siteName ?? domain,
      hasViewportMeta: true,
      securityHeaders: { hsts: true, xFrameOptions: true, xContentTypeOptions: true, csp: true },
      responseTimeMs: 90,
    },
    findings: [],
    executiveSummary: 'Summary',
    groundingSources: [],
    cloudSynced: false,
  };
}

test('same-day upsert keeps only the latest audited_at per domain, category, and day', () => {
  const store = createMonthlyRankingStore(':memory:', { now: () => new Date('2026-11-28T00:00:00Z') });
  try {
    assert.deepEqual(store.record(makeReport({ totalScore: 70, auditedAt: '2026-11-10T08:00:00.000Z', siteName: 'Older' })), { ranked: true });
    assert.deepEqual(store.record(makeReport({ totalScore: 90, auditedAt: '2026-11-10T12:00:00.000Z', siteName: 'Newer' })), { ranked: true });
    // Older timestamp arriving late must not overwrite newer entry on the same UTC day
    assert.deepEqual(store.record(makeReport({ totalScore: 50, auditedAt: '2026-11-10T09:00:00.000Z', siteName: 'LateOld' })), { ranked: true });

    const res = store.monthly('umum', '2026-11');
    assert.equal(res.entries.length, 1);
    assert.equal(res.entries[0].score, 90);
    assert.equal(res.entries[0].siteName, 'Newer');
    assert.equal(res.entries[0].days, 1);
  } finally {
    store.close();
  }
});

test('monthly average spans multiple UTC days and computes delta against previous month', () => {
  const store = createMonthlyRankingStore(':memory:', { now: () => new Date('2026-11-28T00:00:00Z') });
  try {
    store.record(makeReport({ domain: 'alpha.id', totalScore: 80, auditedAt: '2026-10-05T10:00:00.000Z' }));
    store.record(makeReport({ domain: 'alpha.id', totalScore: 84, auditedAt: '2026-11-01T10:00:00.000Z' }));
    store.record(makeReport({ domain: 'alpha.id', totalScore: 90, auditedAt: '2026-11-02T10:00:00.000Z' }));
    store.record(makeReport({ domain: 'beta.id', totalScore: 92, auditedAt: '2026-11-02T10:00:00.000Z' }));

    const res = store.monthly('umum', '2026-11');
    assert.equal(res.total, 2);
    assert.equal(res.entries[0].domain, 'beta.id');
    assert.equal(res.entries[0].rank, 1);
    assert.equal(res.entries[0].delta, null);
    assert.equal(res.entries[0].grade, 'A');

    assert.equal(res.entries[1].domain, 'alpha.id');
    assert.equal(res.entries[1].rank, 2);
    assert.equal(res.entries[1].score, 87);
    assert.equal(res.entries[1].days, 2);
    assert.equal(res.entries[1].delta, 7);
    assert.equal(res.entries[1].grade, 'B');
    assert.deepEqual(res.months, ['2026-11', '2026-10']);
  } finally {
    store.close();
  }
});

test('ineligible or incomplete reports are ignored without altering rankings', () => {
  const store = createMonthlyRankingStore(':memory:', { now: () => new Date('2026-11-28T00:00:00Z') });
  try {
    assert.deepEqual(store.record(makeReport({ rankingEligible: false })), { ranked: false });
    assert.deepEqual(store.record(makeReport({ methodology: 'juru-score-v2-local' })), { ranked: false });
    assert.deepEqual(store.record(makeReport({ totalScore: null, complete: false })), { ranked: false });
    assert.deepEqual(store.record(makeReport({ domain: 'localhost' })), { ranked: false });

    const res = store.monthly('umum', '2026-11');
    assert.equal(res.entries.length, 0);
    assert.equal(res.months[0], '2026-11');
    assert.equal(store.getDomainSummary('alpha.id', 'umum', '2026-11'), null);
  } finally {
    store.close();
  }
});

test('unified monthly("all") combines all categories and deduplicates same-day domain entries', () => {
  const store = createMonthlyRankingStore(':memory:', { now: () => new Date('2026-11-29T00:00:00Z') });
  try {
    store.record(makeReport({ domain: 'pa-semarang.go.id', category: 'umum', totalScore: 75, auditedAt: '2026-11-29T04:00:00.000Z' }));
    store.record(makeReport({ domain: 'pa-semarang.go.id', category: 'peradilan_agama', totalScore: 82, auditedAt: '2026-11-29T04:10:00.000Z' }));
    store.record(makeReport({ domain: 'cloudflare.com', category: 'umum', totalScore: 95, auditedAt: '2026-11-29T03:00:00.000Z' }));

    const unified = store.monthly('all', '2026-11');
    assert.equal(unified.category, 'all');
    assert.equal(unified.total, 2);
    assert.equal(unified.entries[0].domain, 'cloudflare.com');
    assert.equal(unified.entries[0].rank, 1);
    assert.equal(unified.entries[1].domain, 'pa-semarang.go.id');
    assert.equal(unified.entries[1].rank, 2);
    assert.equal(unified.entries[1].score, 82);
    assert.equal(unified.entries[1].days, 1);
    assert.equal(store.getDomainSummary('pa-semarang.go.id', 'all', '2026-11')?.score, 82);
    assert.deepEqual(store.getDomainRank('pa-semarang.go.id', '2026-11'), {
      rank: 2,
      total: 2,
      month: '2026-11',
    });
    assert.equal(store.getDomainRank('unknown-site.example', '2026-11'), null);
  } finally {
    store.close();
  }
});
