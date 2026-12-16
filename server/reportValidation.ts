const utf8Encoder = new TextEncoder();

export const AUDIT_REPORT_UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function fail(): never {
  throw new Error('Laporan tidak valid.');
}

function safeUrl(value: unknown): boolean {
  if (typeof value !== 'string' || value.length > 2048) return false;
  try {
    const u = new URL(value);
    return (
      ['https:', 'http:'].includes(u.protocol) &&
      !u.username &&
      !u.password &&
      !u.search &&
      !u.hash
    );
  } catch {
    return false;
  }
}

export function canonicalReportJson(value: unknown, limit: number): string {
  let bytes = 0;
  let nodes = 0;
  const seen = new Set<object>();

  function visit(v: unknown, depth: number, field = ''): unknown {
    if (++nodes > 20000 || depth > 24) fail();
    if (v === null || typeof v === 'boolean') return v;
    if (typeof v === 'number') {
      if (!Number.isFinite(v)) fail();
      return v;
    }
    if (typeof v === 'string') {
      bytes += utf8Encoder.encode(v).byteLength;
      if (bytes > limit) fail();
      const instruction =
        field === 'issue' || field === 'recommendation' || field === 'verification';
      if (
        /<\/?[a-z][^>]*>/i.test(v) &&
        (!instruction || /^\s*</.test(v) || /<!doctype|<\/(?:html|body|script|style)\s*>/i.test(v))
      ) {
        fail();
      }
      if (
        /\b(?:Bearer\s+\S+|Basic\s+[A-Za-z0-9+/=]+)|(?:password|api[_-]?key|access[_-]?token|secret)\s*[:=]\s*\S+/i.test(
          v,
        )
      ) {
        fail();
      }
      for (const m of v.matchAll(/https?:\/\/[^\s"<>]+/gi)) {
        if (!safeUrl(m[0])) fail();
      }
      return v;
    }
    if (typeof v !== 'object' || !v || seen.has(v)) fail();
    seen.add(v);
    let result: unknown;
    if (Array.isArray(v)) {
      result = v.map((item) => visit(item, depth + 1));
    } else {
      if (![Object.prototype, null].includes(Object.getPrototypeOf(v))) fail();
      const out: Record<string, unknown> = Object.create(null);
      for (const key of Object.keys(v).sort()) {
        const d = Object.getOwnPropertyDescriptor(v, key)!;
        if (!('value' in d)) fail();
        if (
          /^(?:html|rawhtml|rawbody|body|credentials|password|passwd|authorization|cookie|setcookie|apikey|token|secret|accesstoken|refreshtoken|__proto__|prototype|constructor)$/i.test(
            key.replace(/[-_]/g, ''),
          )
        ) {
          fail();
        }
        if (d.value !== undefined) out[key] = visit(d.value, depth + 1, key);
      }
      result = out;
    }
    seen.delete(v);
    return result;
  }

  const text = JSON.stringify(visit(value, 0));
  if (!text || utf8Encoder.encode(text).byteLength > limit) fail();
  return text;
}

export function validateAuditReport(r: any): void {
  if (
    !r ||
    typeof r !== 'object' ||
    Array.isArray(r) ||
    !AUDIT_REPORT_UUID_RE.test(r.id ?? '') ||
    !safeUrl(r.url)
  ) {
    fail();
  }
  const allowed = new Set([
    'id',
    'url',
    'domain',
    'siteName',
    'category',
    'strategy',
    'auditedAt',
    'totalScore',
    'methodology',
    'rankingEligible',
    'rankingReason',
    'measurementCoverage',
    'aiStatus',
    'grade',
    'pillarScores',
    'pageSpeed',
    'technicalSignals',
    'findings',
    'executiveSummary',
    'groundingSources',
    'cloudSynced',
    'cloudSyncError',
    'storage',
    'checklistVersion',
    'checklistSummary',
    'scorecard',
    'deepDiagnostics',
    'deviceScores',
    'renderTimeMs',
    'improvementPlan',
    'securityAudit',
  ]);
  if (Object.keys(r).some((k) => !allowed.has(k))) fail();
  const text = (v: unknown) => typeof v === 'string';
  const num = (v: unknown, max = Number.MAX_SAFE_INTEGER) =>
    v === null || (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= max);
  for (const k of ['domain', 'siteName', 'auditedAt', 'grade', 'executiveSummary']) {
    if (!text(r[k])) fail();
  }
  if (
    !Number.isFinite(Date.parse(r.auditedAt)) ||
    !['peradilan_agama', 'peradilan_umum', 'umum'].includes(r.category) ||
    !['COMBINED', 'MOBILE', 'DESKTOP'].includes(r.strategy) ||
    !num(r.totalScore, 100) ||
    typeof r.cloudSynced !== 'boolean'
  ) {
    fail();
  }
  const p = r.pageSpeed;
  const t = r.technicalSignals;
  if (!p || !t || !['pagespeed', 'lighthouse_local', 'server_probe'].includes(p.source)) fail();
  for (const k of ['performanceScore', 'accessibilityScore', 'bestPracticesScore', 'seoScore']) {
    if (!num(p[k], 100)) fail();
  }
  for (const k of ['lcpMs', 'fcpMs', 'clsNum', 'tbtMs']) {
    if (!num(p[k])) fail();
  }
  for (const k of ['lcp', 'fcp', 'cls', 'tbt', 'speedIndex']) {
    if (!text(p[k])) fail();
  }
  for (const k of ['requestedUrl', 'finalUrl']) {
    if (p[k] !== undefined && !safeUrl(p[k])) fail();
  }
  if (
    typeof t.httpsValid !== 'boolean' ||
    typeof t.hasViewportMeta !== 'boolean' ||
    !(t.title === null || text(t.title)) ||
    !num(t.responseTimeMs) ||
    !(
      t.statusCode === null ||
      (Number.isInteger(t.statusCode) && t.statusCode >= 100 && t.statusCode <= 599)
    )
  ) {
    fail();
  }
  if (
    !t.securityHeaders ||
    ['hsts', 'xFrameOptions', 'xContentTypeOptions', 'csp'].some(
      (k) => typeof t.securityHeaders[k] !== 'boolean',
    )
  ) {
    fail();
  }
  if (!Array.isArray(r.pillarScores) || !Array.isArray(r.findings) || !Array.isArray(r.groundingSources)) {
    fail();
  }
  for (const pillar of r.pillarScores) {
    if (
      !pillar ||
      !text(pillar.id) ||
      !text(pillar.name) ||
      !text(pillar.summary) ||
      typeof pillar.weight !== 'number' ||
      !num(pillar.weight, 1) ||
      !num(pillar.score, 100) ||
      !num(pillar.weightedContribution, 100) ||
      !Array.isArray(pillar.indicators)
    ) {
      fail();
    }
    for (const i of pillar.indicators) {
      if (
        !i ||
        !text(i.id) ||
        !text(i.name) ||
        !text(i.note) ||
        !['Terpenuhi', 'Sebagian', 'Tidak Ditemukan', 'Belum Diverifikasi'].includes(i.status) ||
        !num(i.score, 100) ||
        i.maxScore !== 100
      ) {
        fail();
      }
      if (i.checkMode !== undefined && !['automatic', 'partial', 'manual'].includes(i.checkMode)) {
        fail();
      }
      if (
        i.evidence !== undefined &&
        (!Array.isArray(i.evidence) ||
          i.evidence.some(
            (e: any) =>
              !e ||
              !['html', 'headers', 'lighthouse'].includes(e.source) ||
              !safeUrl(e.url) ||
              !text(e.detail),
          ))
      ) {
        fail();
      }
    }
  }
  for (const f of r.findings) {
    if (
      !f ||
      !text(f.area) ||
      !text(f.issue) ||
      !text(f.recommendation) ||
      !['Tinggi', 'Sedang', 'Rendah'].includes(f.severity)
    ) {
      fail();
    }
  }
  for (const s of r.groundingSources) {
    if (!s || !text(s.title) || !safeUrl(s.uri)) fail();
  }
  if (r.securityAudit !== undefined) {
    const sa = r.securityAudit;
    const isNonNegInt = (v: unknown) => typeof v === 'number' && Number.isInteger(v) && v >= 0;
    if (
      !sa ||
      typeof sa !== 'object' ||
      Array.isArray(sa) ||
      sa.version !== 'passive-sec-v1' ||
      sa.mode !== 'passive' ||
      typeof sa.inspectedHtml !== 'boolean' ||
      typeof sa.wafRestricted !== 'boolean' ||
      !['safe', 'attention', 'high', 'critical'].includes(sa.riskLevel) ||
      !['clean_passive', 'suspicious', 'not_inspected'].includes(sa.malwareStatus) ||
      !sa.counts ||
      ['critical', 'high', 'medium', 'low', 'info'].some((k) => !isNonNegInt(sa.counts[k])) ||
      !Array.isArray(sa.detectedStack) ||
      sa.detectedStack.some((item: unknown) => !text(item)) ||
      !Array.isArray(sa.findings) ||
      !text(sa.nextStepsSummary) ||
      !text(sa.nextStepsSummaryEn) ||
      !text(sa.disclaimer) ||
      !text(sa.disclaimerEn)
    ) {
      fail();
    }
    for (const f of sa.findings) {
      if (
        !f ||
        typeof f !== 'object' ||
        Array.isArray(f) ||
        !text(f.id) ||
        !['malware', 'headers', 'cors_cookies', 'transport_content', 'info_leak', 'supply_chain'].includes(f.category) ||
        !['Kritis', 'Tinggi', 'Sedang', 'Rendah', 'Info'].includes(f.severity) ||
        !['immediate', 'short_term', 'hardening'].includes(f.priorityBucket) ||
        !text(f.title) ||
        !text(f.titleEn) ||
        !text(f.evidence) ||
        !text(f.evidenceEn) ||
        !text(f.impact) ||
        !text(f.impactEn) ||
        !text(f.remediation) ||
        !text(f.remediationEn) ||
        !text(f.verification) ||
        !text(f.verificationEn) ||
        (f.configSnippet !== undefined && !text(f.configSnippet)) ||
        !text(f.standardRef)
      ) {
        fail();
      }
    }
  }
}
