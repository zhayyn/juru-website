import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { homedir } from 'node:os';
import { createAuditStore } from './auditStore.ts';
import { extractTechnicalHeaderValues, parseSecurityTxt } from './diagnosticsCore.ts';
import { buildMeasuredReport } from './report.ts';
import { canonicalReportJson, validateAuditReport } from './reportValidation.ts';
import { runPassiveSecurityAudit } from './securityAudit.ts';
import type { DeepDiagnostics, PageSpeedMetrics, TechnicalSignals } from '../src/types/audit.ts';

const TEST_ROOT = resolve(
  process.env.JURU_AUDIT_TEST_ROOT ?? join(homedir(), '.hermes/cache/scratch/juru-audit-tests'),
);
mkdirSync(TEST_ROOT, { recursive: true, mode: 0o700 });

const baseHeaders = {
  'strict-transport-security': 'max-age=31536000; includeSubDomains',
  'content-security-policy':
    "default-src 'self'; script-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'",
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'permissions-policy': 'camera=(), microphone=(), geolocation=()',
};

function makeCleanSignals(overrides: Partial<TechnicalSignals> = {}): TechnicalSignals {
  return {
    httpsValid: true,
    statusCode: 200,
    title: 'Portal Resmi Instansi',
    hasViewportMeta: true,
    responseTimeMs: 120,
    securityHeaders: {
      hsts: true,
      xFrameOptions: true,
      xContentTypeOptions: true,
      csp: true,
    },
    headerValues: extractTechnicalHeaderValues(baseHeaders),
    ...overrides,
  };
}

function makeCleanDeep(overrides: Partial<DeepDiagnostics> = {}): DeepDiagnostics {
  return {
    tls: {
      protocol: 'TLSv1.3',
      authorized: true,
      issuer: "Let's Encrypt",
      validTo: '2027-06-01T00:00:00.000Z',
      daysRemaining: 120,
    },
    httpRedirectsToHttps: true,
    robots: { status: 200, present: true, allowsAll: true, sitemapCount: 1 },
    sitemap: { status: 200, present: true, urlCount: 12 },
    dom: null,
    cookieHygiene: {
      count: 1,
      secureCount: 1,
      httpOnlyCount: 1,
      sameSiteCount: 1,
      allHardened: true,
    },
    securityTxt: { status: 200, present: true, hasContact: true },
    ...overrides,
  };
}

test('clean hardened website produces safe passive security audit with zero malware findings', () => {
  const html = `<!doctype html>
  <html lang="id" xmlns="http://www.w3.org/1999/xhtml">
    <head><title>Portal Resmi</title></head>
    <body>
      <main><h1>Selamat Datang</h1><img src="/logo.webp" alt="Logo"></main>
      <iframe src="https://www.googletagmanager.com/ns.html?id=GTM-1234" style="display:none;height:0;width:0"></iframe>
    </body>
  </html>`;
  const audit = runPassiveSecurityAudit({
    url: 'https://contoh.go.id/',
    html,
    technicalSignals: makeCleanSignals(),
    deepDiagnostics: makeCleanDeep(),
  });

  assert.equal(audit.version, 'passive-sec-v1');
  assert.equal(audit.mode, 'passive');
  assert.equal(audit.inspectedHtml, true);
  assert.equal(audit.wafRestricted, false);
  assert.equal(audit.riskLevel, 'safe');
  assert.equal(audit.malwareStatus, 'clean_passive');
  assert.equal(audit.findings.length, 0);
  assert.deepEqual(audit.counts, { critical: 0, high: 0, medium: 0, low: 0, info: 0 });
});

