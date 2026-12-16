import test from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { LocaleProvider } from '../i18n';
import type { PassiveSecurityAudit } from '../types/audit';
import { SecurityAuditCard } from './SecurityAuditCard';

const cleanAudit: PassiveSecurityAudit = {
  version: 'passive-sec-v1',
  mode: 'passive',
  inspectedHtml: true,
  wafRestricted: false,
  riskLevel: 'safe',
  malwareStatus: 'clean_passive',
  counts: { critical: 0, high: 0, medium: 0, low: 0, info: 0 },
  detectedStack: ['Cloudflare'],
  findings: [],
  nextStepsSummary: 'Tidak ditemukan indikator malware maupun kelemahan pasif serius.',
  nextStepsSummaryEn: 'No malware indicators or significant passive weaknesses were detected.',
  disclaimer: 'Audit keamanan pasif non-intrusif satu halaman.',
  disclaimerEn: 'Non-intrusive single-page passive security audit.',
};

const criticalAudit: PassiveSecurityAudit = {
  version: 'passive-sec-v1',
  mode: 'passive',
  inspectedHtml: true,
  wafRestricted: false,
  riskLevel: 'critical',
  malwareStatus: 'suspicious',
  counts: { critical: 1, high: 1, medium: 1, low: 0, info: 0 },
  detectedStack: ['Nginx/1.18.0', 'PHP/7.4.33'],
  findings: [
    {
      id: 'malware-gambling-seo-spam',
      category: 'malware',
      severity: 'Kritis',
      priorityBucket: 'immediate',
      title: 'Indikasi sisipan konten spam <script>test</script>',
      titleEn: 'Suspected hidden gambling SEO spam injection',
      evidence: 'Terdeteksi frasa slot gacor maxwin tersembunyi.',
      evidenceEn: 'Detected hidden slot gacor maxwin phrases.',
      impact: 'Domain berisiko diblokir Google Safe Browsing.',
      impactEn: 'Domain risks Google Safe Browsing blocklists.',
      remediation: 'Bersihkan file tema dan rotasi seluruh kredensial.',
      remediationEn: 'Clean theme files and rotate all credentials.',
      verification: 'Cek ulang source HTML halaman utama.',
      verificationEn: 'Re-check homepage raw HTML source.',
      standardRef: 'OWASP A03',
    },
    {
      id: 'sec-csp-weak',
      category: 'headers',
      severity: 'Tinggi',
      priorityBucket: 'immediate',
      title: 'Kebijakan CSP terlalu longgar',
      titleEn: 'Overly permissive CSP script policy',
      evidence: 'script-src memuat unsafe-eval.',
      evidenceEn: 'script-src allows unsafe-eval.',
      impact: 'Melemahkan proteksi XSS.',
      impactEn: 'Weakens XSS defense.',
      remediation: 'Hapus unsafe-eval dari header CSP.',
      remediationEn: 'Remove unsafe-eval from CSP.',
      verification: 'Uji response header di DevTools.',
      verificationEn: 'Inspect response headers in DevTools.',
      configSnippet: "add_header Content-Security-Policy \"default-src 'self'\" always;",
      standardRef: 'OWASP CSP',
    },
    {
      id: 'sec-hsts-missing',
      category: 'headers',
      severity: 'Sedang',
      priorityBucket: 'short_term',
      title: 'Header HSTS belum aktif',
      titleEn: 'HSTS header is missing',
      evidence: 'Strict-Transport-Security tidak ditemukan.',
      evidenceEn: 'Strict-Transport-Security missing.',
      impact: 'Rentan downgrade HTTP.',
      impactEn: 'Susceptible to HTTP downgrade.',
      remediation: 'Aktifkan HSTS bertahap.',
      remediationEn: 'Enable HSTS gradually.',
      verification: 'Cek header via curl.',
      verificationEn: 'Check headers via curl.',
      standardRef: 'RFC 6797',
    },
  ],
  nextStepsSummary: 'Tindakan darurat hari ini: tangani segera temuan Kritis.',
  nextStepsSummaryEn: 'Urgent action today: resolve Critical findings immediately.',
  disclaimer: 'Audit keamanan pasif non-intrusif satu halaman.',
  disclaimerEn: 'Non-intrusive single-page passive security audit.',
};

test('SecurityAuditCard renders clean passive state and WAF-restricted state accurately', () => {
  const cleanHtml = renderToStaticMarkup(
    <LocaleProvider>
      <SecurityAuditCard domain="contoh.go.id" audit={cleanAudit} />
    </LocaleProvider>,
  );
  assert.match(cleanHtml, /Audit Keamanan Pasif &amp; Indikator Malware/);
  assert.match(cleanHtml, /Indikator Malware: Bersih \(Pasif\)/);
  assert.match(cleanHtml, /Tidak ditemukan temuan keamanan pasif maupun indikator malware/);

  const wafHtml = renderToStaticMarkup(
    <LocaleProvider>
      <SecurityAuditCard
        domain="waf.go.id"
        audit={{ ...cleanAudit, inspectedHtml: false, wafRestricted: true, malwareStatus: 'not_inspected' }}
      />
    </LocaleProvider>,
  );
  assert.match(wafHtml, /Isi HTML Tidak Dipindai/);
  assert.match(wafHtml, /Firewall\/WAF aktif membatasi pengunduhan HTML penuh/);
});

test('SecurityAuditCard renders critical malware alert, auto-expands Critical/High findings, escapes HTML, and renders config snippets', () => {
  const html = renderToStaticMarkup(
    <LocaleProvider>
      <SecurityAuditCard domain="terinfeksi.go.id" audit={criticalAudit} />
    </LocaleProvider>,
  );
  assert.match(html, /Darurat \/ Kritis/);
  assert.match(html, /Indikator Malware: Terdeteksi/);
  assert.match(html, /Nginx\/1\.18\.0/);
  assert.match(html, /PHP\/7\.4\.33/);
  assert.match(html, /data-finding-id="malware-gambling-seo-spam"[^>]*data-severity="Kritis"/);
  assert.match(html, /aria-expanded="true"[^>]*>[\s\S]*?Indikasi sisipan konten spam/);
  assert.match(html, /&lt;script&gt;test&lt;\/script&gt;/);
  assert.doesNotMatch(html, /<script>test<\/script>/);
  assert.match(html, /add_header Content-Security-Policy/);
  assert.match(html, /Salin konfigurasi/);
  assert.match(html, /aria-expanded="false"[^>]*>[\s\S]*?Header HSTS belum aktif/);
});
