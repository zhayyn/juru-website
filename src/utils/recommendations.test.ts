import test from 'node:test';
import assert from 'node:assert/strict';
import * as recommendations from './recommendations.ts';
import type { PageSpeedMetrics, TechnicalSignals } from '../types/audit.ts';

const metrics: PageSpeedMetrics = {
  performanceScore: null, accessibilityScore: null, bestPracticesScore: null, seoScore: null,
  lcp: 'Tidak tersedia', fcp: 'Tidak tersedia', cls: 'Tidak tersedia', tbt: 'Tidak tersedia',
  speedIndex: 'Tidak tersedia', lcpMs: null, fcpMs: null, clsNum: null, tbtMs: null,
  source: 'server_probe',
};
const signals: TechnicalSignals = {
  httpsValid: true, statusCode: 200, title: 'Situs pengujian', hasViewportMeta: false,
  securityHeaders: { hsts: true, xFrameOptions: true, xContentTypeOptions: true, csp: true },
  responseTimeMs: 450,
};

test('saran viewport yang hilang mencantumkan bukti, aksi dan cara verifikasi', () => {
  const result = recommendations.buildImprovementPlan({ pageSpeed: metrics, technicalSignals: signals, pillarScores: [], findings: [] });
  const action = result.find((item) => item.id === 'technical-viewport');
  assert.ok(action, 'Viewport tanpa meta harus menghasilkan saran walaupun AI kosong');
  assert.equal(action.source, 'Pengukuran');
  assert.match(action.issue, /viewport/i);
  assert.match(action.recommendation, /name="viewport"/);
  assert.match(action.verification, /ponsel|390/i);
});

test('nilai LCP, CLS, TBT yang buruk dan header kosong menjadi saran spesifik berurutan prioritas', () => {
  const result = recommendations.buildImprovementPlan({
    pageSpeed: { ...metrics, lcpMs: 4200, clsNum: 0.3, tbtMs: 700 },
    technicalSignals: { ...signals, securityHeaders: { hsts: false, xFrameOptions: false, xContentTypeOptions: false, csp: false } },
    pillarScores: [], findings: [],
  });
  for (const id of ['technical-lcp', 'technical-cls', 'technical-tbt', 'header-csp', 'header-hsts']) {
    const action = result.find((item) => item.id === id);
    assert.ok(action, id);
    assert.ok(action!.verification.length > 15, 'Setiap saran harus bisa diverifikasi');
  }
  assert.equal(result[0].severity, 'Tinggi');
});

test('indikator yang belum terverifikasi mendapat tugas verifikasi, AI diberi label dan tidak terduplikasi', () => {
  const pillar = { id: 'pilar_1_konten', name: 'Informasi', weight: 1, score: 0, weightedContribution: 0, summary: '', indicators: [
    { id: 'lhkpn_lhkasn', name: 'LHKPN', status: 'Belum Diverifikasi' as const, score: 0, maxScore: 100, note: 'Belum diperiksa' },
  ] };
  const finding = { area: 'Konten', severity: 'Tinggi' as const, issue: 'Dokumen perlu dicek', recommendation: 'Cek berkas terbaru' };
  const result = recommendations.buildImprovementPlan({ pageSpeed: metrics, technicalSignals: signals, pillarScores: [pillar], findings: [finding, finding] });
  const action = result.find((item) => item.id === 'indicator-lhkpn_lhkasn')!;
  assert.ok(action);
  assert.match(action.issue, /belum.*verifikasi/i);
  assert.match(action.recommendation, /periode|tahun/i);
  assert.match(action.verification, /URL|berkas/i);
  assert.equal(result.filter((item) => item.source === 'AI — perlu konfirmasi').length, 1);
  assert.ok(!action.issue.includes('tidak ada'), 'Tidak ditemukan bukan bukti tidak ada');
  assert.equal(action.severity, 'Rendah', 'belum diverifikasi bukan kerusakan yang sudah terbukti');
  assert.match(action.area, /^Verifikasi:/);
  assert.match(action.recommendation, /^Verifikasi dahulu/);
});

test('PageSpeed yang tidak tersedia menjadi tugas ukur ulang, bukan skor gagal atau sukses', () => {
  const result = recommendations.buildImprovementPlan({ pageSpeed: metrics, technicalSignals: { ...signals, hasViewportMeta: true }, pillarScores: [], findings: [] });
  assert.ok(result.some((item) => item.id === 'measurement-pagespeed'));
  assert.ok(!result.some((item) => item.id === 'technical-lcp'));
  assert.match(result.find((item) => item.id === 'measurement-pagespeed')!.issue, /belum tersedia|tidak tersedia/i);
});