test('detects hidden gambling SEO spam as critical while avoiding false positives on legitimate Indonesian court terms', () => {
  const cleanCourtHtml = `<!doctype html>
  <html lang="id">
    <head><title>Pengadilan Agama Semarang</title></head>
    <body>
      <main>
        <h1>Layanan Sidang</h1>
        <p>Tersedia 12 slot antrean PTSP hari ini dan arsip perkara judi serta penipuan daring.</p>
      </main>
    </body>
  </html>`;
  const cleanAudit = runPassiveSecurityAudit({
    url: 'https://pa-semarang.go.id/',
    html: cleanCourtHtml,
    technicalSignals: makeCleanSignals(),
    deepDiagnostics: makeCleanDeep(),
  });
  assert.equal(cleanAudit.malwareStatus, 'clean_passive');
  assert.equal(cleanAudit.findings.some((f) => f.id === 'malware-gambling-seo-spam'), false);

  const infectedHtml = `<!doctype html>
  <html>
    <head><title>Berita Daerah</title></head>
    <body>
      <div style="display:none">
        <a href="https://promo-gacor.example.net/daftar">Slot Gacor Maxwin RTP Live</a>
      </div>
    </body>
  </html>`;
  const infectedAudit = runPassiveSecurityAudit({
    url: 'https://instansi.go.id/',
    html: infectedHtml,
    technicalSignals: makeCleanSignals(),
    deepDiagnostics: makeCleanDeep(),
  });
  const spamFinding = infectedAudit.findings.find((f) => f.id === 'malware-gambling-seo-spam');
  assert.ok(spamFinding);
  assert.equal(spamFinding.severity, 'Kritis');
  assert.equal(spamFinding.priorityBucket, 'immediate');
  assert.equal(infectedAudit.riskLevel, 'critical');
  assert.equal(infectedAudit.malwareStatus, 'suspicious');
  assert.match(spamFinding.evidence, /CSS cloaking|tersembunyi/i);
});

test('detects defacement, cryptominer, obfuscated script, hidden external iframe, and external meta refresh', () => {
  const html = `<!doctype html>
  <html>
    <head>
      <title>Hacked By Cyber Team</title>
      <meta http-equiv="refresh" content="0;url=https://phishing-redirect.example/login">
      <script src="https://evil-cdn.example/coinhive.min.js"></script>
    </head>
    <body>
      <h1>Pwned By X</h1>
      <iframe src="https://tracker-evil.example/drop" width="0" height="0"></iframe>
      <script>eval(atob("YWxlcnQoMSk="));</script>
    </body>
  </html>`;
  const audit = runPassiveSecurityAudit({
    url: 'https://contoh.go.id/',
    html,
    technicalSignals: makeCleanSignals(),
    deepDiagnostics: makeCleanDeep(),
  });

  for (const id of [
    'malware-defacement-signature',
    'malware-cryptominer',
    'malware-obfuscated-script',
    'malware-hidden-iframe',
    'malware-suspicious-redirect',
  ]) {
    const f = audit.findings.find((item) => item.id === id);
    assert.ok(f, `Expected malware finding ${id}`);
  }
  assert.equal(audit.malwareStatus, 'suspicious');
  assert.equal(audit.riskLevel, 'critical');
});

test('detects exposed private keys without echoing secret values and ignores public Firebase apiKey', () => {
  const publicFirebaseKey = ['AIza', 'SyDummyPublicFirebaseWebKey1234567890'].join('');
  const publicFirebaseHtml = `<!doctype html><html><body>
    <script>const firebaseConfig = { apiKey: "${publicFirebaseKey}", projectId: "demo" };</script>
  </body></html>`;
  const safeAudit = runPassiveSecurityAudit({
    url: 'https://cpns.juru.ai.id/',
    html: publicFirebaseHtml,
    technicalSignals: makeCleanSignals(),
    deepDiagnostics: makeCleanDeep(),
  });
  assert.equal(safeAudit.findings.some((f) => f.id === 'sec-exposed-client-secret'), false);

  const rawMidtrans = ['Mid-', 'server-', 'TESTKEYDONOTUSE123456'].join('');
  const rawAws = ['AKIA', '1234567890ABCDEF'].join('');
  const leakedHtml = `<!doctype html><html><body>
    <script>
      const m = "${rawMidtrans}";
      const a = "${rawAws}";
    </script>
  </body></html>`;
  const leakedAudit = runPassiveSecurityAudit({
    url: 'https://toko.example.com/',
    html: leakedHtml,
    technicalSignals: makeCleanSignals(),
    deepDiagnostics: makeCleanDeep(),
  });
  const secretFinding = leakedAudit.findings.find((f) => f.id === 'sec-exposed-client-secret');
  assert.ok(secretFinding);
  assert.equal(secretFinding.severity, 'Kritis');
  const serialized = JSON.stringify(leakedAudit);
  assert.equal(serialized.includes(rawMidtrans), false);
  assert.equal(serialized.includes(rawAws), false);
  assert.match(secretFinding.evidence, /Midtrans Server Key/);
});

