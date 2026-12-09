import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PILLAR_WEIGHTS,
  computePublicServicePillar,
  computeScorecard,
  computeSecurityPillar,
  estimateCarbonGrams,
  gradeLetter,
  scoreTone,
} from './juruScore.ts';
import type { DeepDiagnostics, PageSpeedMetrics, TechnicalSignals } from '../types/audit.ts';

const baseMetrics: PageSpeedMetrics = {
  performanceScore: 80,
  accessibilityScore: 90,
  bestPracticesScore: 100,
  seoScore: 85,
  lcp: '2.1 s',
  fcp: '1.2 s',
  cls: '0.05',
  tbt: '120 ms',
  speedIndex: '2.4 s',
  lcpMs: 2100,
  fcpMs: 1200,
  clsNum: 0.05,
  tbtMs: 120,
  source: 'pagespeed',
  requestedUrl: 'https://example.com/',
  finalUrl: 'https://example.com/',
};

const fullSecuritySignals: TechnicalSignals = {
  httpsValid: true,
  statusCode: 200,
  title: 'Example Official Site Title',
  hasViewportMeta: true,
  responseTimeMs: 120,
  securityHeaders: {
    hsts: true,
    xFrameOptions: true,
    xContentTypeOptions: true,
    csp: true,
  },
  headerValues: {
    hsts: 'max-age=31536000; includeSubDomains',
    csp: "default-src 'self'; frame-ancestors 'none'",
    xContentTypeOptions: 'nosniff',
    xFrameOptions: 'DENY',
    referrerPolicy: 'strict-origin-when-cross-origin',
  },
  metaDescription: 'Official descriptive summary with enough length to satisfy search snippet quality guidelines cleanly.',
  modernWeb: {
    hasLangAttribute: true,
    hasMainLandmark: true,
    hasColorSchemeMeta: true,
    unverifiedExternalAssets: 0,
    prefixedMaskWithoutStandard: false,
  },
};

test('pillar weights sum to 1.0 for every category', () => {
  for (const category of ['umum', 'peradilan_agama', 'peradilan_umum'] as const) {
    const sum = Object.values(PILLAR_WEIGHTS[category]).reduce((a, b) => a + (b ?? 0), 0);
    assert.ok(Math.abs(sum - 1) < 1e-9, `${category} weights sum to ${sum}`);
  }
});

test('missing Lighthouse category makes total null and reduces coverage proportionally', () => {
  const card = computeScorecard({
    category: 'umum',
    pageSpeed: { ...baseMetrics, performanceScore: null },
    signals: fullSecuritySignals,
    pageUrl: 'https://example.com/',
    links: null,
  });
  assert.equal(card.total, null);
  assert.equal(card.grade, null);
  assert.equal(card.complete, false);
  assert.equal(card.coverage, 70);
});

test('security pillar scores full, partial (HSTS warn & report-only CSP), and none deterministically', () => {
  const full = computeSecurityPillar(fullSecuritySignals, 'https://example.com/');
  assert.equal(full.score, 100);
  assert.ok(full.checks.every((c) => c.status === 'pass'));

  const partial = computeSecurityPillar(
    {
      ...fullSecuritySignals,
      securityHeaders: { hsts: true, xFrameOptions: false, xContentTypeOptions: true, csp: false },
      headerValues: {
        hsts: 'max-age=3600',
        cspReportOnly: "default-src 'self'",
        xContentTypeOptions: 'nosniff',
        referrerPolicy: 'unsafe-url',
      },
    },
    'https://example.com/',
  );
  // https 30 + hsts warn 10 + cspReportOnly warn 5 + nosniff 10 + frame 0 + referrer unsafe-url 0 = 55
  assert.equal(partial.score, 55);
  assert.equal(partial.checks.find((c) => c.id === 'hsts')?.status, 'warn');
  assert.equal(partial.checks.find((c) => c.id === 'csp')?.status, 'warn');
  assert.equal(partial.checks.find((c) => c.id === 'referrerPolicy')?.status, 'fail');

  const none = computeSecurityPillar(
    {
      httpsValid: false,
      statusCode: 200,
      title: 'HTTP Only',
      hasViewportMeta: false,
      responseTimeMs: 100,
      securityHeaders: { hsts: false, xFrameOptions: false, xContentTypeOptions: false, csp: false },
    },
    'http://example.com/',
  );
  assert.equal(none.score, 0);
  assert.ok(none.checks.every((c) => c.status === 'fail'));

  const errorStatus = computeSecurityPillar({ ...fullSecuritySignals, statusCode: 503 }, 'https://example.com/');
  assert.equal(errorStatus.score, null);
  assert.ok(errorStatus.checks.every((c) => c.status === 'na'));
});

