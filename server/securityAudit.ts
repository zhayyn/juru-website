import type {
  DeepDiagnostics,
  PassiveSecurityAudit,
  SecurityAuditFinding,
  SecurityPriorityBucket,
  SecurityRiskLevel,
  SecuritySeverity,
  TechnicalSignals,
} from '../src/types/audit.ts';

export interface PassiveSecurityAuditInput {
  url: string;
  html?: string;
  technicalSignals: TechnicalSignals;
  deepDiagnostics?: DeepDiagnostics;
}

const MAX_HTML_INSPECT_CHARS = 512 * 1024;
const MAX_FINDINGS = 20;

const SEVERITY_ORDER: Record<SecuritySeverity, number> = {
  Kritis: 0,
  Tinggi: 1,
  Sedang: 2,
  Rendah: 3,
  Info: 4,
};

const MULTI_PART_TLDS = new Set([
  'go.id',
  'ac.id',
  'co.id',
  'or.id',
  'sch.id',
  'web.id',
  'my.id',
  'net.id',
  'mil.id',
  'co.uk',
  'org.uk',
  'gov.uk',
  'com.au',
  'gov.au',
]);

const GAMBLING_SEO_SPAM_PHRASES: readonly string[] = [
  'slot gacor',
  'situs slot',
  'daftar slot',
  'link gacor',
  'maxwin',
  'rtp live',
  'rtp slot',
  'bocoran rtp',
  'slot88',
  'slot777',
  'gacor88',
  'bandar togel',
  'agen togel',
  'togel online',
  'situs togel',
  'pragmatic play',
  'sbobet',
  'deposit pulsa tanpa potongan',
  'scatter hitam',
  'zeus gacor',
  'mahjong ways',
  'judi slot online',
  'link alternatif slot',
  'bonus new member 100',
];

const DEFACEMENT_PATTERNS: ReadonlyArray<{ label: string; re: RegExp }> = [
  { label: 'hacked by', re: /\bhacked\s+by\b/i },
  { label: 'defaced by', re: /\bdefaced\s+by\b/i },
  { label: 'owned by', re: /\bowned\s+by\b/i },
  { label: 'pwned by', re: /\bpwned\s+by\b/i },
  { label: 'indonesian defacer', re: /\bindonesian\s+defacer\b/i },
  { label: 'cyber army was here', re: /\bcyber\s+army\s+was\s+here\b/i },
  { label: 'greetz to all', re: /\bgreetz\s+to\s+all\b/i },
];

const CRYPTOMINER_INDICATORS: ReadonlyArray<{ label: string; re: RegExp }> = [
  { label: 'coinhive.min.js', re: /\bcoinhive\.min\.js\b/i },
  { label: 'coin-hive.com', re: /\bcoin-hive\.com\b/i },
  { label: 'authedmine.com', re: /\bauthedmine\.com\b/i },
  { label: 'cryptoloot.pro', re: /\bcryptoloot\.pro\b/i },
  { label: 'webminepool.com', re: /\bwebminepool\.com\b/i },
  { label: 'minero.cc', re: /\bminero\.cc\b/i },
  { label: 'CoinHive.Anonymous', re: /\bCoinHive\.Anonymous\b/ },
  { label: 'CryptoLoot.Anonymous', re: /\bCryptoLoot\.Anonymous\b/ },
];

const SAFE_IFRAME_HOSTS: readonly string[] = [
  'googletagmanager.com',
  'google.com',
  'gstatic.com',
  'doubleclick.net',
  'googlesyndication.com',
  'googleadservices.com',
  'facebook.com',
  'youtube.com',
  'youtube-nocookie.com',
  'vimeo.com',
  'cloudflare.com',
  'hcaptcha.com',
  'recaptcha.net',
  'clarity.ms',
  'hotjar.com',
  'tawk.to',
  'crisp.chat',
  'intercom.io',
  'hubspot.com',
  'calendly.com',
];

const XML_NAMESPACE_HOSTS = new Set([
  'www.w3.org',
  'w3.org',
  'schema.org',
  'purl.org',
  'xmlns.com',
  'www.opengis.net',
  'opengis.net',
  'ogp.me',
  'rdfs.org',
]);

const SECRET_SIGNATURES: ReadonlyArray<{ label: string; re: RegExp }> = [
  { label: 'PEM Private Key', re: /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----/ },
  { label: 'AWS Access Key ID (AKIA...)', re: /\bAKIA[0-9A-Z]{16}\b/ },
  {
    label: 'GitHub Personal/OAuth Token',
    re: /\b(?:ghp|gho|ghu|ghs)_[A-Za-z0-9]{20,}\b|\bgithub_pat_[A-Za-z0-9_]{20,}\b/,
  },
  { label: 'Stripe Live Secret Key', re: /\bsk_live_[0-9a-zA-Z]{16,}\b/ },
  { label: 'Midtrans Server Key', re: /\bMid-server-[A-Za-z0-9_-]{12,}\b/ },
  { label: 'Slack API Token', re: /\bxox[baprs]-[0-9A-Za-z-]{10,}\b/ },
  {
    label: 'Database URI with Embedded Credentials',
    re: /\b(?:postgres|postgresql|mysql|mongodb(?:\+srv)?|redis):\/\/[^:\s"'<>@]+:[^@\s"'<>]+@[^\s"'<>]+/i,
  },
];