test('detects weak CSP, permissive CORS, unhardened cookies, mixed content, insecure form, debug leak, EOL stack, and missing security.txt', () => {
  const html = `<!doctype html>
  <html>
    <head>
      <meta name="generator" content="WordPress 5.8.2">
      <script src="http://insecure.cdn.example/app.js?ver=1"></script>
      <script src="https://cdn.jsdelivr.net/npm/lib@1.0/dist/lib.min.js"></script>
    </head>
    <body>
      <p>Fatal error: Uncaught PDOException: SQLSTATE[28000] in /var/www/html/index.php on line 42</p>
      <form action="http://auth.contoh.go.id/login" method="post">
        <input type="password" name="pw">
      </form>
      <img src="http://media.contoh.go.id/banner.jpg">
    </body>
  </html>`;

  const signals = makeCleanSignals({
    headerValues: extractTechnicalHeaderValues({
      server: 'Apache/2.2.31 (Ubuntu)',
      'x-powered-by': 'PHP/7.4.33',
      'content-security-policy': "default-src 'self'; script-src 'self' 'unsafe-eval' 'unsafe-inline'",
      'access-control-allow-origin': '*',
      'access-control-allow-credentials': 'true',
      'strict-transport-security': 'max-age=3600',
      'referrer-policy': 'unsafe-url',
    }),
    securityHeaders: { hsts: true, xFrameOptions: false, xContentTypeOptions: false, csp: true },
  });

  const deep = makeCleanDeep({
    httpRedirectsToHttps: false,
    tls: {
      protocol: 'TLSv1.2',
      authorized: false,
      issuer: 'Self',
      validTo: '2025-01-01T00:00:00Z',
      daysRemaining: -5,
    },
    cookieHygiene: {
      count: 2,
      secureCount: 0,
      httpOnlyCount: 1,
      sameSiteCount: 0,
      allHardened: false,
    },
    securityTxt: { status: 404, present: false, hasContact: false },
  });

  const audit = runPassiveSecurityAudit({
    url: 'https://contoh.go.id/',
    html,
    technicalSignals: signals,
    deepDiagnostics: deep,
  });

  for (const id of [
    'sec-csp-weak',
    'sec-hsts-short',
    'sec-clickjacking-missing',
    'sec-nosniff-missing',
    'sec-referrer-weak',
    'sec-permissions-missing',
    'sec-security-txt-missing',
    'sec-cors-permissive',
    'sec-cookie-flags',
    'sec-http-no-redirect',
    'sec-tls-issue',
    'sec-mixed-content',
    'sec-insecure-form',
    'sec-debug-error-leak',
    'sec-server-version-leak',
    'sec-third-party-sri',
  ]) {
    assert.ok(audit.findings.some((f) => f.id === id), `Expected finding ${id}`);
  }
  assert.equal(audit.findings.find((f) => f.id === 'sec-csp-weak')?.severity, 'Tinggi');
  assert.equal(audit.findings.find((f) => f.id === 'sec-cors-permissive')?.severity, 'Tinggi');
  assert.equal(audit.findings.find((f) => f.id === 'sec-server-version-leak')?.severity, 'Sedang');
  assert.ok(audit.detectedStack.some((s) => s.includes('PHP/7.4.33')));

  const inlineCspAudit = runPassiveSecurityAudit({
    url: 'https://contoh.go.id/',
    html: '<!doctype html><html><body></body></html>',
    technicalSignals: makeCleanSignals({
      headerValues: extractTechnicalHeaderValues({
        ...baseHeaders,
        'content-security-policy': "default-src 'self'; script-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'self'",
      }),
    }),
    deepDiagnostics: makeCleanDeep(),
  });
  assert.equal(inlineCspAudit.findings.find((f) => f.id === 'sec-csp-weak')?.severity, 'Sedang');
});

test('WAF-restricted probe marks HTML as not_inspected and still audits response headers', () => {
  const audit = runPassiveSecurityAudit({
    url: 'https://dilindungi.go.id/',
    html: undefined,
    technicalSignals: {
      httpsValid: true,
      statusCode: 403,
      title: 'Just a moment...',
      hasViewportMeta: false,
      responseTimeMs: 90,
      securityHeaders: { hsts: false, xFrameOptions: false, xContentTypeOptions: false, csp: false },
      headerValues: extractTechnicalHeaderValues({ server: 'cloudflare' }),
      wafProtection: {
        detected: true,
        provider: 'Cloudflare WAF',
        blockedProbe: true,
        bonusPoints: 20,
        reason: 'Blocked automated probe.',
      },
    },
  });

  assert.equal(audit.inspectedHtml, false);
  assert.equal(audit.wafRestricted, true);
  assert.equal(audit.malwareStatus, 'not_inspected');
  assert.ok(audit.findings.some((f) => f.id === 'sec-csp-missing'));
  assert.equal(audit.findings.some((f) => f.id === 'sec-server-version-leak'), false);
});