test('publicService pillar stays null when links are null (JS-rendered fallback), scores 10 indicators, and honors verifiedContent', () => {
  const unverified = computePublicServicePillar(null);
  assert.equal(unverified.score, null);
  assert.equal(unverified.checks.length, 10);
  assert.ok(unverified.checks.every((c) => c.status === 'na' && c.points === null && c.maxPoints === 10));

  const links = [
    { url: 'https://pa-demo.go.id/visi-misi', text: 'Visi & Misi' },
    { url: 'https://pa-demo.go.id/profil', text: 'Profil & Struktur Organisasi' },
    { url: 'https://elhkpn.kpk.go.id/portal', text: 'Pelaporan Pejabat' },
    { url: 'https://pa-demo.go.id/dipa-2026', text: 'DIPA & Realisasi' },
    { url: 'https://pa-demo.go.id/posbakum', text: 'Posbakum' },
    { url: 'https://sipp.pa-demo.go.id/', text: 'Penelusuran Perkara' },
    { url: 'https://ecourt.mahkamahagung.go.id/', text: 'Layanan Online' },
    { url: 'https://pa-demo.go.id/panjar', text: 'Panjar Biaya' },
    { url: 'https://pa-demo.go.id/ptsp', text: 'Standar Layanan' },
    { url: 'https://www.lapor.go.id/instansi', text: 'Pengaduan Publik' },
    { url: 'https://pa-demo.go.id/skm', text: 'IKM & SKM' },
  ];
  const complete = computePublicServicePillar(links);
  assert.equal(complete.score, 100);
  assert.equal(complete.checks.find((c) => c.id === 'visi_misi')?.evidenceUrl, 'https://pa-demo.go.id/visi-misi');
  assert.equal(complete.checks.find((c) => c.id === 'informasi_perkara')?.evidenceUrl, 'https://sipp.pa-demo.go.id/');
  assert.equal(complete.checks.find((c) => c.id === 'lhkpn_lhkasn')?.evidenceUrl, 'https://elhkpn.kpk.go.id/portal');

  const verifiedCard = computeScorecard({
    category: 'peradilan_umum',
    pageSpeed: baseMetrics,
    signals: fullSecuritySignals,
    pageUrl: 'https://pn-demo.go.id/',
    links: null,
    verifiedContent: {
      visi_misi: { status: 'pass', evidenceUrl: 'https://pn-demo.go.id/visi-misi?ref=1#top', value: '200 OK · HTML' },
      profil_struktur: { status: 'warn', evidenceUrl: 'https://pn-demo.go.id/profil', value: '200 OK · Konten tipis' },
      lhkpn_lhkasn: { status: 'pass', evidenceUrl: 'https://elhkpn.kpk.go.id/', value: 'Portal resmi' },
      anggaran_dipa: { status: 'fail', value: 'Tidak ditemukan' },
      layanan_hukum: { status: 'pass', evidenceUrl: 'https://pn-demo.go.id/posbakum', value: '200 OK · PDF' },
      informasi_perkara: { status: 'pass', evidenceUrl: 'https://sipp.pn-demo.go.id/', value: 'Portal resmi' },
      panjar_biaya: { status: 'pass', evidenceUrl: 'https://pn-demo.go.id/panjar', value: '200 OK · HTML' },
      maklumat_pelayanan: { status: 'pass', evidenceUrl: 'https://pn-demo.go.id/ptsp', value: '200 OK · HTML' },
      pengaduan_siwas: { status: 'pass', evidenceUrl: 'https://siwas.mahkamahagung.go.id/', value: 'Portal resmi' },
      survei_skm_ipk: { status: 'pass', evidenceUrl: 'https://pn-demo.go.id/skm', value: '200 OK · HTML' },
    },
  });
  const ps = verifiedCard.pillars.find((p) => p.id === 'publicService');
  assert.equal(ps?.score, 85); // 8 pass (80) + 1 warn (5) + 1 fail (0)
  assert.equal(ps?.checks.find((c) => c.id === 'visi_misi')?.evidenceUrl, 'https://pn-demo.go.id/visi-misi');
  assert.equal(ps?.checks.find((c) => c.id === 'profil_struktur')?.points, 5);
});

