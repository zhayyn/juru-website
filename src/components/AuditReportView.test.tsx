import test from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { computeScorecard } from '../scoring/juruScore.ts';
import type { AuditReport } from '../types/audit.ts';
import { AuditReportView } from './AuditReportView.tsx';

const baseSignals = {
  httpsValid: true,
  statusCode: 200,
  title: 'Situs Uji Sintetis',
  hasViewportMeta: false,
  securityHeaders: { hsts: true, xFrameOptions: true, xContentTypeOptions: true, csp: true },
  headerValues: {
    hsts: 'max-age=31536000',
    csp: "default-src 'self'",
    xContentTypeOptions: 'nosniff',
    xFrameOptions: 'DENY',
    referrerPolicy: 'strict-origin-when-cross-origin',
  },
  metaDescription: 'Deskripsi sintetis untuk verifikasi struktur metadata halaman web.',
  responseTimeMs: 100,
};

const baseMetrics = {
  performanceScore: null,
  accessibilityScore: null,
  bestPracticesScore: null,
  seoScore: null,
  lcp: '—',
  fcp: '—',
  cls: '—',
  tbt: '—',
  speedIndex: '—',
  lcpMs: null,
  fcpMs: null,
  clsNum: null,
  tbtMs: null,
  source: 'server_probe' as const,
};

const report: AuditReport = {
  id: 'synthetic-test-only',
  url: 'https://example.com/',
  domain: 'example.com',
  siteName: 'Situs Uji Sintetis',
  category: 'umum',
  strategy: 'MOBILE',
  auditedAt: '2026-11-17T00:00:00Z',
  totalScore: null,
  methodology: 'juru-score-v2',
  rankingEligible: false,
  rankingReason: 'Pengukuran PageSpeed belum lengkap.',
  grade: 'Belum lengkap',
  pillarScores: [],
  scorecard: computeScorecard({
    category: 'umum',
    pageSpeed: baseMetrics,
    signals: baseSignals,
    pageUrl: 'https://example.com/',
    links: null,
  }),
  findings: [],
  executiveSummary: 'Fixture tes, bukan audit situs nyata.',
  groundingSources: [],
  cloudSynced: false,
  pageSpeed: baseMetrics,
  technicalSignals: baseSignals,
};

test('null total and unmeasured Lighthouse pillars render dashes without fabricated zeros', () => {
  const html = renderToStaticMarkup(<AuditReportView report={report} />);
  assert.match(html, /—/);
  assert.match(html, /Belum lengkap/);
  assert.match(html, /Tidak masuk peringkat/);
  assert.match(html, /100\.0|100,0/); // Security pillar is 100
  assert.match(html, /Cara Verifikasi/);
  assert.match(html, /name=&quot;viewport&quot;/);
});