test('sinyal web modern yang belum terpenuhi menghasilkan saran deterministik yang dapat diverifikasi', () => {
  const result = recommendations.buildImprovementPlan({
    pageSpeed: { ...metrics, performanceScore: 85, accessibilityScore: 90, bestPracticesScore: 90, seoScore: 90 },
    technicalSignals: {
      ...signals,
      hasViewportMeta: true,
      modernWeb: {
        hasLangAttribute: false,
        hasMainLandmark: false,
        hasColorSchemeMeta: false,
        unverifiedExternalAssets: 2,
        prefixedMaskWithoutStandard: true,
      },
    },
    pillarScores: [],
    findings: [],
  });
  for (const id of ['modern-sri', 'modern-lang', 'modern-main', 'modern-css-mask']) {
    const action = result.find((item) => item.id === id);
    assert.ok(action, id);
    assert.equal(action!.source, 'Pengukuran');
    assert.ok(action!.verification.length > 15);
  }
  assert.equal(result.find((item) => item.id === 'modern-sri')!.severity, 'Sedang');
});

test('english locale and scorecard-driven actions translate cleanly without duplicates', () => {
  const result = recommendations.buildImprovementPlan(
    {
      pageSpeed: { ...metrics, lcpMs: 3200 },
      technicalSignals: { ...signals, securityHeaders: { ...signals.securityHeaders, csp: false } },
      pillarScores: [],
      findings: [],
      scorecard: {
        version: 'juru-score-v2',
        category: 'peradilan_agama',
        total: null,
        grade: null,
        coverage: 50,
        complete: false,
        pillars: [
          {
            id: 'security',
            weight: 0.15,
            score: 70,
            checks: [
              { id: 'csp', status: 'warn', points: 5, maxPoints: 20 },
              { id: 'referrerPolicy', status: 'fail', points: 0, maxPoints: 10 },
            ],
          },
          {
            id: 'publicService',
            weight: 0.25,
            score: 88.9,
            checks: [
              { id: 'informasi_perkara', status: 'fail', points: 0, maxPoints: 1 },
            ],
          },
        ],
      },
    },
    'en',
  );
  assert.ok(result.some((a) => a.id === 'header-referrer' && /Referrer Policy/i.test(a.area)));
  assert.ok(result.some((a) => a.id === 'court-link-informasi_perkara' && a.severity === 'Tinggi'));
  assert.match(result.find((a) => a.id === 'technical-lcp')!.issue, /Measured lab LCP/);
});

test('deepDiagnostics generates actionable recommendations for TLS, redirect, robots, alt text, and OG tags', () => {
  const result = recommendations.buildImprovementPlan(
    {
      pageSpeed: metrics,
      technicalSignals: { ...signals, hasViewportMeta: true },
      pillarScores: [],
      findings: [],
      deepDiagnostics: {
        tls: { protocol: 'TLSv1.2', authorized: false, issuer: 'Test', validTo: null, daysRemaining: 5 },
        httpRedirectsToHttps: false,
        robots: { status: 200, present: true, allowsAll: false, sitemapCount: 0 },
        sitemap: { status: 404, present: false, urlCount: null },
        dom: {
          htmlBytes: 1000,
          canonicalUrl: null,
          h1Count: 0,
          imagesTotal: 4,
          imagesMissingAlt: 2,
          externalScripts: 1,
          stylesheets: 1,
          openGraph: { title: false, description: false, image: false, url: false },
          twitterCard: false,
          structuredDataTypes: [],
          faviconPresent: true,
        },
      },
    },
    'id',
  );
  for (const id of ['deep-tls', 'deep-http-redirect', 'deep-robots-blocked', 'deep-img-alt', 'deep-h1', 'deep-og-canonical']) {
    assert.ok(result.some((item) => item.id === id), `Missing ${id}`);
  }
});