test('informational checks never affect the weighted total score', () => {
  const goodCard = computeScorecard({
    category: 'umum',
    pageSpeed: baseMetrics,
    signals: fullSecuritySignals,
    pageUrl: 'https://example.com/',
    links: null,
  });
  const poorInfoCard = computeScorecard({
    category: 'umum',
    pageSpeed: { ...baseMetrics, lcpMs: 6500, clsNum: 0.45, tbtMs: 900, fcpMs: 4200 },
    signals: {
      ...fullSecuritySignals,
      title: 'A',
      metaDescription: '',
      hasViewportMeta: false,
      modernWeb: { ...fullSecuritySignals.modernWeb!, hasLangAttribute: false, unverifiedExternalAssets: 5 },
    },
    pageUrl: 'https://example.com/',
    links: null,
  });
  assert.equal(goodCard.total, poorInfoCard.total);
  assert.equal(goodCard.total, 89.8);
  assert.equal(poorInfoCard.pillars.find((p) => p.id === 'performance')?.checks.find((c) => c.id === 'lcp')?.status, 'fail');
  assert.equal(poorInfoCard.pillars.find((p) => p.id === 'bestPractices')?.checks.find((c) => c.id === 'sri')?.status, 'warn');
});

test('gradeLetter and scoreTone map thresholds consistently', () => {
  assert.equal(gradeLetter(null), null);
  assert.equal(gradeLetter(90), 'A');
  assert.equal(gradeLetter(80), 'B');
  assert.equal(gradeLetter(70), 'C');
  assert.equal(gradeLetter(55), 'D');
  assert.equal(gradeLetter(54.9), 'E');
  assert.equal(scoreTone(null), 'none');
  assert.equal(scoreTone(90), 'good');
  assert.equal(scoreTone(50), 'average');
  assert.equal(scoreTone(49.9), 'poor');
});

test('WAF-protected site receives security bonus points (capped 100) and fair normalized total when HTML probe blocked', () => {
  const wafSignals: TechnicalSignals = {
    httpsValid: true,
    statusCode: 403,
    title: 'Attention Required',
    hasViewportMeta: true,
    responseTimeMs: 45,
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
      reason: 'WAF aktif memblokir probe.',
    },
  };
  const card = computeScorecard({
    category: 'peradilan_agama',
    pageSpeed: baseMetrics,
    signals: wafSignals,
    pageUrl: 'https://pa-jakartaselatan.go.id/',
    links: null,
  });
  const sec = card.pillars.find((p) => p.id === 'security');
  // 30 https + 20 hsts + 0 csp + 10 nosniff + 10 frame + 10 ref + 20 waf = 100
  assert.equal(sec?.score, 100);
  assert.ok(sec?.checks.some((c) => c.id === 'wafShield' && c.points === 20));
  assert.equal(card.complete, true);
  assert.equal(card.normalizedByWaf, true);
  assert.ok(card.total !== null && card.total > 85);
});