test('unsafe target and evidence URLs are dropped while safe http(s) links and security values render cleanly', () => {
  const scorecard = computeScorecard({
    category: 'peradilan_agama',
    pageSpeed: {
      ...baseMetrics,
      source: 'pagespeed',
      performanceScore: 85,
      accessibilityScore: 90,
      bestPracticesScore: 95,
      seoScore: 90,
    },
    signals: baseSignals,
    pageUrl: 'https://court.example/',
    links: [
      { url: 'https://court.example/lhkpn.pdf', text: 'LHKPN 2026' },
      { url: 'javascript:alert(1)', text: 'Profil' },
    ],
  });
  const html = renderToStaticMarkup(
    <AuditReportView
      report={{
        ...report,
        category: 'peradilan_agama',
        url: 'javascript:alert(1)',
        siteName: 'Situs &#8211; Aman &amp; Terbuka &#x3c;script&#x3e;',
        totalScore: scorecard.total,
        scorecard,
      }}
    />,
  );
  assert.doesNotMatch(html, /href="(?:javascript|data):/);
  assert.match(html, /Situs – Aman &amp; Terbuka &lt;script&gt;/);
  assert.match(html, /max-age=31536000/);
});

test('local Lighthouse provenance (version and measuredAt) is preserved inside the vitals info popover', () => {
  const localReport: AuditReport = {
    ...report,
    methodology: 'juru-score-v2-local',
    pageSpeed: {
      ...baseMetrics,
      source: 'lighthouse_local',
      lighthouseVersion: '13.6.0',
      measuredAt: '2026-11-21T02:00:00Z',
    },
  };
  const html = renderToStaticMarkup(<AuditReportView report={localReport} />);
  assert.match(html, /Lighthouse lokal/);
  assert.match(html, /13\.6\.0/);
  assert.match(html, /2026/);
});

test('AuditReportView renders monogram, quota pill, benchmark delta, verified check badges, and score simulator', () => {
  const scorecard = computeScorecard({
    category: 'peradilan_umum',
    pageSpeed: {
      ...baseMetrics,
      source: 'pagespeed',
      performanceScore: 88,
      accessibilityScore: 92,
      bestPracticesScore: 95,
      seoScore: 90,
    },
    signals: {
      ...baseSignals,
      securityHeaders: { hsts: true, xFrameOptions: true, xContentTypeOptions: true, csp: false },
      headerValues: { hsts: 'max-age=31536000', xContentTypeOptions: 'nosniff', xFrameOptions: 'DENY' },
    },
    pageUrl: 'https://pn-semarang.go.id/',
    links: null,
    verifiedContent: {
      visi_misi: { status: 'pass', evidenceUrl: 'https://pn-semarang.go.id/visi-misi', value: '200 OK · HTML' },
      profil_struktur: { status: 'pass', evidenceUrl: 'https://pn-semarang.go.id/profil', value: '200 OK · HTML' },
      lhkpn_lhkasn: { status: 'pass', evidenceUrl: 'https://elhkpn.kpk.go.id/', value: 'Portal resmi' },
      anggaran_dipa: { status: 'pass', evidenceUrl: 'https://pn-semarang.go.id/dipa', value: '200 OK · PDF' },
      layanan_hukum: { status: 'pass', evidenceUrl: 'https://pn-semarang.go.id/posbakum', value: '200 OK · HTML' },
      informasi_perkara: { status: 'pass', evidenceUrl: 'https://sipp.pn-semarang.go.id/', value: 'Portal resmi' },
      panjar_biaya: { status: 'pass', evidenceUrl: 'https://pn-semarang.go.id/panjar', value: '200 OK · HTML' },
      maklumat_pelayanan: { status: 'pass', evidenceUrl: 'https://pn-semarang.go.id/ptsp', value: '200 OK · HTML' },
      pengaduan_siwas: { status: 'pass', evidenceUrl: 'https://siwas.mahkamahagung.go.id/', value: 'Portal resmi' },
      survei_skm_ipk: { status: 'fail', value: 'Tidak ditemukan' },
    },
  });

  const html = renderToStaticMarkup(
    <AuditReportView
      report={{
        ...report,
        url: 'https://pn-semarang.go.id/',
        domain: 'pn-semarang.go.id',
        siteName: 'Pengadilan Negeri Semarang',
        category: 'peradilan_umum',
        totalScore: scorecard.total,
        scorecard,
      }}
      quota={{
        used: 1,
        limit: 3,
        remaining: 2,
        limitReached: false,
        resetAt: '2026-11-29T17:00:00.000Z',
        timeZone: 'Asia/Jakarta',
      }}
      monthlyBenchmark={{
        category: 'peradilan_umum',
        month: '2026-11',
        sites: 5,
        avg: 75.0,
        top: 93.0,
        topDomain: 'pt-jakarta.go.id',
        topSiteName: 'PT Jakarta',
      }}
      onCompareWithDomain={() => {}}
    />,
  );

  assert.match(html, /PN/);
  assert.match(html, /Peradilan Umum \(Basis PA\)/);
  assert.match(html, /Tes hari ini: 1\/3 \(Sisa 2\)/);
  assert.match(html, /Unggul \+/);
  assert.match(html, /Tantang #1 \(pt-jakarta\.go\.id\)/);
  assert.match(html, /200 OK · HTML/);
  assert.match(html, /Simulasi potensi skor/);
  assert.match(html, /juru-ember-cta/);
  assert.match(html, /Lihat rincian pilar &amp; detail teknis \(Advanced\)/);
  assert.match(html, /Profil keseimbangan pilar/);
  assert.match(html, /Waktu render/);
});

test('COMBINED report displays dual device scores, render time in seconds, and WAF security bonus', () => {
  const wafSignals = {
    ...baseSignals,
    statusCode: 403,
    securityHeaders: { hsts: true, xFrameOptions: true, xContentTypeOptions: true, csp: false },
    headerValues: {
      hsts: 'max-age=31536000',
      xContentTypeOptions: 'nosniff',
      xFrameOptions: 'SAMEORIGIN',
      referrerPolicy: 'strict-origin-when-cross-origin',
    },
    wafProtection: {
      detected: true,
      provider: 'Cloudflare WAF',
      blockedProbe: true,
      bonusPoints: 20,
      reason: 'WAF aktif memblokir probe otomatis.',
    },
  };
  const scorecard = computeScorecard({
    category: 'peradilan_agama',
    pageSpeed: {
      ...baseMetrics,
      source: 'pagespeed',
      performanceScore: 84,
      accessibilityScore: 90,
      bestPracticesScore: 96,
      seoScore: 92,
      lcpMs: 1850,
    },
    signals: wafSignals,
    pageUrl: 'https://pa-jakartaselatan.go.id/',
    links: null,
  });
  const html = renderToStaticMarkup(
    <AuditReportView
      report={{
        ...report,
        strategy: 'COMBINED',
        category: 'peradilan_agama',
        domain: 'pa-jakartaselatan.go.id',
        totalScore: scorecard.total,
        renderTimeMs: 1850,
        scorecard,
        technicalSignals: wafSignals,
        deviceScores: {
          combinedMethod: 'weighted_60_40',
          mobile: { performance: 80, accessibility: 90, bestPractices: 96, seo: 92, overall: 89.5, renderTimeMs: 2100, lcpMs: 2100, fcpMs: 1100, clsNum: 0.01, tbtMs: 90, speedIndex: '2.2 s', source: 'pagespeed' },
          desktop: { performance: 90, accessibility: 90, bestPractices: 96, seo: 92, overall: 92.0, renderTimeMs: 1475, lcpMs: 1475, fcpMs: 700, clsNum: 0, tbtMs: 20, speedIndex: '1.2 s', source: 'pagespeed' },
        },
      }}
    />,
  );
  assert.match(html, /Proteksi WAF Aktif \(\+20\)/);
  assert.match(html, /1,85 dtk/);
  assert.match(html, /Ponsel 89,5/);
  assert.match(html, /Komputer 92,0/);
  assert.match(html, /Proteksi Firewall \/ Anti-Bot \(WAF\)/);
});