const DEBUG_ERROR_PATTERNS: ReadonlyArray<{ label: string; re: RegExp }> = [
  { label: 'PHP Fatal error trace', re: /\bFatal error\s*:[^<\n]{0,160}\bon line\s+\d+\b/i },
  { label: 'MySQLi connection warning', re: /\bWarning\s*:\s*mysqli_connect\s*\(/i },
  { label: 'SQLSTATE database exception', re: /\bSQLSTATE\[[0-9A-Z]{5}\]/i },
  { label: 'PDOException trace', re: /\bPDOException\s*:/ },
  { label: 'Framework Whoops debug screen', re: /Whoops!\s+There was an error\./i },
  { label: 'Server file-system stack trace', re: /\bStack trace:\s*#0\s+\//i },
  { label: 'PHP Uncaught Error', re: /\bUncaught Error:\s*Call to undefined\b/i },
];

/** Ensure every string emitted by the passive audit clears canonicalReportJson rules safely. */
function sanitizeAuditText(value: string, max = 520): string {
  const cleaned = value
    .replace(/[<>]/g, ' ')
    .replace(/https?:\/\//gi, '')
    .replace(/\b(?:Bearer|Basic)\s+\S+/gi, '[redacted-auth]')
    .replace(/\b(password|api[_-]?key|access[_-]?token|secret)\s*([:=])\s*\S+/gi, '$1 [redacted]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
  return cleaned;
}

function sanitizeSnippet(value: string, max = 650): string {
  return value
    .replace(/[<>]/g, '')
    .replace(/https?:\/\//gi, '')
    .replace(/\b(?:Bearer|Basic)\s+\S+/gi, '[redacted-auth]')
    .replace(/\b(password|api[_-]?key|access[_-]?token|secret)\s*([:=])\s*\S+/gi, '$1 [redacted]')
    .trim()
    .slice(0, max);
}

function formatHostPath(rawUrl: string, baseUrl: string): string {
  try {
    const u = new URL(rawUrl, baseUrl);
    const host = u.hostname.toLowerCase();
    const path = u.pathname && u.pathname !== '/' ? u.pathname : '';
    return sanitizeAuditText(`${host}${path}`, 110);
  } catch {
    return sanitizeAuditText(rawUrl, 110);
  }
}

function getHostname(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname.toLowerCase().replace(/\.$/, '');
  } catch {
    return '';
  }
}

function getRegistrableRoot(hostname: string): string {
  const clean = hostname.toLowerCase().replace(/^www\./, '').replace(/\.$/, '');
  const parts = clean.split('.').filter(Boolean);
  if (parts.length <= 2) return clean;
  const lastTwo = `${parts[parts.length - 2]}.${parts[parts.length - 1]}`;
  if (MULTI_PART_TLDS.has(lastTwo) && parts.length >= 3) {
    return `${parts[parts.length - 3]}.${lastTwo}`;
  }
  return lastTwo;
}

function isSameRegistrableDomain(hostA: string, hostB: string): boolean {
  if (!hostA || !hostB) return false;
  const cleanA = hostA.toLowerCase().replace(/^www\./, '');
  const cleanB = hostB.toLowerCase().replace(/^www\./, '');
  if (cleanA === cleanB) return true;
  return getRegistrableRoot(cleanA) === getRegistrableRoot(cleanB);
}

function isAllowedIframeHost(hostname: string): boolean {
  const clean = hostname.toLowerCase().replace(/\.$/, '');
  return SAFE_IFRAME_HOSTS.some((allowed) => clean === allowed || clean.endsWith(`.${allowed}`));
}

function extractAttr(tag: string, attrName: string): string {
  const re = new RegExp(`\\b${attrName}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i');
  const m = tag.match(re);
  return (m?.[1] ?? m?.[2] ?? m?.[3] ?? '').trim();
}

function stripTagsToText(htmlFragment: string): string {
  return htmlFragment
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractInlineScripts(html: string): Array<{ raw: string; type: string }> {
  const blocks: Array<{ raw: string; type: string }> = [];
  const lower = html.toLowerCase();
  let cursor = 0;
  while (cursor < html.length && blocks.length < 150) {
    const start = lower.indexOf('<script', cursor);
    if (start === -1) break;
    const gt = html.indexOf('>', start);
    if (gt === -1) break;
    const openTag = html.slice(start, gt + 1);
    const end = lower.indexOf('</script', gt + 1);
    if (end === -1) break;
    const type = extractAttr(openTag, 'type').toLowerCase();
    const hasSrc = /\bsrc\s*=/i.test(openTag);
    if (!hasSrc && !type.includes('ld+json')) {
      const body = html.slice(gt + 1, end);
      if (body.trim()) {
        blocks.push({ raw: body, type });
      }
    }
    cursor = end + 9;
  }
  return blocks;
}

function parseCspDirectives(cspRaw: string): Map<string, string> {
  const map = new Map<string, string>();
  for (const part of cspRaw.split(';')) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const firstSpace = trimmed.search(/\s/);
    if (firstSpace === -1) {
      map.set(trimmed.toLowerCase(), '');
    } else {
      const name = trimmed.slice(0, firstSpace).trim().toLowerCase();
      const val = trimmed.slice(firstSpace + 1).trim();
      if (!map.has(name)) {
        map.set(name, val);
      }
    }
  }
  return map;
}

function extractMetaGenerators(html: string): string[] {
  const out: string[] = [];
  for (const match of html.matchAll(/<meta\b[^>]*>/gi)) {
    const tag = match[0];
    const name = extractAttr(tag, 'name').toLowerCase();
    if (name !== 'generator') continue;
    const content = sanitizeAuditText(extractAttr(tag, 'content'), 100);
    if (content && !out.includes(content)) {
      out.push(content);
    }
  }
  return out;
}

function findMatchingSpamPhrases(normalizedText: string): string[] {
  const matched: string[] = [];
  for (const phrase of GAMBLING_SEO_SPAM_PHRASES) {
    const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
    const re = new RegExp(`\\b${escaped}\\b`, 'i');
    if (re.test(normalizedText)) {
      matched.push(phrase);
    }
  }
  return matched;
}

function isHiddenStyle(style: string): boolean {
  return (
    /display\s*:\s*none/i.test(style) ||
    /visibility\s*:\s*hidden/i.test(style) ||
    /opacity\s*:\s*0(?:\.0+)?\s*(?:;|$)/i.test(style) ||
    /font-size\s*:\s*0(?:px|em|rem)?\b/i.test(style) ||
    /height\s*:\s*0(?:px)?\b/i.test(style) ||
    /text-indent\s*:\s*-\d{3,}/i.test(style) ||
    /left\s*:\s*-\d{3,}/i.test(style)
  );
}

function isEolTech(value: string): boolean {
  return (
    /\bphp\/(?:5\.|7\.|8\.0\b)/i.test(value) ||
    /\bapache\/(?:1\.|2\.0|2\.2)/i.test(value) ||
    /\bmicrosoft-iis\/[678](?:\.\d+)?\b/i.test(value) ||
    /\bwordpress\s+(?:[1-5]\.|6\.0\b)/i.test(value) ||
    /\bjoomla!?\s+[1-3]\./i.test(value) ||
    /\bdrupal\s+[6-8]\b/i.test(value)
  );
}

function hasExplicitVersion(value: string): boolean {
  return (
    /\b(?:php|apache|nginx|microsoft-iis|iis|litespeed|openresty|caddy|wordpress|joomla|drupal|laravel|express|asp\.net|tomcat|jetty)[/\s:_-]*v?\d+(?:\.\d+)*/i.test(
      value,
    ) || /[a-z0-9._-]+\/\d+(?:\.\d+)*/i.test(value)
  );
}

export function runPassiveSecurityAudit(input: PassiveSecurityAuditInput): PassiveSecurityAudit {
  const ts = input.technicalSignals;
  const hv = ts.headerValues ?? {};
  const deep = input.deepDiagnostics;
  const wafRestricted = Boolean(ts.wafProtection?.blockedProbe);
  const statusOk = ts.statusCode !== null && ts.statusCode >= 200 && ts.statusCode < 300;
  const rawHtml =
    !wafRestricted && statusOk && typeof input.html === 'string' && input.html.trim().length > 0
      ? input.html.slice(0, MAX_HTML_INSPECT_CHARS)
      : '';
  const inspectedHtml = rawHtml.length > 0;
  const pageHost = getHostname(input.url);
  const isHttps = input.url.startsWith('https://') && ts.httpsValid === true;
  const observed = ts.statusCode !== null || Boolean(ts.wafProtection?.detected);

  const findings: SecurityAuditFinding[] = [];
  const addedIds = new Set<string>();
  const addFinding = (finding: SecurityAuditFinding) => {
    if (addedIds.has(finding.id)) return;
    addedIds.add(finding.id);
    findings.push({
      ...finding,
      title: sanitizeAuditText(finding.title, 180),
      titleEn: sanitizeAuditText(finding.titleEn, 180),
      evidence: sanitizeAuditText(finding.evidence, 420),
      evidenceEn: sanitizeAuditText(finding.evidenceEn, 420),
      impact: sanitizeAuditText(finding.impact, 420),
      impactEn: sanitizeAuditText(finding.impactEn, 420),
      remediation: sanitizeAuditText(finding.remediation, 520),
      remediationEn: sanitizeAuditText(finding.remediationEn, 520),
      verification: sanitizeAuditText(finding.verification, 420),
      verificationEn: sanitizeAuditText(finding.verificationEn, 420),
      ...(finding.configSnippet ? { configSnippet: sanitizeSnippet(finding.configSnippet) } : {}),
      standardRef: sanitizeAuditText(finding.standardRef, 80),
    });
  };

  // Stack fingerprint collection (headers + optional HTML meta generator)
  const detectedStack: string[] = [];
  const pushStack = (label: string) => {
    const clean = sanitizeAuditText(label, 80);
    if (clean && !detectedStack.includes(clean) && detectedStack.length < 6) {
      detectedStack.push(clean);
    }
  };
  if (hv.server) pushStack(hv.server);
  if (hv.xPoweredBy) pushStack(hv.xPoweredBy);
  if (hv.xGenerator) pushStack(hv.xGenerator);

  const metaGenerators = inspectedHtml ? extractMetaGenerators(rawHtml) : [];
  for (const gen of metaGenerators) pushStack(gen);

  const inlineScripts = inspectedHtml ? extractInlineScripts(rawHtml) : [];

  // ── 1. MALWARE & INJECTION INDICATORS (HTML passive) ─────────────────────────────
  if (inspectedHtml) {
    // 1a. Gambling / Slot SEO Spam injection
    const fullVisibleText = stripTagsToText(rawHtml);
    const fullMatches = findMatchingSpamPhrases(fullVisibleText);

    const cloakedMatches = new Set<string>();
    for (const match of rawHtml.matchAll(/<(div|span|p|section|aside|marquee|ul|ol|nav|footer|a)\b[^>]*>/gi)) {
      const tag = match[0];
      const style = extractAttr(tag, 'style');
      const hasHiddenAttr = /\bhidden\b/i.test(tag);
      if (!hasHiddenAttr && (!style || !isHiddenStyle(style))) continue;
      const startIdx = (match.index ?? 0) + tag.length;
      const slice = rawHtml.slice(startIdx, startIdx + 4000);
      const textSlice = stripTagsToText(slice);
      for (const phrase of findMatchingSpamPhrases(textSlice)) {
        cloakedMatches.add(phrase);
      }
    }

    const externalSpamHosts = new Set<string>();
    const externalSpamPhrases = new Set<string>();
    for (const match of rawHtml.matchAll(/<a\b[^>]*>([\s\S]{0,400}?)<\/a>/gi)) {
      const href = extractAttr(match[0], 'href');
      if (!href || /^(?:#|javascript:|mailto:|tel:)/i.test(href)) continue;
      let targetHost = '';
      let targetPath = '';
      try {
        const resolved = new URL(href, input.url);
        if (!['http:', 'https:'].includes(resolved.protocol)) continue;
        targetHost = resolved.hostname.toLowerCase();
        targetPath = `${resolved.hostname} ${resolved.pathname}`.replace(/[-_]+/g, ' ');
      } catch {
        continue;
      }
      if (!targetHost || isSameRegistrableDomain(targetHost, pageHost)) continue;
      const anchorText = stripTagsToText(match[1] ?? '');
      const combined = `${anchorText} ${targetPath}`;
      const hits = findMatchingSpamPhrases(combined);
      if (hits.length > 0) {
        externalSpamHosts.add(targetHost);
        for (const h of hits) externalSpamPhrases.add(h);
      }
    }

    const allSpamPhrases = Array.from(
      new Set([...fullMatches, ...cloakedMatches, ...externalSpamPhrases]),
    );
    const hasCloaked = cloakedMatches.size > 0;
    const hasExternalSpamLink = externalSpamPhrases.size > 0;
    if (hasCloaked || hasExternalSpamLink || allSpamPhrases.length >= 2) {
      const critical = hasCloaked || hasExternalSpamLink || allSpamPhrases.length >= 3;
      const samplePhrases = allSpamPhrases.slice(0, 3).join(', ');
      const extHosts = Array.from(externalSpamHosts).slice(0, 2).join(', ');
      addFinding({
        id: 'malware-gambling-seo-spam',
        category: 'malware',
        severity: critical ? 'Kritis' : 'Tinggi',
        priorityBucket: 'immediate',
        title: 'Indikasi sisipan konten spam / judi online (SEO Injection)',
        titleEn: 'Suspected hidden gambling or SEO spam injection',
        evidence: `Terdeteksi ${allSpamPhrases.length} frasa spam khas (${samplePhrases})${hasCloaked ? ' di dalam blok tersembunyi (CSS cloaking)' : ''}${extHosts ? ` dengan tautan keluar ke ${extHosts}` : ''}.`,
        evidenceEn: `Detected ${allSpamPhrases.length} spam compound phrases (${samplePhrases})${hasCloaked ? ' inside hidden/cloaked markup' : ''}${extHosts ? ` linking externally to ${extHosts}` : ''}.`,
        impact:
          'Situs berisiko telah disusupi skrip atau file backdoor, reputasi domain instansi tercemar di mesin pencari Google, dan berpotensi diblokir browser sebagai situs berbahaya.',
        impactEn:
          'The site may be compromised via an injected backdoor or template hack, harming search reputation and risking browser blocklists.',
        remediation:
          'Segera periksa file tema/plugin/index.php serta cronjob server untuk menemukan sisipan tautan tersembunyi, ganti seluruh kredensial panel hosting/CMS/DB, dan perbarui inti CMS beserta plugin ke versi aman.',
        remediationEn:
          'Immediately audit theme/template files, core index files, and scheduled tasks for injected markup, rotate all CMS/hosting/DB credentials, and update CMS core and plugins.',
        verification:
          'Lakukan view-source atau curl pada halaman utama setelah pembersihan, pastikan frasa spam dan tautan eksternal asing hilang seluruhnya, lalu pantau di Google Search Console Security Issues.',
        verificationEn:
          'Inspect raw page HTML via curl or view-source after cleanup to confirm all injected phrases and external spam links are removed, then check Google Search Console.',
        standardRef: 'OWASP A03 / Google Safe Browsing',
      });
    }

    // 1b. Defacement signature in title or h1/h2
    const headingChunks: string[] = [];
    if (ts.title) headingChunks.push(ts.title);
    for (const m of rawHtml.matchAll(/<(?:title|h1|h2)\b[^>]*>([\s\S]{0,500}?)<\/(?:title|h1|h2)>/gi)) {
      headingChunks.push(stripTagsToText(m[1] ?? ''));
    }
    const headingText = headingChunks.join(' ');
    const defaceHit = DEFACEMENT_PATTERNS.find((p) => p.re.test(headingText));
    if (defaceHit) {
      addFinding({
        id: 'malware-defacement-signature',
        category: 'malware',
        severity: 'Kritis',
        priorityBucket: 'immediate',
        title: 'Indikasi perubahan halaman utama (Defacement)',
        titleEn: 'Potential website defacement banner detected',
        evidence: `Judul atau heading utama halaman memuat frasa khas defacement ("${defaceHit.label}").`,
        evidenceEn: `The page title or primary heading contains a classic defacement signature ("${defaceHit.label}").`,
        impact:
          'Beranda situs kemungkinan besar telah diganti oleh pihak tidak berwenang sehingga layanan publik terhenti dan integritas situs terganggu.',
        impactEn:
          'The public homepage appears altered without authorization, disrupting public access and compromising site integrity.',
        remediation:
          'Nonaktifkan sementara akses publik ke halaman terdampak, pulihkan file dari backup bersih yang terverifikasi, audit log akses server/FTP/CMS, dan tutup celah unggah file atau akun lemah.',
        remediationEn:
          'Isolate the affected web root, restore files from a verified clean backup, audit server/CMS access logs, and patch the entry point.',
        verification:
          'Buka ulang halaman utama dan pastikan tampilan resmi situs pulih serta tidak ada file PHP/webshell asing di direktori web.',
        verificationEn:
          'Reload the homepage and confirm official site content is restored with no unauthorized scripts or webshells remaining on the server.',
        standardRef: 'OWASP A05 / Incident Response',
      });
    }

    // 1c. Browser Cryptominer signatures
    const minerSources: string[] = [];
    for (const m of rawHtml.matchAll(/<script\b[^>]*>/gi)) {
      const src = extractAttr(m[0], 'src');
      if (src) minerSources.push(src);
    }
    const minerHit = CRYPTOMINER_INDICATORS.find(
      (ind) =>
        minerSources.some((src) => ind.re.test(src)) ||
        inlineScripts.some((blk) => ind.re.test(blk.raw)),
    );
    if (minerHit) {
      addFinding({
        id: 'malware-cryptominer',
        category: 'malware',
        severity: 'Kritis',
        priorityBucket: 'immediate',
        title: 'Terdeteksi skrip penambang kripto di browser (Cryptojacking)',
        titleEn: 'Browser cryptominer script signature detected',
        evidence: `Ditemukan referensi penambang kripto (${minerHit.label}) pada skrip halaman.`,
        evidenceEn: `Detected a known browser cryptominer signature (${minerHit.label}) in page scripts.`,
        impact:
          'Skrip menambang aset kripto menggunakan CPU perangkat pengunjung tanpa izin, membuat browser lambat dan memicu peringatan antivirus.',
        impactEn:
          'The script silently consumes visitor CPU resources for unauthorized mining and triggers security software warnings.',
        remediation:
          'Hapus tag skrip atau blok JavaScript penambang dari template/plugin/database, lalu audit integritas seluruh plugin dan kredensial administrator.',
        remediationEn:
          'Remove the cryptominer script reference from templates, plugins, or database entries and audit administrator accounts and extensions.',
        verification:
          'Periksa tab Network dan source HTML untuk memastikan tidak ada skrip miner yang dimuat atau dieksekusi.',
        verificationEn:
          'Verify in DevTools Network and raw HTML that no cryptominer domain or script remains active.',
        standardRef: 'OWASP A08 / CWE-506',
      });
    }

    // 1d. Obfuscated inline scripts
    let obfuscationReason = '';
    for (const blk of inlineScripts) {
      if (/\beval\s*\(\s*atob\s*\(/i.test(blk.raw)) {
        obfuscationReason = 'eval(atob(...))';
        break;
      }
      if (/\bFunction\s*\(\s*atob\s*\(/i.test(blk.raw)) {
        obfuscationReason = 'Function(atob(...))';
        break;
      }
      if (/\bdocument\.write\s*\(\s*(?:unescape|atob)\s*\(/i.test(blk.raw)) {
        obfuscationReason = 'document.write(unescape/atob(...))';
        break;
      }
      if (/\bwindow\s*\[\s*['"]eval['"]\s*\]\s*\(/i.test(blk.raw)) {
        obfuscationReason = "window['eval'](...)";
        break;
      }
      const charCodeMatch = blk.raw.match(/\beval\s*\(\s*String\.fromCharCode\s*\(([^)]{0,600})\)/i);
      if (charCodeMatch && charCodeMatch[1].split(',').length >= 10) {
        obfuscationReason = 'eval(String.fromCharCode(...))';
        break;
      }
    }
    if (obfuscationReason) {
      addFinding({
        id: 'malware-obfuscated-script',
        category: 'malware',
        severity: 'Tinggi',
        priorityBucket: 'immediate',
        title: 'Skrip inline terobfuskasi mencurigakan terdeteksi',
        titleEn: 'Suspicious obfuscated inline script detected',
        evidence: `Ditemukan pola eksekusi skrip tersembunyi (${obfuscationReason}) di dalam blok script inline.`,
        evidenceEn: `Detected obfuscated dynamic execution pattern (${obfuscationReason}) inside an inline script block.`,
        impact:
          'Teknik encoding/obfuskasi semacam ini sering dipakai skrip injeksi untuk menyembunyikan redirect judi, pencuri formulir, atau muatan iklan liar.',
        impactEn:
          'Dynamic decoding patterns like this are commonly used by injected scripts to conceal unauthorized redirects or skimmers.',
        remediation:
          'Tinjau source HTML pada blok script terkait dan verifikasi apakah berasal dari plugin resmi atau injeksi database/tema. Hapus jika tidak dikenal dan terapkan Content-Security-Policy tanpa unsafe-eval.',
        remediationEn:
          'Inspect the inline script block in source HTML to confirm whether it comes from a trusted plugin or unauthorized injection, remove unknown code, and enforce CSP without unsafe-eval.',
        verification:
          'Periksa ulang source HTML dan pastikan tidak ada lagi blok eval/atob/fromCharCode yang mencurigakan.',
        verificationEn:
          'Re-inspect the HTML source and verify that suspicious dynamic script decoders are gone.',
        standardRef: 'OWASP A03 / CWE-95',
      });
    }

    // 1e. Hidden external iframe
    const suspiciousIframes: string[] = [];
    for (const m of rawHtml.matchAll(/<iframe\b[^>]*>/gi)) {
      const tag = m[0];
      const style = extractAttr(tag, 'style');
      const w = extractAttr(tag, 'width');
      const h = extractAttr(tag, 'height');
      const hidden =
        /\bhidden\b/i.test(tag) ||
        w === '0' ||
        h === '0' ||
        (style ? isHiddenStyle(style) : false);
      if (!hidden) continue;
      const src = extractAttr(tag, 'src');
      if (!src || /^(?:about:blank|javascript:)/i.test(src)) continue;
      try {
        const resolved = new URL(src, input.url);
        if (!['http:', 'https:'].includes(resolved.protocol)) continue;
        const host = resolved.hostname.toLowerCase();
        if (!isSameRegistrableDomain(host, pageHost) && !isAllowedIframeHost(host)) {
          suspiciousIframes.push(formatHostPath(resolved.href, input.url));
        }
      } catch {
        // ignore invalid iframe URL
      }
    }
    if (suspiciousIframes.length > 0) {
      addFinding({
        id: 'malware-hidden-iframe',
        category: 'malware',
        severity: 'Tinggi',
        priorityBucket: 'immediate',
        title: 'Iframe tersembunyi ke domain eksternal terdeteksi',
        titleEn: 'Hidden external iframe detected',
        evidence: `Ditemukan iframe berukuran nol atau tersembunyi yang memuat sumber luar: ${suspiciousIframes.slice(0, 3).join(', ')}.`,
        evidenceEn: `Detected a zero-size or CSS-hidden iframe loading external target: ${suspiciousIframes.slice(0, 3).join(', ')}.`,
        impact:
          'Iframe tersembunyi ke pihak ketiga yang tidak dikenal berisiko memuat skrip pelacak berbahaya, drive-by redirect, atau injeksi traffic spam.',
        impactEn:
          'Hidden third-party iframes can silently load malicious trackers, unauthorized redirects, or traffic-hijacking payloads.',
        remediation:
          'Periksa file template footer/header dan plugin yang menyisipkan tag iframe tersebut; hapus bila tidak sah, lalu batasi sumber iframe via header CSP frame-src.',
        remediationEn:
          'Audit footer/header templates and installed plugins to remove unauthorized hidden iframes, and restrict allowed frames with CSP frame-src.',
        verification:
          'Periksa DOM halaman dan pastikan tidak ada iframe tersembunyi ke domain luar yang tidak dikenal.',
        verificationEn:
          'Inspect page HTML and confirm all hidden third-party iframes are removed.',
        standardRef: 'OWASP A05 / CWE-829',
      });
    }

    // 1f. Suspicious external meta refresh redirect
    const suspiciousRedirects: string[] = [];
    for (const m of rawHtml.matchAll(/<meta\b[^>]*>/gi)) {
      const tag = m[0];
      const httpEquiv = extractAttr(tag, 'http-equiv').toLowerCase();
      if (httpEquiv !== 'refresh') continue;
      const content = extractAttr(tag, 'content');
      const delayMatch = content.match(/^\s*(\d+)\s*;/);
      const urlMatch = content.match(/;\s*url\s*=\s*['"]?([^'">\s]+)/i);
      if (!delayMatch || !urlMatch?.[1]) continue;
      const delay = Number(delayMatch[1]);
      if (!Number.isFinite(delay) || delay > 3) continue;
      try {
        const dest = new URL(urlMatch[1], input.url);
        if (!['http:', 'https:'].includes(dest.protocol)) continue;
        if (!isSameRegistrableDomain(dest.hostname, pageHost)) {
          suspiciousRedirects.push(formatHostPath(dest.href, input.url));
        }
      } catch {
        // ignore invalid redirect URL
      }
    }
    if (suspiciousRedirects.length > 0) {
      addFinding({
        id: 'malware-suspicious-redirect',
        category: 'malware',
        severity: 'Tinggi',
        priorityBucket: 'immediate',
        title: 'Pengalihan cepat meta-refresh ke domain eksternal',
        titleEn: 'Rapid meta-refresh redirect to external domain',
        evidence: `Ditemukan meta http-equiv refresh (jeda <= 3 detik) yang mengalihkan pengunjung ke domain berbeda: ${suspiciousRedirects.slice(0, 2).join(', ')}.`,
        evidenceEn: `Detected meta http-equiv refresh (<= 3s delay) redirecting visitors to an external domain: ${suspiciousRedirects.slice(0, 2).join(', ')}.`,
        impact:
          'Pengunjung situs berpotensi otomatis dilempar ke situs judi, phishing, atau halaman pihak ketiga tanpa persetujuan.',
        impactEn:
          'Visitors may be automatically bounced to unauthorized phishing, gambling, or third-party destinations.',
        remediation:
          'Periksa bagian head HTML serta konfigurasi indeks CMS/plugin keamanan; hapus tag meta refresh yang tidak resmi.',
        remediationEn:
          'Inspect the HTML head template and CMS plugins to remove any unauthorized meta-refresh redirect tags.',
        verification:
          'Buka halaman dengan curl -i dan pastikan tidak ada tag meta refresh menuju domain luar.',
        verificationEn:
          'Fetch the homepage source and verify no unauthorized external meta-refresh tag remains.',
        standardRef: 'OWASP A01 / CWE-601',
      });
    }

    // ── 2. EXPOSED SECRETS & DEBUG LEAKS (HTML passive) ────────────────────────────
    const matchedSecretLabels = SECRET_SIGNATURES.filter((sig) => sig.re.test(rawHtml)).map(
      (sig) => sig.label,
    );
    if (matchedSecretLabels.length > 0) {
      addFinding({
        id: 'sec-exposed-client-secret',
        category: 'info_leak',
        severity: 'Kritis',
        priorityBucket: 'immediate',
        title: 'Kredensial atau kunci privat terpapar di HTML/skrip publik',
        titleEn: 'Private credential or secret key exposed in public HTML/scripts',
        evidence: `Pola kredensial sensitif terdeteksi pada kode sumber halaman (nilai disensor demi keamanan): ${matchedSecretLabels.slice(0, 3).join(', ')}.`,
        evidenceEn: `Sensitive credential pattern matched in public page source (values redacted): ${matchedSecretLabels.slice(0, 3).join(', ')}.`,
        impact:
          'Siapa pun yang membuka source halaman dapat menyalahgunakan kunci privat tersebut untuk mengakses API, database, atau layanan pembayaran atas nama situs.',
        impactEn:
          'Anyone viewing page source can extract and abuse these private keys to access APIs, databases, or payment gateways.',
        remediation:
          'SEGERA cabut (revoke) dan ganti kunci/kredensial terdampak pada penyedia layanan terkait, lalu pindahkan seluruh kunci privat ke environment variable sisi server.',
        remediationEn:
          'IMMEDIATELY revoke and rotate all exposed keys with their respective providers and move private secrets strictly to server-side environment variables.',
        verification:
          'Setelah rotasi dan pembersihan kode, periksa ulang source HTML dan pastikan tidak ada lagi kunci privat atau string koneksi yang tercetak ke publik.',
        verificationEn:
          'Re-inspect the public HTML and inline scripts after rotation to ensure zero private keys or connection strings remain.',
        standardRef: 'OWASP A02 / CWE-798',
      });
    }

    const htmlNoScripts = rawHtml
      .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ');
    const matchedDebug = DEBUG_ERROR_PATTERNS.find((pat) => pat.re.test(htmlNoScripts));
    if (matchedDebug) {
      addFinding({
        id: 'sec-debug-error-leak',
        category: 'info_leak',
        severity: 'Sedang',
        priorityBucket: 'short_term',
        title: 'Pesan error teknis / stack trace aplikasi tampil di halaman publik',
        titleEn: 'Application error trace or debug details leaked in public HTML',
        evidence: `Terdeteksi jejak pesan galat aplikasi (${matchedDebug.label}) pada respons HTML publik.`,
        evidenceEn: `Detected raw application error output (${matchedDebug.label}) inside the public HTML response.`,
        impact:
          'Pesan error SQL/PHP/stack trace membocorkan struktur direktori server, nama tabel database, dan mempermudah penyerang memetakan celah aplikasi.',
        impactEn:
          'Raw SQL/PHP stack traces expose internal server paths and database details, aiding attackers in targeting flaws.',
        remediation:
          'Matikan mode debug pada produksi, catat error hanya ke file log internal server, dan tampilkan halaman kesalahan umum bagi pengguna.',
        remediationEn:
          'Disable production debug output, route errors exclusively to server-side log files, and display generic error pages to visitors.',
        verification:
          'Muat ulang halaman dan pastikan pesan Fatal error, SQLSTATE, atau stack trace tidak lagi tampil di browser.',
        verificationEn:
          'Reload the page and confirm no PHP warnings, SQLSTATE codes, or stack traces render in public output.',
        configSnippet:
          '# PHP (php.ini)\ndisplay_errors = Off\nlog_errors = On\n\n# Laravel (.env)\nAPP_DEBUG=false',
        standardRef: 'OWASP A05 / CWE-209',
      });
    }
  }

  // ── 2b. SERVER / CMS VERSION DISCLOSURE ──────────────────────────────────────────
  if (observed) {
    const leakedVersions: string[] = [];
    const eolMatches: string[] = [];
    const inspectTechToken = (sourceLabel: string, rawVal: string | undefined) => {
      if (!rawVal) return;
      if (!hasExplicitVersion(rawVal)) return;
      const entry = `${sourceLabel}: ${rawVal}`;
      leakedVersions.push(entry);
      if (isEolTech(rawVal)) {
        eolMatches.push(rawVal);
      }
    };
    inspectTechToken('Server', hv.server);
    inspectTechToken('X-Powered-By', hv.xPoweredBy);
    inspectTechToken('X-Generator', hv.xGenerator);
    for (const gen of metaGenerators) {
      inspectTechToken('Meta generator', gen);
    }

    if (leakedVersions.length > 0) {
      const hasEol = eolMatches.length > 0;
      addFinding({
        id: 'sec-server-version-leak',
        category: 'info_leak',
        severity: hasEol ? 'Sedang' : 'Rendah',
        priorityBucket: hasEol ? 'short_term' : 'hardening',
        title: hasEol
          ? 'Versi server/CMS usang (EOL) terekspos di respons publik'
          : 'Informasi versi server/teknologi terekspos di respons publik',
        titleEn: hasEol
          ? 'End-of-life (EOL) server or CMS version disclosed publicly'
          : 'Server or technology version banner exposed in public responses',
        evidence: `Terdeteksi penanda versi eksplisit: ${leakedVersions.slice(0, 3).join(' · ')}.`,
        evidenceEn: `Explicit version markers observed: ${leakedVersions.slice(0, 3).join(' · ')}.`,
        impact: hasEol
          ? 'Perangkat lunak berstatus End-of-Life tidak lagi menerima pembaruan keamanan resmi dan menjadi sasaran utama eksploitasi otomatis.'
          : 'Pengungkapan nomor versi memudahkan pemindaian otomatis mencocokkan CVE yang diketahui terhadap komponen server Anda.',
        impactEn: hasEol
          ? 'End-of-life software no longer receives official security patches and is heavily targeted by automated scanners.'
          : 'Disclosing exact version numbers helps automated scanners match known CVEs against your stack.',
        remediation: hasEol
          ? 'Jadwalkan pembaruan runtime PHP/web server/CMS ke versi LTS yang masih didukung, sekaligus sembunyikan banner versi dari header HTTP dan meta generator.'
          : 'Nonaktifkan penayangan nomor versi pada header Server/X-Powered-By serta hapus tag meta generator pada tema CMS.',
        remediationEn: hasEol
          ? 'Upgrade the runtime/CMS to a supported LTS release and suppress version strings in HTTP headers and meta tags.'
          : 'Suppress version numbers from Server/X-Powered-By headers and remove the CMS generator meta tag.',
        verification:
          'Periksa ulang response header lewat curl -I dan pastikan nomor versi rinci tidak lagi tampil.',
        verificationEn:
          'Inspect response headers using curl -I to confirm exact version numbers are no longer advertised.',
        configSnippet:
          '# Nginx\nserver_tokens off;\n\n# PHP (php.ini)\nexpose_php = Off\n\n# Apache (httpd.conf)\nServerTokens Prod\nServerSignature Off',
        standardRef: 'OWASP A05 / CWE-200',
      });
    }
  }

  // ── 3. SECURITY HEADERS & CSP POLICY QUALITY ───────────────────────────────────────
  if (observed) {
    const cspRaw = hv.csp;
    const cspRoRaw = hv.cspReportOnly;
    const hasCsp = Boolean(cspRaw || ts.securityHeaders.csp);

    if (!hasCsp && !cspRoRaw) {
      addFinding({
        id: 'sec-csp-missing',
        category: 'headers',
        severity: 'Sedang',
        priorityBucket: 'short_term',
        title: 'Header Content-Security-Policy (CSP) belum diterapkan',
        titleEn: 'Content-Security-Policy (CSP) header is missing',
        evidence: 'Header Content-Security-Policy tidak ditemukan pada respons dokumen utama.',
        evidenceEn: 'No Content-Security-Policy header was returned on the main document response.',
        impact:
          'Tanpa CSP, browser mengizinkan eksekusi skrip inline maupun skrip eksternal asing jika terjadi celah XSS atau injeksi template.',
        impactEn:
          'Without CSP, browsers execute injected inline or third-party scripts freely if an XSS or template flaw occurs.',
        remediation:
          'Mulai inventarisasi domain aset sah Anda dengan menerapkan Content-Security-Policy-Report-Only terlebih dahulu sebelum mengaktifkan CSP penuh.',
        remediationEn:
          'Inventory legitimate script/style origins by deploying Content-Security-Policy-Report-Only first before enforcing strict CSP.',
        verification:
          'Periksa header respons di DevTools Network dan pastikan tidak ada error pelanggaran CSP di Console saat halaman diuji.',
        verificationEn:
          'Inspect response headers in DevTools Network and verify pages function without CSP console violations.',
        configSnippet:
          "add_header Content-Security-Policy-Report-Only \"default-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'self'\" always;",
        standardRef: 'OWASP Secure Headers / MDN CSP',
      });
    } else if (!hasCsp && cspRoRaw) {
      addFinding({
        id: 'sec-csp-report-only',
        category: 'headers',
        severity: 'Rendah',
        priorityBucket: 'hardening',
        title: 'CSP masih berjalan dalam mode Report-Only (belum memblokir)',
        titleEn: 'CSP is running in Report-Only mode without active enforcement',
        evidence: 'Hanya header Content-Security-Policy-Report-Only yang aktif; pelanggaran skrip belum diblokir.',
        evidenceEn: 'Only Content-Security-Policy-Report-Only is set; unauthorized scripts are logged but not blocked.',
        impact:
          'Mode Report-Only berguna untuk pemantauan, namun belum memberikan perlindungan blokir nyata di browser pengguna.',
        impactEn:
          'Report-Only logs violations without actively blocking malicious script execution in visitor browsers.',
        remediation:
          'Tinjau log pelanggaran CSP dari staging/produksi, perbaiki aturan yang sah, lalu promosikan menjadi header Content-Security-Policy aktif.',
        remediationEn:
          'Review violation reports, refine allowed sources, and promote the policy to an enforced Content-Security-Policy header.',
        verification:
          'Pastikan header Content-Security-Policy aktif tampil pada respons HTTP 200 tanpa merusak fitur interaktif.',
        verificationEn:
          'Confirm enforced Content-Security-Policy appears in HTTP response headers with zero broken features.',
        standardRef: 'OWASP Secure Headers',
      });
    } else if (cspRaw) {
      const directives = parseCspDirectives(cspRaw);
      const effectiveScript = (
        directives.get('script-src') ??
        directives.get('default-src') ??
        ''
      ).toLowerCase();
      const hasNonceOrHash =
        /'nonce-[^']+'|'sha(?:256|384|512)-[^']+'/i.test(effectiveScript);
      const hasUnsafeEval = /(?:^|\s)'unsafe-eval'(?:\s|$)/i.test(effectiveScript);
      const hasWildcard = /(?:^|\s)\*(?:\s|$)/.test(effectiveScript);
      const hasHttpScheme = /(?:^|\s)http:(?:\s|$)/i.test(effectiveScript);
      const hasDataScheme = /(?:^|\s)data:(?:\s|$)/i.test(effectiveScript);
      const hasUnsafeInline =
        /(?:^|\s)'unsafe-inline'(?:\s|$)/i.test(effectiveScript) && !hasNonceOrHash;
      const objectSrc = (directives.get('object-src') ?? '').toLowerCase();
      const defaultSrc = (directives.get('default-src') ?? '').toLowerCase();
      const missingObjectNone = !objectSrc.includes("'none'") && !defaultSrc.includes("'none'");
      const missingBaseUri = !directives.has('base-uri');

      if (hasUnsafeEval || hasWildcard || hasHttpScheme || hasDataScheme) {
        const flags = [
          hasUnsafeEval ? "'unsafe-eval'" : null,
          hasWildcard ? 'wildcard *' : null,
          hasHttpScheme ? 'http:' : null,
          hasDataScheme ? 'data:' : null,
        ].filter(Boolean);
        addFinding({
          id: 'sec-csp-weak',
          category: 'headers',
          severity: 'Tinggi',
          priorityBucket: 'immediate',
          title: 'Kebijakan CSP terlalu longgar pada direktif skrip',
          titleEn: 'Content-Security-Policy allows overly permissive script sources',
          evidence: `Direktif efektif script-src memuat izin berisiko tinggi: ${flags.join(', ')}.`,
          evidenceEn: `Effective script-src directive includes high-risk tokens: ${flags.join(', ')}.`,
          impact:
            'Direktif seperti unsafe-eval, wildcard *, atau skema http:/data: memungkinkan eksekusi kode dinamis berbahaya dan melemahkan proteksi XSS.',
          impactEn:
            'Allowing unsafe-eval, wildcard *, or http:/data: schemes allows arbitrary script evaluation and bypasses XSS protection.',
          remediation:
            'Hapus unsafe-eval, wildcard *, dan skema http:/data: dari script-src; ganti dengan daftar origin spesifik atau nonce/hash per permintaan.',
          remediationEn:
            'Remove unsafe-eval, wildcard *, and http:/data: from script-src; restrict to explicit trusted origins or per-request nonces.',
          verification:
            'Periksa nilai header Content-Security-Policy setelah pembaruan dan uji fungsionalitas halaman di DevTools.',
          verificationEn:
            'Inspect updated Content-Security-Policy response headers and verify app behavior in DevTools.',
          configSnippet:
            "add_header Content-Security-Policy \"default-src 'self'; script-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'self'\" always;",
          standardRef: 'OWASP CSP Cheat Sheet',
        });
      } else if (hasUnsafeInline) {
        addFinding({
          id: 'sec-csp-weak',
          category: 'headers',
          severity: 'Sedang',
          priorityBucket: 'short_term',
          title: 'Kebijakan CSP masih mengizinkan unsafe-inline pada skrip',
          titleEn: 'Content-Security-Policy permits unsafe-inline scripts without nonce/hash',
          evidence:
            "Direktif script-src/default-src memuat 'unsafe-inline' tanpa pelindung 'nonce-...' atau 'sha256-...'.",
          evidenceEn:
            "Effective script-src permits 'unsafe-inline' without a cryptographic nonce or hash.",
          impact:
            'Jika terdapat celah injeksi HTML, penyerang tetap dapat mengeksekusi blok skrip inline secara langsung.',
          impactEn:
            'If an HTML injection flaw occurs, attackers can still execute inline script blocks directly.',
          remediation:
            'Pindahkan skrip inline ke file eksternal atau tambahkan atribut nonce/hash SHA-256 pada tag skrip sah lalu hapus unsafe-inline.',
          remediationEn:
            'Move inline scripts to static files or apply nonces/hashes to legitimate inline scripts, then drop unsafe-inline.',
          verification:
            'Pastikan header CSP tidak lagi memuat unsafe-inline pada script-src atau sudah memakai nonce dinamis.',
          verificationEn:
            'Verify script-src drops unsafe-inline or pairs it with per-response cryptographic nonces.',
          standardRef: 'OWASP CSP Cheat Sheet',
        });
      } else if (missingObjectNone || missingBaseUri) {
        const missingParts = [
          missingObjectNone ? "object-src 'none'" : null,
          missingBaseUri ? "base-uri 'self'" : null,
        ].filter(Boolean);
        addFinding({
          id: 'sec-csp-weak',
          category: 'headers',
          severity: 'Rendah',
          priorityBucket: 'hardening',
          title: 'Kebijakan CSP belum menutup direktif object-src / base-uri',
          titleEn: 'Content-Security-Policy omits object-src or base-uri directives',
          evidence: `CSP aktif belum menyertakan direktif pengaman tambahan: ${missingParts.join(' dan ')}.`,
          evidenceEn: `Active CSP does not explicitly declare: ${missingParts.join(' and ')}.`,
          impact:
            'Tanpa base-uri atau object-src none, celah injeksi parsial dapat membelokkan base URL relatif atau memuat plugin/objek usang.',
          impactEn:
            'Omitting base-uri or object-src none can allow relative-URL hijacking or legacy plugin object embedding.',
          remediation:
            "Tambahkan object-src 'none' dan base-uri 'self' ke kebijakan Content-Security-Policy Anda.",
          remediationEn:
            "Append object-src 'none' and base-uri 'self' to your Content-Security-Policy header.",
          verification:
            'Periksa header Content-Security-Policy dan pastikan kedua direktif tersebut tercantum.',
          verificationEn:
            'Inspect Content-Security-Policy response headers and confirm both directives are present.',
          standardRef: 'OWASP CSP Cheat Sheet',
        });
      }
    }

    // 3b. HSTS
    if (isHttps) {
      const hstsRaw = hv.hsts;
      const hasHsts = Boolean(hstsRaw || ts.securityHeaders.hsts);
      if (!hasHsts) {
        addFinding({
          id: 'sec-hsts-missing',
          category: 'headers',
          severity: 'Sedang',
          priorityBucket: 'short_term',
          title: 'Header Strict-Transport-Security (HSTS) belum aktif',
          titleEn: 'Strict-Transport-Security (HSTS) header is missing',
          evidence: 'Situs berjalan di HTTPS tetapi tidak mengirim header Strict-Transport-Security.',
          evidenceEn: 'Site serves over HTTPS without returning a Strict-Transport-Security header.',
          impact:
            'Pengguna yang mengetik alamat tanpa HTTPS pertama kali rentan terhadap serangan downgrade SSL stripping di jaringan publik.',
          impactEn:
            'First-time HTTP navigations remain vulnerable to SSL-stripping downgrade attacks on untrusted networks.',
          remediation:
            'Pastikan seluruh subdomain mendukung HTTPS, lalu aktifkan header HSTS bertahap dari max-age pendek menuju minimal 180 hari (15552000 detik).',
          remediationEn:
            'Confirm HTTPS works across required hostnames, then enable HSTS starting with a short max-age and raise to 15552000+ seconds.',
          verification:
            'Uji dengan curl -I pada URL HTTPS dan pastikan header strict-transport-security hadir.',
          verificationEn:
            'Run curl -I on the HTTPS URL and verify Strict-Transport-Security is returned.',
          configSnippet:
            'add_header Strict-Transport-Security "max-age=15552000" always;',
          standardRef: 'RFC 6797 / OWASP',
        });
      } else if (hstsRaw) {
        const m = hstsRaw.match(/max-age\s*=\s*(\d+)/i);
        const age = m ? Number(m[1]) : 0;
        if (age > 0 && age < 15552000) {
          addFinding({
            id: 'sec-hsts-short',
            category: 'headers',
            severity: 'Rendah',
            priorityBucket: 'hardening',
            title: 'Durasi HSTS (max-age) masih di bawah 180 hari',
            titleEn: 'HSTS max-age is shorter than 180 days',
            evidence: `Nilai header HSTS saat ini memiliki max-age=${age} detik (disarankan >= 15552000 detik).`,
            evidenceEn: `Current HSTS header sets max-age=${age} seconds (recommended >= 15552000 seconds).`,
            impact:
              'Perlindungan pengingatan HTTPS otomatis oleh browser kedaluwarsa lebih cepat daripada standar keamanan modern.',
            impactEn:
              'Browser HTTPS-pinning expires sooner than recommended baseline guidelines.',
            remediation:
              'Setelah sertifikat HTTPS stabil dan terotomasi, naikkan max-age menjadi minimal 15552000 (atau 31536000 untuk 1 tahun).',
            remediationEn:
              'Once TLS certificate renewal is automated and reliable, raise HSTS max-age to at least 15552000 (or 31536000).',
            verification:
              'Periksa kembali nilai max-age pada header Strict-Transport-Security.',
            verificationEn:
              'Verify the updated max-age value in Strict-Transport-Security response headers.',
            standardRef: 'Mozilla Observatory / RFC 6797',
          });
        }
      }
    }

    // 3c. Clickjacking protection
    const xfoVal = hv.xFrameOptions?.toLowerCase();
    const xfoValid = xfoVal
      ? xfoVal === 'deny' || xfoVal === 'sameorigin'
      : ts.securityHeaders.xFrameOptions;
    const cspFrameAncestors = Boolean(hv.csp && /\bframe-ancestors\b/i.test(hv.csp));
    if (!xfoValid && !cspFrameAncestors) {
      addFinding({
        id: 'sec-clickjacking-missing',
        category: 'headers',
        severity: 'Sedang',
        priorityBucket: 'short_term',
        title: 'Proteksi anti-clickjacking (X-Frame-Options / frame-ancestors) belum aktif',
        titleEn: 'Clickjacking protection (X-Frame-Options or CSP frame-ancestors) missing',
        evidence: 'Tidak ditemukan header X-Frame-Options (DENY/SAMEORIGIN) maupun direktif CSP frame-ancestors.',
        evidenceEn: 'Neither valid X-Frame-Options nor CSP frame-ancestors was present in HTTP headers.',
        impact:
          'Situs dapat disisipkan ke dalam iframe tersembunyi di situs pihak ketiga untuk menipu pengguna mengeklik tombol yang tidak diinginkan (clickjacking).',
        impactEn:
          'External sites can embed your pages inside hidden frames to trick users into unintended actions (clickjacking).',
        remediation:
          'Tambahkan X-Frame-Options: SAMEORIGIN (atau DENY) dan/atau CSP frame-ancestors sesuai kebutuhan embed resmi.',
        remediationEn:
          'Configure X-Frame-Options: SAMEORIGIN (or DENY) and/or CSP frame-ancestors according to legitimate embedding needs.',
        verification:
          'Periksa header respons server dan pastikan browser menolak penyisipan dari domain luar.',
        verificationEn:
          'Inspect HTTP headers and verify external origins cannot frame the site.',
        configSnippet:
          "add_header X-Frame-Options \"SAMEORIGIN\" always;\n# atau di dalam CSP:\n# frame-ancestors 'self';",
        standardRef: 'OWASP Clickjacking Defense',
      });
    }

    // 3d. X-Content-Type-Options
    const nosniffValid = hv.xContentTypeOptions
      ? hv.xContentTypeOptions.toLowerCase() === 'nosniff'
      : ts.securityHeaders.xContentTypeOptions;
    if (!nosniffValid) {
      addFinding({
        id: 'sec-nosniff-missing',
        category: 'headers',
        severity: 'Rendah',
        priorityBucket: 'hardening',
        title: 'Header X-Content-Type-Options: nosniff belum terpasang',
        titleEn: 'X-Content-Type-Options: nosniff header is missing',
        evidence: `Header X-Content-Type-Options saat ini: ${hv.xContentTypeOptions || 'tidak ada'}.`,
        evidenceEn: `Current X-Content-Type-Options header: ${hv.xContentTypeOptions || 'absent'}.`,
        impact:
          'Browser lama berisiko menebak (MIME sniffing) berkas unggahan atau aset statis sebagai HTML/skrip yang dapat dieksekusi.',
        impactEn:
          'Browsers may perform unsafe MIME-type sniffing on uploaded files or static assets.',
        remediation: 'Tambahkan header X-Content-Type-Options: nosniff pada seluruh respons server atau CDN.',
        remediationEn: 'Set X-Content-Type-Options: nosniff across all server or CDN responses.',
        verification: 'Periksa respons HTTP dan pastikan X-Content-Type-Options bernilai nosniff.',
        verificationEn: 'Check HTTP response headers and confirm X-Content-Type-Options equals nosniff.',
        configSnippet: 'add_header X-Content-Type-Options "nosniff" always;',
        standardRef: 'OWASP Secure Headers',
      });
    }

    // 3e. Referrer-Policy
    if (!hv.referrerPolicy || hv.referrerPolicy.trim().toLowerCase() === 'unsafe-url') {
      addFinding({
        id: 'sec-referrer-weak',
        category: 'headers',
        severity: 'Rendah',
        priorityBucket: 'hardening',
        title: 'Header Referrer-Policy belum aman atau tidak tersedia',
        titleEn: 'Referrer-Policy header is missing or set to unsafe-url',
        evidence: `Nilai Referrer-Policy teramati: ${hv.referrerPolicy || 'tidak ada'}.`,
        evidenceEn: `Observed Referrer-Policy value: ${hv.referrerPolicy || 'absent'}.`,
        impact:
          'URL internal lengkap (termasuk parameter halaman) dapat terbawa ke situs eksternal saat pengguna mengeklik tautan keluar.',
        impactEn:
          'Full internal page paths or query strings may leak to external domains when visitors follow outbound links.',
        remediation: 'Atur Referrer-Policy: strict-origin-when-cross-origin pada konfigurasi proxy atau server web.',
        remediationEn: 'Set Referrer-Policy: strict-origin-when-cross-origin on your web server or reverse proxy.',
        verification: 'Periksa header respons dan pastikan Referrer-Policy bernilai strict-origin-when-cross-origin.',
        verificationEn: 'Confirm Referrer-Policy returns strict-origin-when-cross-origin in HTTP headers.',
        configSnippet: 'add_header Referrer-Policy "strict-origin-when-cross-origin" always;',
        standardRef: 'OWASP Secure Headers',
      });
    }

    // 3f. Permissions-Policy
    if (!hv.permissionsPolicy) {
      addFinding({
        id: 'sec-permissions-missing',
        category: 'headers',
        severity: 'Rendah',
        priorityBucket: 'hardening',
        title: 'Header Permissions-Policy belum dikonfigurasi',
        titleEn: 'Permissions-Policy header is not configured',
        evidence: 'Header Permissions-Policy tidak terdeteksi pada respons HTTP.',
        evidenceEn: 'Permissions-Policy header was absent in the HTTP response.',
        impact:
          'Skrip atau iframe pihak ketiga tidak dibatasi secara eksplisit dari akses API sensitif seperti kamera, mikrofon, dan geolokasi.',
        impactEn:
          'Third-party scripts or embeds are not explicitly restricted from requesting camera, microphone, or geolocation APIs.',
        remediation:
          'Tambahkan header Permissions-Policy untuk menonaktifkan fitur browser yang tidak diperlukan situs Anda.',
        remediationEn:
          'Add a Permissions-Policy header restricting sensitive browser features not required by your site.',
        verification:
          'Periksa header respons di tab Network browser dan pastikan Permissions-Policy terpasang.',
        verificationEn:
          'Inspect response headers in DevTools Network and confirm Permissions-Policy is returned.',
        configSnippet: 'add_header Permissions-Policy "camera=(), microphone=(), geolocation=()" always;',
        standardRef: 'W3C Permissions Policy',
      });
    }

    // 3g. RFC 9116 security.txt
    if (deep?.securityTxt !== undefined && !deep.securityTxt.present) {
      addFinding({
        id: 'sec-security-txt-missing',
        category: 'headers',
        severity: 'Info',
        priorityBucket: 'hardening',
        title: 'Berkas /.well-known/security.txt (RFC 9116) belum tersedia',
        titleEn: 'Standard /.well-known/security.txt (RFC 9116) was not found',
        evidence: `Pemeriksaan /.well-known/security.txt mengembalikan status ${deep.securityTxt.status ?? 'tidak tersedia'} (hasContact=${deep.securityTxt.hasContact ? 'ya' : 'tidak'}).`,
        evidenceEn: `Requesting /.well-known/security.txt returned status ${deep.securityTxt.status ?? 'unavailable'} (hasContact=${deep.securityTxt.hasContact ? 'yes' : 'no'}).`,
        impact:
          'Peneliti keamanan atau admin instansi lain tidak memiliki kanal resmi terstandar untuk melaporkan temuan celah keamanan secara bertanggung jawab.',
        impactEn:
          'Security researchers lack a standardized contact channel to report vulnerabilities responsibly.',
        remediation:
          'Publikasikan file teks polos di /.well-known/security.txt berisi alamat email tim keamanan/IT resmi dan tanggal kedaluwarsa.',
        remediationEn:
          'Publish a plain-text /.well-known/security.txt listing your security contact email and expiration date.',
        verification:
          'Buka /.well-known/security.txt di browser dan pastikan merespons HTTP 200 text/plain dengan baris Contact yang sah.',
        verificationEn:
          'Open /.well-known/security.txt and verify it serves HTTP 200 text/plain with a valid Contact field.',
        configSnippet:
          '# Simpan di /.well-known/security.txt\nContact: mailto:keamanan@domainanda.go.id\nPreferred-Languages: id, en\nExpires: 2027-12-31T23:59:59.000Z',
        standardRef: 'RFC 9116',
      });
    }

    // ── 4. CORS & COOKIES ───────────────────────────────────────────────────────────
    const acao = hv.accessControlAllowOrigin?.trim();
    const acac = hv.accessControlAllowCredentials?.trim().toLowerCase();
    if (acao === '*' && acac === 'true') {
      addFinding({
        id: 'sec-cors-permissive',
        category: 'cors_cookies',
        severity: 'Tinggi',
        priorityBucket: 'immediate',
        title: 'Konfigurasi CORS wildcard dengan kredensial aktif',
        titleEn: 'Permissive CORS wildcard combined with credentials allowed',
        evidence:
          'Header Access-Control-Allow-Origin bernilai * bersamaan dengan Access-Control-Allow-Credentials: true.',
        evidenceEn:
          'Access-Control-Allow-Origin: * is paired with Access-Control-Allow-Credentials: true.',
        impact:
          'Kombinasi ini tidak valid secara spesifikasi dan menandakan kebijakan CORS terlalu longgar yang dapat membuka risiko kebocoran data lintas origin.',
        impactEn:
          'This combination violates CORS rules and indicates overly permissive cross-origin sharing that may expose authenticated data.',
        remediation:
          'Ganti wildcard * dengan daftar whitelist origin terpercaya secara eksplisit jika kredensial dibutuhkan, atau matikan Access-Control-Allow-Credentials.',
        remediationEn:
          'Replace the * wildcard with an explicit trusted-origin allowlist when credentials are required, or remove Access-Control-Allow-Credentials.',
        verification:
          'Uji permintaan dengan header Origin asing dan pastikan respons tidak memantulkan origin sembarangan.',
        verificationEn:
          'Send a test request with an untrusted Origin header and confirm it is not reflected in Access-Control-Allow-Origin.',
        standardRef: 'OWASP A01 / Fetch CORS',
      });
    } else if (acao === '*') {
      addFinding({
        id: 'sec-cors-permissive',
        category: 'cors_cookies',
        severity: 'Rendah',
        priorityBucket: 'hardening',
        title: 'Header Access-Control-Allow-Origin wildcard (*) aktif pada halaman HTML',
        titleEn: 'Wildcard Access-Control-Allow-Origin (*) enabled on HTML document',
        evidence: 'Halaman utama mengirim Access-Control-Allow-Origin: *.',
        evidenceEn: 'The homepage HTML response includes Access-Control-Allow-Origin: *.',
        impact:
          'Situs eksternal mana pun dapat membaca isi DOM halaman ini melalui fetch lintas origin dari browser pengunjung.',
        impactEn:
          'Any external origin can fetch and read the page HTML body via client-side cross-origin requests.',
        remediation:
          'Batasi header Access-Control-Allow-Origin: * hanya pada aset publik yang memang perlu diakses lintas domain (seperti font/API publik), bukan pada halaman HTML.',
        remediationEn:
          'Restrict Access-Control-Allow-Origin: * to public static assets or open APIs rather than HTML pages.',
        verification:
          'Periksa header respons dokumen HTML utama dan pastikan header CORS wildcard tidak aktif bila tidak dibutuhkan.',
        verificationEn:
          'Check response headers on the HTML document and verify wildcard CORS is removed if unneeded.',
        standardRef: 'OWASP A05 / Fetch CORS',
      });
    }
  }

  const ch = deep?.cookieHygiene;
  if (ch && ch.count > 0) {
    const missingSecure = isHttps && ch.secureCount < ch.count;
    const missingHttpOnly = ch.httpOnlyCount < ch.count;
    const missingSameSite = ch.sameSiteCount < ch.count;
    if (missingSecure || missingHttpOnly || missingSameSite) {
      const missingParts = [
        missingSecure ? `Secure (${ch.secureCount}/${ch.count})` : null,
        missingHttpOnly ? `HttpOnly (${ch.httpOnlyCount}/${ch.count})` : null,
        missingSameSite ? `SameSite (${ch.sameSiteCount}/${ch.count})` : null,
      ].filter(Boolean);
      addFinding({
        id: 'sec-cookie-flags',
        category: 'cors_cookies',
        severity: 'Sedang',
        priorityBucket: 'short_term',
        title: 'Atribut keamanan cookie (Secure / HttpOnly / SameSite) belum lengkap',
        titleEn: 'Response cookies are missing recommended security flags',
        evidence: `Dari ${ch.count} cookie yang dikirim server, masih ada kekurangan pada flag: ${missingParts.join(', ')}.`,
        evidenceEn: `Across ${ch.count} response cookie(s), flags are incomplete: ${missingParts.join(', ')}.`,
        impact:
          'Cookie sesi tanpa HttpOnly dapat dibaca oleh skrip XSS, tanpa Secure berisiko dikirim lewat HTTP polos, dan tanpa SameSite rentan terhadap CSRF.',
        impactEn:
          'Session cookies without HttpOnly can be read by scripts, without Secure risk plaintext exposure, and without SameSite weaken CSRF defense.',
        remediation:
          'Aktifkan flag Secure, HttpOnly (khusus cookie sesi/autentikasi), dan SameSite=Lax atau Strict di konfigurasi framework, PHP, atau reverse proxy.',
        remediationEn:
          'Enable Secure, HttpOnly (for session/auth cookies), and SameSite=Lax or Strict in your framework, PHP config, or reverse proxy.',
        verification:
          'Periksa header Set-Cookie di panel Network atau Application DevTools pada mode incognito.',
        verificationEn:
          'Inspect Set-Cookie attributes in DevTools Application or Network headers.',
        configSnippet:
          '# PHP (php.ini)\nsession.cookie_secure = 1\nsession.cookie_httponly = 1\nsession.cookie_samesite = Lax',
        standardRef: 'OWASP Session Management',
      });
    }
  }

  // ── 5. TRANSPORT, MIXED CONTENT & FORMS ────────────────────────────────────────────
  if (observed && !isHttps) {
    addFinding({
      id: 'sec-no-https',
      category: 'transport_content',
      severity: 'Tinggi',
      priorityBucket: 'immediate',
      title: 'Website belum terlayani melalui HTTPS terenkripsi yang valid',
      titleEn: 'Website is not served over valid encrypted HTTPS',
      evidence: `URL final (${formatHostPath(input.url, input.url)}) terdeteksi dengan status httpsValid=${String(ts.httpsValid)}.`,
      evidenceEn: `Final response (${formatHostPath(input.url, input.url)}) had httpsValid=${String(ts.httpsValid)}.`,
      impact:
        'Seluruh lalu lintas antara browser warga dan server berjalan tanpa enkripsi sehingga rentan penyadapan, manipulasi halaman, dan peringatan Not Secure.',
      impactEn:
        'Traffic between visitors and the server is unencrypted, exposing forms to interception and tampering.',
      remediation:
        'Pasang sertifikat SSL/TLS yang valid (misalnya Let’s Encrypt atau SSL edge CDN) dan pastikan seluruh aset dilayani melalui HTTPS.',
      remediationEn:
        'Install a valid TLS certificate (such as Let’s Encrypt or CDN edge TLS) and serve the entire domain over HTTPS.',
      verification:
        'Buka domain di browser dan pastikan ikon gembok HTTPS aktif tanpa peringatan sertifikat.',
      verificationEn:
        'Open the site in a browser over HTTPS and confirm a trusted TLS certificate lock icon.',
      standardRef: 'OWASP A02 / CWE-319',
    });
  }

  if (isHttps && deep?.httpRedirectsToHttps === false) {
    addFinding({
      id: 'sec-http-no-redirect',
      category: 'transport_content',
      severity: 'Sedang',
      priorityBucket: 'short_term',
      title: 'Akses HTTP (port 80) tidak mengalihkan paksa ke HTTPS',
      titleEn: 'Plain HTTP (port 80) does not automatically redirect to HTTPS',
      evidence: 'Permintaan ke port 80 (HTTP) tidak mengembalikan pengalihan 301/308 menuju HTTPS.',
      evidenceEn: 'Plain HTTP request on port 80 did not return a permanent redirect to HTTPS.',
      impact:
        'Pengguna yang mengakses nama domain tanpa mengetik awalan terenkripsi akan tetap berada di jalur HTTP yang tidak aman.',
      impactEn:
        'Visitors typing the bare domain without https remain on an unencrypted connection.',
      remediation:
        'Konfigurasikan pengalihan permanen 301 dari port 80 (HTTP) ke HTTPS pada Nginx, Apache, atau pengaturan Always Use HTTPS di CDN.',
      remediationEn:
        'Configure a permanent 301 redirect from HTTP port 80 to HTTPS on Nginx, Apache, or CDN Always Use HTTPS.',
      verification:
        'Uji dengan curl -I pada alamat HTTP port 80 dan pastikan mengembalikan status 301/308 menuju versi HTTPS.',
      verificationEn:
        'Test HTTP port 80 with curl -I and confirm HTTP 301/308 redirects to the HTTPS URL.',
      standardRef: 'OWASP A02 / CWE-319',
    });
  }

  if (deep?.tls) {
    const tls = deep.tls;
    const days = tls.daysRemaining;
    const invalidOrExpired = !tls.authorized || (days !== null && days < 0);
    const expiringSoon = tls.authorized && days !== null && days >= 0 && days < 14;
    if (invalidOrExpired || expiringSoon) {
      addFinding({
        id: 'sec-tls-issue',
        category: 'transport_content',
        severity: invalidOrExpired ? 'Tinggi' : 'Sedang',
        priorityBucket: invalidOrExpired ? 'immediate' : 'short_term',
        title: invalidOrExpired
          ? 'Sertifikat TLS/SSL tidak valid atau sudah kedaluwarsa'
          : 'Sertifikat TLS/SSL hampir kedaluwarsa (< 14 hari)',
        titleEn: invalidOrExpired
          ? 'TLS/SSL certificate is invalid or expired'
          : 'TLS/SSL certificate expires in under 14 days',
        evidence: `Status TLS: authorized=${String(tls.authorized)}, protokol=${tls.protocol || 'unknown'}, sisa=${days ?? 'unknown'} hari.`,
        evidenceEn: `TLS check: authorized=${String(tls.authorized)}, protocol=${tls.protocol || 'unknown'}, daysRemaining=${days ?? 'unknown'}.`,
        impact: invalidOrExpired
          ? 'Browser akan memblokir akses pengunjung dengan layar peringatan privasi penuh.'
          : 'Jika perpanjangan sertifikat terlewat, situs akan langsung gagal diakses seluruh pengunjung dalam hitungan hari.',
        impactEn: invalidOrExpired
          ? 'Browsers display full-page security warnings blocking public access.'
          : 'If automatic renewal fails, the site will soon become inaccessible behind browser TLS errors.',
        remediation:
          'Perbarui sertifikat TLS segera beserta rantai intermediate CA dan pastikan cron/certbot pembaruan otomatis berjalan normal.',
        remediationEn:
          'Renew the TLS certificate including intermediate chains immediately and verify automated renewal jobs.',
        verification:
          'Periksa rincian sertifikat di browser atau openssl s_client dan pastikan masa berlaku > 30 hari dan rantai valid.',
        verificationEn:
          'Inspect certificate details in the browser and verify a valid chain with > 30 days remaining.',
        standardRef: 'OWASP A02 / CWE-295',
      });
    }
  }

  // 5d. Mixed Content (only on HTTPS pages with inspectedHtml)
  if (inspectedHtml && isHttps) {
    const activeMixed: string[] = [];
    const passiveMixed: string[] = [];
    const checkMixedUrl = (rawUrl: string, bucket: string[]) => {
      if (!/^http:\/\//i.test(rawUrl)) return;
      const host = getHostname(rawUrl);
      if (!host || XML_NAMESPACE_HOSTS.has(host)) return;
      const formatted = formatHostPath(rawUrl, input.url);
      if (formatted && !bucket.includes(formatted) && bucket.length < 3) {
        bucket.push(formatted);
      }
    };

    for (const m of rawHtml.matchAll(/<script\b[^>]*>/gi)) {
      checkMixedUrl(extractAttr(m[0], 'src'), activeMixed);
    }
    for (const m of rawHtml.matchAll(/<iframe\b[^>]*>/gi)) {
      checkMixedUrl(extractAttr(m[0], 'src'), activeMixed);
    }
    for (const m of rawHtml.matchAll(/<link\b[^>]*>/gi)) {
      if (/\brel\s*=\s*["']?stylesheet/i.test(m[0])) {
        checkMixedUrl(extractAttr(m[0], 'href'), activeMixed);
      }
    }
    for (const m of rawHtml.matchAll(/<img\b[^>]*>/gi)) {
      checkMixedUrl(extractAttr(m[0], 'src'), passiveMixed);
    }

    if (activeMixed.length > 0 || passiveMixed.length > 0) {
      const hasActive = activeMixed.length > 0;
      const sample = (hasActive ? activeMixed : passiveMixed).join(', ');
      addFinding({
        id: 'sec-mixed-content',
        category: 'transport_content',
        severity: hasActive ? 'Tinggi' : 'Sedang',
        priorityBucket: hasActive ? 'immediate' : 'short_term',
        title: hasActive
          ? 'Mixed Content aktif (skrip/CSS/iframe HTTP di halaman HTTPS)'
          : 'Mixed Content pasif (gambar dimuat lewat HTTP di halaman HTTPS)',
        titleEn: hasActive
          ? 'Active Mixed Content (HTTP script, stylesheet, or iframe on HTTPS page)'
          : 'Passive Mixed Content (HTTP images loaded on HTTPS page)',
        evidence: `Ditemukan aset HTTP tidak terenkripsi pada halaman HTTPS: ${sample}.`,
        evidenceEn: `Detected unencrypted HTTP assets embedded inside the HTTPS page: ${sample}.`,
        impact: hasActive
          ? 'Browser modern langsung memblokir skrip/CSS HTTP karena penyerang di jaringan dapat mengubah isi aset tersebut (MITM).'
          : 'Ikon gembok keamanan browser turun statusnya dan gambar berisiko dimodifikasi di jalur jaringan.',
        impactEn: hasActive
          ? 'Modern browsers block active HTTP scripts/stylesheets because network attackers could tamper with them.'
          : 'Browsers warn about insecure media and images remain exposed to on-path modification.',
        remediation:
          'Ubah seluruh tautan src/href aset internal maupun eksternal agar memakai HTTPS, atau tambahkan direktif CSP upgrade-insecure-requests.',
        remediationEn:
          'Update all asset URLs to HTTPS or enforce Content-Security-Policy: upgrade-insecure-requests.',
        verification:
          'Buka halaman di browser lalu periksa tab Console dan Security di DevTools untuk memastikan nol peringatan Mixed Content.',
        verificationEn:
          'Reload the page and confirm zero Mixed Content warnings in DevTools Console or Security panel.',
        configSnippet: 'add_header Content-Security-Policy "upgrade-insecure-requests" always;',
        standardRef: 'W3C Mixed Content / OWASP',
      });
    }
  }

  // 5e. Insecure Form Action or Password field on HTTP
  if (inspectedHtml) {
    let insecureFormAction = '';
    for (const m of rawHtml.matchAll(/<form\b[^>]*>/gi)) {
      const action = extractAttr(m[0], 'action');
      if (/^http:\/\//i.test(action)) {
        insecureFormAction = formatHostPath(action, input.url);
        break;
      }
    }
    let hasPasswordInput = false;
    for (const m of rawHtml.matchAll(/<input\b[^>]*>/gi)) {
      if (extractAttr(m[0], 'type').toLowerCase() === 'password') {
        hasPasswordInput = true;
        break;
      }
    }
    const passwordOnHttp = !isHttps && hasPasswordInput;

    if (insecureFormAction || passwordOnHttp) {
      addFinding({
        id: 'sec-insecure-form',
        category: 'transport_content',
        severity: 'Tinggi',
        priorityBucket: 'immediate',
        title: 'Formulir mengirim data atau login melalui jalur HTTP tidak terenkripsi',
        titleEn: 'Form submits data or password field over unencrypted HTTP',
        evidence: insecureFormAction
          ? `Tag form memiliki action menuju jalur HTTP tidak terenkripsi (${insecureFormAction}).`
          : 'Terdapat kolom input kata sandi pada halaman yang terlayani tanpa HTTPS.',
        evidenceEn: insecureFormAction
          ? `Detected a form element submitting to unencrypted HTTP target (${insecureFormAction}).`
          : 'Detected a password input field on a page served without valid HTTPS.',
        impact:
          'Data masukan pengunjung atau kredensial login dikirim secara teks polos di jaringan dan mudah disadap.',
        impactEn:
          'Form submissions or login inputs risk plaintext interception across the network.',
        remediation:
          'Ubah atribut action formulir ke jalur HTTPS (atau path relatif) dan pastikan halaman formulir maupun endpoint penerimanya wajib menggunakan HTTPS.',
        remediationEn:
          'Update the form action to HTTPS (or a relative path) and enforce HTTPS on both the page and receiving endpoint.',
        verification:
          'Periksa atribut action seluruh elemen form pada source HTML dan pastikan pengiriman data memakai HTTPS.',
        verificationEn:
          'Inspect form action attributes in source HTML and verify submissions occur strictly over HTTPS.',
        standardRef: 'OWASP A02 / CWE-319',
      });
    }
  }

  // ── 6. SUPPLY CHAIN / EXTERNAL SRI ────────────────────────────────────────────────
  if (inspectedHtml) {
    const cdnHosts = new Set<string>();
    let missingSriCount = 0;
    const inspectExternalTag = (tag: string, rawAssetUrl: string) => {
      if (!/^https?:\/\//i.test(rawAssetUrl)) return;
      try {
        const assetUrl = new URL(rawAssetUrl);
        const host = assetUrl.hostname.toLowerCase().replace(/^www\./, '');
        if (!host || isSameRegistrableDomain(host, pageHost) || host === 'fonts.googleapis.com') {
          return;
        }
        if (!/\bintegrity\s*=\s*["']sha(?:256|384|512)-/i.test(tag)) {
          missingSriCount += 1;
          if (cdnHosts.size < 3) cdnHosts.add(host);
        }
      } catch {
        // ignore invalid asset URL
      }
    };

    for (const m of rawHtml.matchAll(/<script\b[^>]*>/gi)) {
      const src = extractAttr(m[0], 'src');
      if (src) inspectExternalTag(m[0], src);
    }
    for (const m of rawHtml.matchAll(/<link\b[^>]*>/gi)) {
      if (/\brel\s*=\s*["']?stylesheet/i.test(m[0])) {
        const href = extractAttr(m[0], 'href');
        if (href) inspectExternalTag(m[0], href);
      }
    }

    if (missingSriCount > 0) {
      addFinding({
        id: 'sec-third-party-sri',
        category: 'supply_chain',
        severity: 'Sedang',
        priorityBucket: 'hardening',
        title: 'Aset skrip/CSS pihak ketiga belum dilindungi Subresource Integrity (SRI)',
        titleEn: 'Third-party CDN scripts or stylesheets lack Subresource Integrity (SRI)',
        evidence: `Terdeteksi ${missingSriCount} aset eksternal tanpa atribut integrity (antara lain dari: ${Array.from(cdnHosts).join(', ')}).`,
        evidenceEn: `Found ${missingSriCount} third-party assets without an integrity attribute (hosts include: ${Array.from(cdnHosts).join(', ')}).`,
        impact:
          'Jika penyedia CDN eksternal mengalami penyusupan (supply-chain compromise), skrip berbahaya dapat langsung berjalan di situs Anda tanpa ditolak browser.',
        impactEn:
          'If a third-party CDN is compromised, altered scripts would execute on your site without browser hash verification.',
        remediation:
          'Tambahkan atribut integrity="sha384-..." dan crossorigin="anonymous" pada setiap aset CDN berversi tetap, atau layani aset dari domain sendiri.',
        remediationEn:
          'Add integrity="sha384-..." and crossorigin="anonymous" to pinned CDN script/stylesheet tags, or self-host the assets.',
        verification:
          'Muat ulang halaman dan pastikan seluruh aset CDN termuat normal tanpa error hash SRI di Console.',
        verificationEn:
          'Reload the page and verify CDN assets load cleanly with zero SRI hash errors in Console.',
        standardRef: 'OWASP A08 / W3C SRI',
      });
    }
  }

  // Sort deterministically: severity first, malware prioritized within tier
  findings.sort((a, b) => {
    const sevDiff = SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity];
    if (sevDiff !== 0) return sevDiff;
    const aMal = a.category === 'malware' ? 0 : 1;
    const bMal = b.category === 'malware' ? 0 : 1;
    return aMal - bMal;
  });

  const finalFindings = findings.slice(0, MAX_FINDINGS);
  const counts = {
    critical: finalFindings.filter((f) => f.severity === 'Kritis').length,
    high: finalFindings.filter((f) => f.severity === 'Tinggi').length,
    medium: finalFindings.filter((f) => f.severity === 'Sedang').length,
    low: finalFindings.filter((f) => f.severity === 'Rendah').length,
    info: finalFindings.filter((f) => f.severity === 'Info').length,
  };

  const hasMalware = finalFindings.some((f) => f.category === 'malware');
  const malwareStatus: PassiveSecurityAudit['malwareStatus'] = !inspectedHtml
    ? 'not_inspected'
    : hasMalware
      ? 'suspicious'
      : 'clean_passive';

  const riskLevel: SecurityRiskLevel =
    counts.critical > 0
      ? 'critical'
      : counts.high > 0
        ? 'high'
        : counts.medium > 0
          ? 'attention'
          : 'safe';

  let nextStepsSummary: string;
  let nextStepsSummaryEn: string;
  if (hasMalware || counts.critical > 0) {
    nextStepsSummary =
      'Tindakan darurat hari ini: tangani segera temuan Kritis (indikasi sisipan spam/malware atau kredensial terbuka), pulihkan file dari backup bersih, dan rotasi seluruh kata sandi/kunci server.';
    nextStepsSummaryEn =
      'Urgent action today: isolate and resolve Critical findings (suspected spam/malware injection or exposed secrets), restore from clean backups, and rotate all server/API credentials.';
  } else if (counts.high > 0) {
    nextStepsSummary = `Prioritas utama: selesaikan ${counts.high} temuan berisiko Tinggi (seperti enkripsi HTTPS, CSP longgar, mixed content aktif, atau CORS/TLS) sebelum melakukan penguatan berkala lainnya.`;
    nextStepsSummaryEn = `Top priority: resolve the ${counts.high} High-severity finding(s) (such as HTTPS, permissive CSP/CORS, active mixed content, or TLS issues) before routine hardening.`;
  } else if (counts.medium > 0) {
    nextStepsSummary = `Tidak ada indikator malware atau risiko kritis pada HTML yang dipindai; jadwalkan perbaikan ${counts.medium} item berisiko Sedang (header keamanan/cookie/SRI) pada rilis pemeliharaan berikutnya.`;
    nextStepsSummaryEn = `No malware indicators or critical issues were observed in scanned HTML; schedule the ${counts.medium} Medium-severity header, cookie, or SRI fixes for your next maintenance cycle.`;
  } else if (wafRestricted) {
    nextStepsSummary =
      'Firewall/WAF aktif membatasi pengunduhan HTML penuh sehingga pemindaian isi halaman dilewati. Pastikan konfigurasi header keamanan dan TLS tetap dipantau dari sisi server.';
    nextStepsSummaryEn =
      'Active WAF protection blocked full HTML fetching, so page-body malware inspection was skipped. Continue verifying headers and server logs internally.';
  } else {
    nextStepsSummary =
      'Tidak ditemukan indikator malware maupun kelemahan pasif serius pada pemeriksaan satu halaman ini. Pertahankan pembaruan CMS/server rutin dan pantau log akses secara berkala.';
    nextStepsSummaryEn =
      'No malware indicators or significant passive weaknesses were detected on this page. Keep software updated and review server logs routinely.';
  }

  const disclaimer =
    'Audit keamanan pasif & indikator malware ini hanya memeriksa respons HTTP publik, header, dan struktur HTML halaman utama secara non-intrusif (tanpa serangan aktif/pentest). Hasil bersih pasif tidak menjamin seluruh jalur aplikasi bebas kerentanan atau infeksi sisi server.';
  const disclaimerEn =
    'This passive security and malware-indicator audit inspects only public HTTP responses, headers, and homepage HTML non-intrusively (no active probing or pentesting). A clean passive result does not certify the entire server against hidden compromises.';

  return {
    version: 'passive-sec-v1',
    mode: 'passive',
    inspectedHtml,
    wafRestricted,
    riskLevel,
    malwareStatus,
    counts,
    detectedStack,
    findings: finalFindings,
    nextStepsSummary: sanitizeAuditText(nextStepsSummary, 400),
    nextStepsSummaryEn: sanitizeAuditText(nextStepsSummaryEn, 400),
    disclaimer: sanitizeAuditText(disclaimer, 400),
    disclaimerEn: sanitizeAuditText(disclaimerEn, 400),
  };
}
