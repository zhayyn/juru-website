import test from 'node:test';
import assert from 'node:assert/strict';
import * as reports from './report.ts';
import type { PageSpeedMetrics, TechnicalSignals } from '../src/types/audit.ts';

export const metrics: PageSpeedMetrics = { performanceScore: 40, accessibilityScore: 80, bestPracticesScore: 90, seoScore: 70,
  lcp: '4 s', fcp: '2 s', cls: '0.1', tbt: '300 ms', speedIndex: '5 s', lcpMs: 4000, fcpMs: 2000, clsNum: 0.1, tbtMs: 300, source: 'pagespeed',
  requestedUrl: 'https://example.com/', finalUrl: 'https://example.com/' };
export const signals: TechnicalSignals = { statusCode: 200, title: 'Situs Pengujian Sintetis', httpsValid: true, hasViewportMeta: true,
  securityHeaders: { hsts: true, csp: false, xFrameOptions: false, xContentTypeOptions: true }, responseTimeMs: 100 };

test('metrik kosong tidak menjadi nilai 0/50/100 dan tidak masuk ranking', () => {
  const report = reports.buildMeasuredReport({ url: 'https://example.com/', category: 'umum', strategy: 'MOBILE', pageSpeed: { ...metrics, performanceScore: null }, technicalSignals: signals });
  assert.equal(report.totalScore, null);
  assert.equal(report.rankingEligible, false);
  assert.equal(report.measurementCoverage, 70);
});

test('ranking hanya homepage mobile dan respons sukses; halaman lain tetap mendapat laporan', () => {
  for (const change of [{ url: 'https://example.com/profil' }, { strategy: 'DESKTOP' as const }, { technicalSignals: { ...signals, statusCode: 404 } }, { pageSpeed: { ...metrics, source: 'server_probe' as const } }]) {
    const report = reports.buildMeasuredReport({ url: 'https://example.com/', category: 'umum', strategy: 'MOBILE', pageSpeed: metrics, technicalSignals: signals, ...change });
    assert.equal(report.rankingEligible, false);
    assert.ok(report.rankingReason!.length > 15);
  }
});

test('laporan menolak ranking dan skor total bila identitas PageSpeed hilang atau berbeda', () => {
  for (const change of [
    { requestedUrl: undefined }, { finalUrl: undefined },
    { requestedUrl: 'https://other.example/' }, { finalUrl: 'https://example.com/profil' },
  ]) {
    const report = reports.buildMeasuredReport({ url: 'https://example.com/', category: 'umum', strategy: 'MOBILE', pageSpeed: { ...metrics, ...change }, technicalSignals: signals });
    assert.equal(report.rankingEligible, false);
    assert.equal(report.totalScore, null);
    assert.equal(report.pageSpeed.performanceScore, null);
    assert.equal(report.measurementCoverage, 20);
  }
});

test('juru-score-v2 hanya menilai pengukuran, bukan skor AI atau dugaan kelengkapan konten', () => {
  const html = '<body>' + Array.from({ length: 10 }, (_, idx) => `<a href="/p-${idx}">Menu ${idx}</a>`).join('') + '</body>';
  const umum = reports.buildMeasuredReport({ url: 'https://example.com/', category: 'umum', strategy: 'MOBILE', pageSpeed: metrics, technicalSignals: signals });
  assert.equal(umum.methodology, 'juru-score-v2');
  assert.equal(umum.totalScore, 64);
  assert.equal(umum.rankingEligible, true);
  assert.equal(umum.scorecard?.version, 'juru-score-v2');

  const unverifiedPa = reports.buildMeasuredReport({ url: 'https://example.com/', category: 'peradilan_agama', strategy: 'MOBILE', pageSpeed: metrics, technicalSignals: signals });
  assert.equal(unverifiedPa.totalScore, null);
  assert.equal(unverifiedPa.rankingEligible, false);

  const report = reports.buildMeasuredReport({ url: 'https://example.com/', category: 'peradilan_agama', strategy: 'MOBILE', html, pageSpeed: metrics, technicalSignals: signals });
  assert.equal(report.methodology, 'juru-score-v2');
  assert.equal(report.rankingEligible, true);
  const content = report.pillarScores.find((p) => p.id === 'pilar_1_konten')!;
  assert.equal(content.score, null);
  assert.ok(content.indicators.every((i) => i.status === 'Belum Diverifikasi' && i.score === null));
  assert.match(report.executiveSummary, /bukan.*kepatuhan/i);
});

test('siteName memakai domain saat judul halaman berupa tantangan WAF/error dan COMBINED desktop_only tidak masuk ranking', () => {
  const challengeTitleReport = reports.buildMeasuredReport({
    url: 'https://pa-talu.go.id/',
    category: 'umum',
    strategy: 'MOBILE',
    pageSpeed: {
      ...metrics,
      requestedUrl: 'https://pa-talu.go.id/',
      finalUrl: 'https://pa-talu.go.id/',
    },
    technicalSignals: {
      ...signals,
      title: 'Just a moment...',
    },
  });
  assert.equal(challengeTitleReport.siteName, 'pa-talu.go.id');

  const blockedProbeReport = reports.buildMeasuredReport({
    url: 'https://gov.sg/',
    category: 'umum',
    strategy: 'MOBILE',
    pageSpeed: {
      ...metrics,
      requestedUrl: 'https://gov.sg/',
      finalUrl: 'https://gov.sg/',
    },
    technicalSignals: {
      ...signals,
      statusCode: 403,
      title: 'ERROR: The request could not be satisfied',
      wafProtection: {
        detected: true,
        provider: 'AWS WAF / CloudFront',
        blockedProbe: true,
        bonusPoints: 20,
        reason: 'Blocked',
      },
    },
  });
  assert.equal(blockedProbeReport.siteName, 'gov.sg');

  const baseSnap = {
    performance: 80,
    accessibility: 90,
    bestPractices: 90,
    seo: 90,
    overall: 87.5,
    renderTimeMs: 1200,
    lcpMs: 1200,
    fcpMs: 800,
    clsNum: 0.01,
    tbtMs: 50,
    speedIndex: '1.5 s',
    source: 'pagespeed' as const,
  };

  const desktopOnly = reports.buildMeasuredReport({
    url: 'https://example.com/',
    category: 'umum',
    strategy: 'COMBINED',
    pageSpeed: metrics,
    technicalSignals: signals,
    deviceScores: {
      mobile: { ...baseSnap, performance: null, accessibility: null, bestPractices: null, seo: null, overall: null, source: 'server_probe' },
      desktop: baseSnap,
      combinedMethod: 'desktop_only',
    },
  });
  assert.equal(desktopOnly.rankingEligible, false);
  assert.match(desktopOnly.rankingReason ?? '', /Ponsel tidak tersedia/i);

  const mobileOnly = reports.buildMeasuredReport({
    url: 'https://example.com/',
    category: 'umum',
    strategy: 'COMBINED',
    pageSpeed: metrics,
    technicalSignals: signals,
    deviceScores: {
      mobile: baseSnap,
      desktop: { ...baseSnap, performance: null, accessibility: null, bestPractices: null, seo: null, overall: null, source: 'server_probe' },
      combinedMethod: 'mobile_only',
    },
  });
  assert.equal(mobileOnly.rankingEligible, true);
  assert.match(mobileOnly.rankingReason ?? '', /Ponsel/i);
});
