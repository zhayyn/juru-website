import test from 'node:test';
import assert from 'node:assert/strict';
import { computeNextResetIso, createDailyQuotaStore, formatDayKey } from './dailyQuotaStore.ts';
import type { AuditReport } from '../src/types/audit.ts';

function makeReport(overrides: Partial<AuditReport> = {}): AuditReport {
  return {
    id: '00000000-0000-4000-8000-000000000001',
    url: 'https://pa-demo.go.id/',
    domain: 'pa-demo.go.id',
    siteName: 'PA Demo',
    category: 'peradilan_agama',
    strategy: 'MOBILE',
    auditedAt: '2026-11-28T16:00:00.000Z',
    totalScore: 88.5,
    grade: 'B',
    methodology: 'juru-score-v2',
    rankingEligible: true,
    pillarScores: [],
    pageSpeed: {
      performanceScore: 85,
      accessibilityScore: 90,
      bestPracticesScore: 95,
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
      source: 'pagespeed',
    },
    technicalSignals: {
      httpsValid: true,
      statusCode: 200,
      title: 'PA Demo',
      hasViewportMeta: true,
      securityHeaders: { hsts: true, xFrameOptions: true, xContentTypeOptions: true, csp: true },
      responseTimeMs: 100,
    },
    findings: [],
    executiveSummary: 'Ringkasan uji.',
    groundingSources: [],
    cloudSynced: false,
    ...overrides,
  };
}

test('formatDayKey and computeNextResetIso compute exact midnight boundary in Asia/Jakarta (UTC+7)', () => {
  // 2026-11-28T16:30:00Z == 2026-11-28 23:30:00 WIB -> midnight WIB is 2026-11-28T17:00:00.000Z
  const now = new Date('2026-11-28T16:30:00.000Z');
  assert.equal(formatDayKey(now, 'Asia/Jakarta'), '2026-11-28');
  assert.equal(computeNextResetIso(now, 'Asia/Jakarta'), '2026-11-28T17:00:00.000Z');

  const afterMidnightWib = new Date('2026-11-28T17:00:01.000Z');
  assert.equal(formatDayKey(afterMidnightWib, 'Asia/Jakarta'), '2026-11-29');
});

test('dailyQuotaStore counts 3 real runs, returns limitReached + lastReport, ignores server_probe fallbacks, and resets after midnight WIB', () => {
  let clock = Date.parse('2026-11-28T16:00:00.000Z'); // 23:00 WIB on 2026-11-28
  const store = createDailyQuotaStore(':memory:', {
    limit: 3,
    timeZone: 'Asia/Jakarta',
    now: () => clock,
  });

  try {
    const initial = store.getStatus('pa-demo.go.id', 'peradilan_agama', 'MOBILE');
    assert.equal(initial.status.used, 0);
    assert.equal(initial.status.remaining, 3);
    assert.equal(initial.status.limitReached, false);

    // Fallback probe does NOT consume quota
    const fallbackStatus = store.recordAudit(makeReport({ totalScore: null }), false);
    assert.equal(fallbackStatus.used, 0);
    assert.equal(fallbackStatus.remaining, 3);

    // Runs 1..3 consume quota
    const s1 = store.recordAudit(makeReport({ totalScore: 81.0 }), true);
    assert.equal(s1.used, 1);
    assert.equal(s1.remaining, 2);

    const s2 = store.recordAudit(makeReport({ totalScore: 84.0 }), true);
    assert.equal(s2.used, 2);

    const s3 = store.recordAudit(makeReport({ totalScore: 89.5 }), true);
    assert.equal(s3.used, 3);
    assert.equal(s3.remaining, 0);
    assert.equal(s3.limitReached, true);

    const lookup = store.getStatus('pa-demo.go.id', 'peradilan_agama', 'MOBILE');
    assert.equal(lookup.status.limitReached, true);
    assert.equal(lookup.lastReport?.totalScore, 89.5);

    // Cross midnight WIB (17:05Z = 00:05 WIB next day)
    clock = Date.parse('2026-11-28T17:05:00.000Z');
    const resetLookup = store.getStatus('pa-demo.go.id', 'peradilan_agama', 'MOBILE');
    assert.equal(resetLookup.status.used, 0);
    assert.equal(resetLookup.status.remaining, 3);
    assert.equal(resetLookup.status.limitReached, false);
    assert.equal(resetLookup.lastReport, null);
  } finally {
    store.close();
  }
});