test('parseSecurityTxt validates RFC 9116 Contact line and rejects HTML error pages', () => {
  assert.deepEqual(
    parseSecurityTxt('Contact: mailto:security@example.go.id\nExpires: 2027-01-01T00:00:00Z', 200),
    { status: 200, present: true, hasContact: true },
  );
  assert.deepEqual(parseSecurityTxt('<!doctype html><html><body>Not Found</body></html>', 200), {
    status: 200,
    present: false,
    hasContact: false,
  });
  assert.deepEqual(parseSecurityTxt('Policy: https://example.com/policy', 200), {
    status: 200,
    present: false,
    hasContact: false,
  });
});

test('worst-case measured report with ALL passive findings passes canonicalReportJson, validateAuditReport, and SQLite auditStore round-trip', () => {
  const worstSyntheticKey = ['Mid-', 'server-', 'TESTKEYDONOTUSE987654'].join('');
  const worstHtml = `<!doctype html>
  <html>
    <head>
      <title>Hacked By Anon</title>
      <meta name="generator" content="WordPress 5.2">
      <meta http-equiv="refresh" content="0;url=https://slot-redirect.example/play?ref=1">
      <script src="https://bad.example/coinhive.min.js"></script>
      <script src="http://legacy.example/script.js?v=2"></script>
      <script src="https://cdn.example/lib.js"></script>
    </head>
    <body>
      <div style="display:none"><a href="https://bandar.example/slot">Slot Gacor Maxwin RTP Live</a></div>
      <iframe src="https://hidden-drop.example/frame" width="0" height="0"></iframe>
      <script>
        eval(atob("YWxlcnQoMSk="));
        const key = "${worstSyntheticKey}";
      </script>
      <p>Fatal error: Uncaught Error: Call to undefined in /var/www/app.php on line 12</p>
      <form action="http://submit.example/login"><input type="password" name="pw"></form>
    </body>
  </html>`;

  const ps: PageSpeedMetrics = {
    performanceScore: 70,
    accessibilityScore: 80,
    bestPracticesScore: 85,
    seoScore: 75,
    lcp: '2.8 s',
    fcp: '1.5 s',
    cls: '0.05',
    tbt: '150 ms',
    speedIndex: '3.1 s',
    lcpMs: 2800,
    fcpMs: 1500,
    clsNum: 0.05,
    tbtMs: 150,
    source: 'pagespeed',
    requestedUrl: 'https://worst.example.org/',
    finalUrl: 'https://worst.example.org/',
  };

  const signals: TechnicalSignals = {
    httpsValid: true,
    statusCode: 200,
    title: 'Hacked By Anon',
    hasViewportMeta: false,
    responseTimeMs: 220,
    securityHeaders: { hsts: false, xFrameOptions: false, xContentTypeOptions: false, csp: true },
    headerValues: extractTechnicalHeaderValues({
      server: 'Apache/2.2.15',
      'x-powered-by': 'PHP/7.4.33',
      'content-security-policy': "default-src 'self'; script-src 'self' 'unsafe-eval' http:",
      'access-control-allow-origin': '*',
      'access-control-allow-credentials': 'true',
      'referrer-policy': 'unsafe-url',
    }),
  };

  const report = buildMeasuredReport({
    url: 'https://worst.example.org/',
    category: 'umum',
    strategy: 'MOBILE',
    html: worstHtml,
    pageSpeed: ps,
    technicalSignals: signals,
    deepDiagnostics: makeCleanDeep({
      httpRedirectsToHttps: false,
      tls: {
        protocol: 'TLSv1.2',
        authorized: false,
        issuer: 'Untrusted',
        validTo: '2025-01-01T00:00:00Z',
        daysRemaining: -10,
      },
      cookieHygiene: {
        count: 1,
        secureCount: 0,
        httpOnlyCount: 0,
        sameSiteCount: 0,
        allHardened: false,
      },
      securityTxt: { status: 404, present: false, hasContact: false },
    }),
  });

  assert.ok(report.securityAudit);
  assert.ok(report.securityAudit.findings.length >= 10);
  const canonical = canonicalReportJson(report, 512 * 1024);
  const parsed = JSON.parse(canonical);
  validateAuditReport(parsed);

  const dbPath = join(mkdtempSync(join(TEST_ROOT, 'sec-audit-')), 'audits.sqlite');
  const store = createAuditStore(dbPath);
  try {
    const res = store.save(report);
    assert.equal(res.status, 'saved');
    const loaded = store.get(report.id);
    assert.deepEqual(loaded?.securityAudit, report.securityAudit);
  } finally {
    store.close();
  }
});