test('Web Modern integrates all 5 deep indicators (transport, security hygiene, discoverability/llms, CrUX INP, carbon)', () => {
  const deep: DeepDiagnostics = {
    tls: { protocol: 'TLSv1.3', authorized: true, issuer: 'Test CA', validTo: '2027-06-01T00:00:00Z', daysRemaining: 90 },
    httpRedirectsToHttps: true,
    robots: { status: 200, present: true, allowsAll: true, sitemapCount: 1 },
    sitemap: { status: 200, present: true, urlCount: 50 },
    transport: { httpVersion: 'HTTP/3', alpnProtocol: 'h2', altSvcHttp3: true, compression: 'br' },
    cookieHygiene: { count: 1, secureCount: 1, httpOnlyCount: 1, sameSiteCount: 1, allHardened: true },
    llmsTxt: { status: 200, present: true, bytes: 512 },
    dom: {
      htmlBytes: 42000,
      canonicalUrl: 'https://example.com/',
      h1Count: 1,
      imagesTotal: 4,
      imagesMissingAlt: 0,
      modernImageCount: 4,
      legacyImageCount: 0,
      externalScripts: 0,
      stylesheets: 1,
      openGraph: { title: true, description: true, image: true, url: true },
      twitterCard: true,
      structuredDataTypes: ['WebSite'],
      faviconPresent: true,
    },
  };

  const strongCard = computeScorecard({
    category: 'umum',
    pageSpeed: {
      ...baseMetrics,
      bestPracticesScore: 80,
      seoScore: 80,
      totalByteWeight: 1024 * 1024,
      fieldMetrics: { inpMs: 110, inpCategory: 'FAST', lcpMs: 1600, clsNum: 0.02, scope: 'page' },
    },
    signals: {
      ...fullSecuritySignals,
      headerValues: { ...fullSecuritySignals.headerValues, permissionsPolicy: 'camera=()' },
    },
    pageUrl: 'https://example.com/',
    links: null,
    deepDiagnostics: deep,
  });

  // Security capped at 100 even with +5 permissionsPolicy +5 httpRedirect bonuses
  assert.equal(strongCard.pillars.find((p) => p.id === 'security')?.score, 100);
  // Best Practices: 80 * 0.85 + 100 * 0.15 = 83
  assert.equal(strongCard.pillars.find((p) => p.id === 'bestPractices')?.score, 83);
  // SEO: 80 * 0.85 + 100 * 0.15 = 83
  assert.equal(strongCard.pillars.find((p) => p.id === 'seo')?.score, 83);
  assert.equal(strongCard.pillars.find((p) => p.id === 'performance')?.checks.find((c) => c.id === 'inp')?.status, 'pass');
  assert.equal(strongCard.pillars.find((p) => p.id === 'performance')?.checks.find((c) => c.id === 'transport')?.status, 'pass');
  assert.equal(strongCard.pillars.find((p) => p.id === 'seo')?.checks.find((c) => c.id === 'llmsTxt')?.status, 'pass');
  assert.equal(estimateCarbonGrams(1024 * 1024), 0.36);

  // Expired/unauthorized TLS applies -10 security penalty & weak discoverability blends down SEO
  const weakCard = computeScorecard({
    category: 'umum',
    pageSpeed: { ...baseMetrics, bestPracticesScore: 80, seoScore: 80, totalByteWeight: 4 * 1024 * 1024 },
    signals: fullSecuritySignals,
    pageUrl: 'https://example.com/',
    links: null,
    deepDiagnostics: {
      ...deep,
      tls: { protocol: 'TLSv1.2', authorized: false, issuer: 'Test', validTo: '2025-01-01T00:00:00Z', daysRemaining: -5 },
      httpRedirectsToHttps: false,
      llmsTxt: { status: 404, present: false, bytes: null },
    },
  });
  // Core security 100 + 0 permissionsPolicy + 0 httpRedirect - 10 invalid TLS = 90
  assert.equal(weakCard.pillars.find((p) => p.id === 'security')?.score, 90);
});

test('malformed HSTS without max-age gets 0 pts and invalid TLS penalty cannot be masked by bonus overflow', () => {
  const malformedHsts = computeSecurityPillar(
    {
      ...fullSecuritySignals,
      headerValues: {
        ...fullSecuritySignals.headerValues,
        hsts: 'includeSubDomains; preload',
      },
    },
    'https://example.com/',
  );
  assert.equal(malformedHsts.checks.find((c) => c.id === 'hsts')?.status, 'fail');
  assert.equal(malformedHsts.checks.find((c) => c.id === 'hsts')?.points, 0);
  assert.equal(malformedHsts.score, 80);

  const maskedTlsPenalty = computeSecurityPillar(
    {
      ...fullSecuritySignals,
      headerValues: {
        ...fullSecuritySignals.headerValues,
        permissionsPolicy: 'camera=()',
      },
      wafProtection: {
        detected: true,
        provider: 'Cloudflare WAF',
        blockedProbe: true,
        bonusPoints: 20,
        reason: 'Active WAF',
      },
    },
    'https://example.com/',
    0.2,
    {
      tls: { protocol: 'TLSv1.2', authorized: false, issuer: 'Test', validTo: '2025-01-01T00:00:00Z', daysRemaining: -5 },
      httpRedirectsToHttps: true,
      robots: { status: 200, present: true, allowsAll: true, sitemapCount: 1 },
      sitemap: { status: 200, present: true, urlCount: 1 },
      dom: null,
    },
  );
  // Positive points sum to 130 (capped at 100) before applying -10 invalid TLS penalty = 90
  assert.equal(maskedTlsPenalty.score, 90);
});