test('deepDiagnostics emits plain-text recommendations for all 5 Web Modern indicators when lacking', () => {
  const result = recommendations.buildImprovementPlan({
    pageSpeed: {
      ...metrics,
      totalByteWeight: 3_600_000,
      fieldMetrics: { inpMs: 540, inpCategory: 'SLOW', lcpMs: 3100, clsNum: 0.15, scope: 'page' },
    },
    technicalSignals: { ...signals, hasViewportMeta: true },
    pillarScores: [],
    findings: [],
    deepDiagnostics: {
      tls: { protocol: 'TLSv1.3', authorized: true, issuer: 'Test', validTo: '2027-06-01T00:00:00Z', daysRemaining: 90 },
      httpRedirectsToHttps: true,
      robots: { status: 200, present: true, allowsAll: true, sitemapCount: 1 },
      sitemap: { status: 200, present: true, urlCount: 10 },
      transport: { httpVersion: 'HTTP/1.1', alpnProtocol: 'http/1.1', altSvcHttp3: false, compression: 'none' },
      cookieHygiene: { count: 2, secureCount: 0, httpOnlyCount: 1, sameSiteCount: 0, allHardened: false },
      llmsTxt: { status: 404, present: false, bytes: null },
      dom: {
        htmlBytes: 50000,
        canonicalUrl: 'https://example.com/',
        h1Count: 1,
        imagesTotal: 3,
        imagesMissingAlt: 0,
        modernImageCount: 0,
        legacyImageCount: 3,
        externalScripts: 0,
        stylesheets: 1,
        openGraph: { title: true, description: true, image: true, url: true },
        twitterCard: true,
        structuredDataTypes: ['WebSite'],
        faviconPresent: true,
      },
    },
  });

  for (const id of [
    'deep-transport',
    'deep-permissions-policy',
    'deep-cookie-hygiene',
    'deep-modern-images',
    'deep-llms-txt',
    'deep-payload-weight',
    'crux-inp',
  ]) {
    const found = result.find((item) => item.id === id);
    assert.ok(found, `Missing recommendation ${id}`);
    assert.doesNotMatch(found!.issue, /<\/?[a-z][^>]*>/i, `Unexpected HTML tag in .issue for ${id}`);
  }
  assert.equal(result.find((item) => item.id === 'crux-inp')?.severity, 'Tinggi');
});

test('passive securityAudit findings merge into improvementPlan without duplicating header or SRI actions', () => {
  const result = recommendations.buildImprovementPlan({
    pageSpeed: metrics,
    technicalSignals: {
      ...signals,
      hasViewportMeta: true,
      securityHeaders: { hsts: false, xFrameOptions: false, xContentTypeOptions: false, csp: false },
    },
    pillarScores: [],
    findings: [],
    securityAudit: {
      version: 'passive-sec-v1',
      mode: 'passive',
      inspectedHtml: true,
      wafRestricted: false,
      riskLevel: 'critical',
      malwareStatus: 'suspicious',
      counts: { critical: 1, high: 1, medium: 1, low: 0, info: 1 },
      detectedStack: ['PHP/7.4.33'],
      findings: [
        {
          id: 'malware-gambling-seo-spam',
          category: 'malware',
          severity: 'Kritis',
          priorityBucket: 'immediate',
          title: 'Indikasi sisipan konten spam',
          titleEn: 'Suspected gambling spam injection',
          evidence: 'Frasa slot gacor ditemukan.',
          evidenceEn: 'Detected slot gacor phrases.',
          impact: 'Reputasi domain tercemar.',
          impactEn: 'Domain reputation harmed.',
          remediation: 'Bersihkan berkas tema.',
          remediationEn: 'Clean theme files.',
          verification: 'Cek ulang HTML.',
          verificationEn: 'Re-check HTML.',
          standardRef: 'OWASP A03',
        },
        {
          id: 'sec-csp-missing',
          category: 'headers',
          severity: 'Sedang',
          priorityBucket: 'short_term',
          title: 'CSP belum diterapkan',
          titleEn: 'CSP missing',
          evidence: 'CSP kosong.',
          evidenceEn: 'CSP absent.',
          impact: 'Rentan XSS.',
          impactEn: 'XSS exposure.',
          remediation: 'Pasang CSP.',
          remediationEn: 'Enable CSP.',
          verification: 'Cek header.',
          verificationEn: 'Check headers.',
          standardRef: 'OWASP CSP',
        },
        {
          id: 'sec-security-txt-missing',
          category: 'headers',
          severity: 'Info',
          priorityBucket: 'hardening',
          title: 'security.txt tidak ditemukan',
          titleEn: 'security.txt missing',
          evidence: '404.',
          evidenceEn: '404.',
          impact: 'Tidak ada kontak.',
          impactEn: 'No contact.',
          remediation: 'Tambah security.txt.',
          remediationEn: 'Add security.txt.',
          verification: 'Buka URL.',
          verificationEn: 'Open URL.',
          standardRef: 'RFC 9116',
        },
      ],
      nextStepsSummary: 'Tangani kritis.',
      nextStepsSummaryEn: 'Handle critical.',
      disclaimer: 'Pasif.',
      disclaimerEn: 'Passive.',
    },
  });

  assert.ok(result.some((item) => item.id === 'sec-audit-malware-gambling-seo-spam' && item.severity === 'Tinggi'));
  assert.equal(result.some((item) => item.id === 'sec-audit-sec-csp-missing'), false);
  assert.equal(result.some((item) => item.id === 'sec-audit-sec-security-txt-missing'), false);
  assert.equal(result.filter((item) => item.id === 'header-csp').length, 1);
});
