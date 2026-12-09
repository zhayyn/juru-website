import type {
  AuditCategory,
  CheckStatus,
  ContentVerificationResult,
  DeepDiagnostics,
  GradeLetter,
  PageSpeedMetrics,
  PillarId,
  ScoreCheck,
  ScorePillar,
  Scorecard,
  TechnicalSignals,
} from '../types/audit.ts';

export const SCORE_VERSION = 'juru-score-v2' as const;

export const VALID_AUDIT_CATEGORIES = ['umum', 'peradilan_agama', 'peradilan_umum'] as const;

export function isCourtCategory(category: string): category is 'peradilan_agama' | 'peradilan_umum' {
  return category === 'peradilan_agama' || category === 'peradilan_umum';
}

export const PILLAR_WEIGHTS: Record<AuditCategory, Partial<Record<PillarId, number>>> = {
  umum: {
    performance: 0.3,
    accessibility: 0.2,
    bestPractices: 0.15,
    seo: 0.15,
    security: 0.2,
  },
  peradilan_agama: {
    performance: 0.2,
    accessibility: 0.2,
    bestPractices: 0.1,
    seo: 0.1,
    security: 0.15,
    publicService: 0.25,
  },
  peradilan_umum: {
    performance: 0.2,
    accessibility: 0.2,
    bestPractices: 0.1,
    seo: 0.1,
    security: 0.15,
    publicService: 0.25,
  },
};

export const COURT_SERVICE_PATTERNS: ReadonlyArray<{ id: string; pattern: RegExp }> = [
  { id: 'visi_misi', pattern: /\b(?:visi[\s_-]*(?:dan[\s_-]*)?misi|visi[\s_-]*misi)\b/i },
  { id: 'profil_struktur', pattern: /\b(?:profil|struktur[\s_-]*organisasi|pimpinan|hakim|tentang[\s_-]*(?:pengadilan|kami))\b/i },
  { id: 'lhkpn_lhkasn', pattern: /\b(?:e-?lhkpn|lhkpn|lhkasn)\b|elhkpn/i },
  { id: 'anggaran_dipa', pattern: /\b(?:dipa|anggaran|lkjip|sakip|renstra|realisasi[\s_-]*anggaran)\b/i },
  { id: 'layanan_hukum', pattern: /\b(?:posbakum|prodeo|sidang[\s_-]*keliling|bantuan[\s_-]*hukum)\b/i },
  { id: 'informasi_perkara', pattern: /\b(?:sipp|e[\s_-]*court|jadwal[\s_-]*sidang|penelusuran[\s_-]*perkara)\b/i },
  { id: 'panjar_biaya', pattern: /\b(?:panjar|radius[\s_-]*panggilan|biaya[\s_-]*perkara)\b/i },
  { id: 'maklumat_pelayanan', pattern: /\b(?:maklumat|standar[\s_-]*pelayanan|ptsp)\b/i },
  { id: 'pengaduan_siwas', pattern: /\b(?:pengaduan|siwas|sp4n|lapor|whistleblowing|wbs)\b/i },
  { id: 'survei_skm_ipk', pattern: /\b(?:survei[\s_-]*kepuasan|skm|ipk|ikm|ipak)\b/i },
];

export type ScoreTone = 'good' | 'average' | 'poor' | 'none';

export function roundScore(value: number): number {
  return Math.round(value * 10) / 10;
}

export function estimateCarbonGrams(bytes: number | null | undefined): number | null {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes <= 0) return null;
  return Number(((bytes / (1024 * 1024)) * 0.36).toFixed(2));
}

export function gradeLetter(score: number | null): GradeLetter | null {
  if (score === null || !Number.isFinite(score)) return null;
  if (score >= 90) return 'A';
  if (score >= 80) return 'B';
  if (score >= 70) return 'C';
  if (score >= 55) return 'D';
  return 'E';
}

export function scoreTone(score: number | null): ScoreTone {
  if (score === null || !Number.isFinite(score)) return 'none';
  if (score >= 90) return 'good';
  if (score >= 50) return 'average';
  return 'poor';
}

function truncateValue(value: string | undefined, max = 120): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, max) : null;
}

function isSuccessfulStatus(statusCode: number | null): boolean {
  return statusCode !== null && Number.isInteger(statusCode) && statusCode >= 200 && statusCode < 300;
}

function sanitizeEvidenceUrl(raw: string): string | undefined {
  try {
    const parsed = new URL(raw);
    if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password) return undefined;
    parsed.search = '';
    parsed.hash = '';
    return parsed.href;
  } catch {
    return undefined;
  }
}

export function computeSecurityPillar(
  signals: TechnicalSignals,
  pageUrl: string,
  weight = 0.2,
  deepDiagnostics?: DeepDiagnostics,
): ScorePillar {
  const waf = signals.wafProtection;
  if (!isSuccessfulStatus(signals.statusCode) && !waf?.detected) {
    return {
      id: 'security',
      weight,
      score: null,
      checks: [
        { id: 'https', status: 'na', points: null, maxPoints: 30 },
        { id: 'hsts', status: 'na', points: null, maxPoints: 20 },
        { id: 'csp', status: 'na', points: null, maxPoints: 20 },
        { id: 'nosniff', status: 'na', points: null, maxPoints: 10 },
        { id: 'frameProtection', status: 'na', points: null, maxPoints: 10 },
        { id: 'referrerPolicy', status: 'na', points: null, maxPoints: 10 },
      ],
    };
  }

  let isHttpsFinal = false;
  try {
    isHttpsFinal = new URL(pageUrl).protocol === 'https:';
  } catch {
    isHttpsFinal = false;
  }
  const httpsOk = isHttpsFinal && signals.httpsValid === true;
  const hv = signals.headerValues ?? {};

  // 1. HTTPS (30)
  const httpsCheck: ScoreCheck = {
    id: 'https',
    status: httpsOk ? 'pass' : 'fail',
    points: httpsOk ? 30 : 0,
    maxPoints: 30,
    value: httpsOk,
  };

  // 2. HSTS (20)
  const hstsRaw = truncateValue(hv.hsts);
  const hstsMatch = hstsRaw?.match(/max-age\s*=\s*(\d+)/i);
  const hstsMaxAge = hstsMatch ? Number(hstsMatch[1]) : (!hstsRaw && signals.securityHeaders.hsts ? 15552000 : 0);
  let hstsStatus: CheckStatus = 'fail';
  let hstsPoints = 0;
  if (httpsOk && (hstsMaxAge >= 15552000 || (!hstsRaw && signals.securityHeaders.hsts))) {
    hstsStatus = 'pass';
    hstsPoints = 20;
  } else if (httpsOk && hstsMaxAge > 0) {
    hstsStatus = 'warn';
    hstsPoints = 10;
  }
  const hstsCheck: ScoreCheck = {
    id: 'hsts',
    status: hstsStatus,
    points: hstsPoints,
    maxPoints: 20,
    value: hstsRaw ?? (signals.securityHeaders.hsts ? 'present' : null),
  };

  // 3. CSP (20)
  const cspRaw = truncateValue(hv.csp);
  const cspRoRaw = truncateValue(hv.cspReportOnly);
  const hasCsp = Boolean(cspRaw || signals.securityHeaders.csp);
  let cspStatus: CheckStatus = 'fail';
  let cspPoints = 0;
  if (hasCsp) {
    cspStatus = 'pass';
    cspPoints = 20;
  } else if (cspRoRaw) {
    cspStatus = 'warn';
    cspPoints = 5;
  }
  const cspCheck: ScoreCheck = {
    id: 'csp',
    status: cspStatus,
    points: cspPoints,
    maxPoints: 20,
    value: cspRaw ?? cspRoRaw ?? (signals.securityHeaders.csp ? 'present' : null),
  };

  // 4. X-Content-Type-Options (10)
  const nosniffRaw = truncateValue(hv.xContentTypeOptions);
  const nosniffOk = nosniffRaw
    ? nosniffRaw.toLowerCase() === 'nosniff'
    : signals.securityHeaders.xContentTypeOptions;
  const nosniffCheck: ScoreCheck = {
    id: 'nosniff',
    status: nosniffOk ? 'pass' : 'fail',
    points: nosniffOk ? 10 : 0,
    maxPoints: 10,
    value: nosniffRaw ?? (signals.securityHeaders.xContentTypeOptions ? 'nosniff' : null),
  };

  // 5. Frame protection (10)
  const xfoRaw = truncateValue(hv.xFrameOptions);
  const xfoOk = xfoRaw
    ? ['deny', 'sameorigin'].includes(xfoRaw.toLowerCase())
    : signals.securityHeaders.xFrameOptions;
  const cspFrameAncestors = Boolean(cspRaw && /\bframe-ancestors\b/i.test(cspRaw));
  const frameOk = xfoOk || cspFrameAncestors;
  const frameCheck: ScoreCheck = {
    id: 'frameProtection',
    status: frameOk ? 'pass' : 'fail',
    points: frameOk ? 10 : 0,
    maxPoints: 10,
    value: xfoRaw ?? (cspFrameAncestors ? 'frame-ancestors' : signals.securityHeaders.xFrameOptions ? 'present' : null),
  };

  // 6. Referrer-Policy (10)
  const refRaw = truncateValue(hv.referrerPolicy);
  const refOk = Boolean(refRaw && refRaw.toLowerCase() !== 'unsafe-url');
  const referrerCheck: ScoreCheck = {
    id: 'referrerPolicy',
    status: refOk ? 'pass' : 'fail',
    points: refOk ? 10 : 0,
    maxPoints: 10,
    value: refRaw,
  };

  const checks = [httpsCheck, hstsCheck, cspCheck, nosniffCheck, frameCheck, referrerCheck];
  if (hv.permissionsPolicy !== undefined || deepDiagnostics) {
    const permRaw = truncateValue(hv.permissionsPolicy);
    const permOk = Boolean(permRaw);
    checks.push({
      id: 'permissionsPolicy',
      status: permOk ? 'pass' : 'fail',
      points: permOk ? 5 : 0,
      maxPoints: 5,
      value: permRaw,
    });
    if (deepDiagnostics?.httpRedirectsToHttps != null) {
      const redirOk = deepDiagnostics.httpRedirectsToHttps === true;
      checks.push({
        id: 'httpRedirect',
        status: redirOk ? 'pass' : 'fail',
        points: redirOk ? 5 : 0,
        maxPoints: 5,
        value: redirOk,
      });
    }
    if (deepDiagnostics?.tls) {
      const tls = deepDiagnostics.tls;
      const days = tls.daysRemaining;
      const tlsExpiredOrInvalid = !tls.authorized || (days !== null && days < 0);
      const tlsSoon = tls.authorized && days !== null && days >= 0 && days < 14;
      const tlsStatus: CheckStatus = tlsExpiredOrInvalid ? 'fail' : tlsSoon ? 'warn' : 'pass';
      const tlsPoints = tlsExpiredOrInvalid ? -10 : 0;
      checks.push({
        id: 'tlsHygiene',
        status: tlsStatus,
        points: tlsPoints,
        maxPoints: 0,
        value: tlsExpiredOrInvalid
          ? 'Expired/Invalid'
          : `${tls.protocol || 'TLS'}${days !== null ? ` · ${days}d` : ''}`,
      });
    }
    if (deepDiagnostics?.cookieHygiene) {
      const ch = deepDiagnostics.cookieHygiene;
      const chOk = ch.count === 0 || ch.allHardened === true;
      checks.push({
        id: 'cookieHygiene',
        status: chOk ? 'pass' : 'warn',
        points: null,
        maxPoints: 0,
        value: ch.count === 0 ? 'Stateless' : ch.allHardened ? 'Hardened' : 'Missing flags',
      });
    }
  }
  if (waf?.detected && waf.bonusPoints > 0) {
    checks.push({
      id: 'wafShield',
      status: 'pass',
      points: waf.bonusPoints,
      maxPoints: waf.bonusPoints,
      value: waf.provider || 'Active WAF',
    });
  }
  const positiveScore = checks.reduce((sum, check) => sum + Math.max(0, check.points ?? 0), 0);
  const penaltyScore = checks.reduce((sum, check) => sum + Math.min(0, check.points ?? 0), 0);
  const score = roundScore(Math.max(0, Math.min(100, positiveScore) + penaltyScore));
  return { id: 'security', weight, score, checks };
}

function sanitizePlainText(value: unknown, max = 80): string | null {
  if (typeof value !== 'string') return null;
  const cleaned = value.replace(/[<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
  return cleaned || null;
}

export function computePublicServicePillar(
  links: Array<{ url: string; text: string }> | null,
  weight = 0.25,
  verified?: Record<string, ContentVerificationResult> | null,
): ScorePillar {
  if (verified !== undefined) {
    if (verified === null) {
      return {
        id: 'publicService',
        weight,
        score: null,
        checks: COURT_SERVICE_PATTERNS.map(({ id }) => ({
          id,
          status: 'na',
          points: null,
          maxPoints: 10,
        })),
      };
    }

    let measuredCount = 0;
    let earned = 0;
    const checks: ScoreCheck[] = COURT_SERVICE_PATTERNS.map(({ id }) => {
      const entry = verified[id];
      const status: CheckStatus = entry?.status ?? 'fail';
      const points =
        status === 'pass' ? 10 : status === 'warn' ? 5 : status === 'fail' ? 0 : null;
      if (points !== null) {
        measuredCount += 1;
        earned += points;
      }
      const evidenceUrl = entry?.evidenceUrl ? sanitizeEvidenceUrl(entry.evidenceUrl) : undefined;
      const value = sanitizePlainText(entry?.value ?? null, 80);
      return {
        id,
        status,
        points,
        maxPoints: 10,
        ...(value !== null ? { value } : {}),
        ...(evidenceUrl ? { evidenceUrl } : {}),
      };
    });

    const score = measuredCount > 0 ? roundScore(earned) : null;
    return { id: 'publicService', weight, score, checks };
  }

  if (links === null) {
    return {
      id: 'publicService',
      weight,
      score: null,
      checks: COURT_SERVICE_PATTERNS.map(({ id }) => ({
        id,
        status: 'na',
        points: null,
        maxPoints: 10,
      })),
    };
  }

  let foundCount = 0;
  const checks: ScoreCheck[] = COURT_SERVICE_PATTERNS.map(({ id, pattern }) => {
    let matchUrl: string | undefined;
    for (const link of links) {
      let targetText = link.text;
      try {
        const parsed = new URL(link.url);
        targetText = `${link.text} ${parsed.hostname}${decodeURIComponent(parsed.pathname)}`;
      } catch {
        targetText = `${link.text} ${link.url}`;
      }
      if (pattern.test(targetText)) {
        matchUrl = sanitizeEvidenceUrl(link.url);
        if (matchUrl) break;
      }
    }
    const passed = Boolean(matchUrl);
    if (passed) foundCount += 1;
    return {
      id,
      status: passed ? 'pass' : 'fail',
      points: passed ? 10 : 0,
      maxPoints: 10,
      ...(matchUrl ? { evidenceUrl: matchUrl } : {}),
    };
  });

  const score = roundScore((foundCount / COURT_SERVICE_PATTERNS.length) * 100);
  return { id: 'publicService', weight, score, checks };
}

function thresholdCheck(
  id: string,
  value: number | null,
  goodMax: number,
  avgMax: number,
  displayValue?: string | number | null,
): ScoreCheck {
  if (value === null || !Number.isFinite(value)) {
    return { id, status: 'na', points: null, maxPoints: 0, value: null };
  }
  const status: CheckStatus = value <= goodMax ? 'pass' : value <= avgMax ? 'warn' : 'fail';
  return { id, status, points: null, maxPoints: 0, value: displayValue ?? value };
}

function validScore(score: number | null): score is number {
  return typeof score === 'number' && Number.isFinite(score) && score >= 0 && score <= 100;
}

export interface ScorecardInput {
  category: AuditCategory;
  pageSpeed: PageSpeedMetrics;
  signals: TechnicalSignals;
  pageUrl: string;
  links: Array<{ url: string; text: string }> | null;
  verifiedContent?: Record<string, ContentVerificationResult> | null;
  deepDiagnostics?: DeepDiagnostics;
}

export function computeScorecard(input: ScorecardInput): Scorecard {
  const weights = PILLAR_WEIGHTS[input.category];
  const ps = input.pageSpeed;
  const ts = input.signals;
  const deep = input.deepDiagnostics;
  const pillars: ScorePillar[] = [];

  if (weights.performance !== undefined) {
    const perfChecks: ScoreCheck[] = [
      thresholdCheck('lcp', ps.lcpMs, 2500, 4000, ps.lcpMs !== null ? `${ps.lcpMs} ms` : null),
      thresholdCheck('cls', ps.clsNum, 0.1, 0.25, ps.clsNum !== null ? Number(ps.clsNum.toFixed(3)) : null),
      thresholdCheck('tbt', ps.tbtMs, 200, 600, ps.tbtMs !== null ? `${ps.tbtMs} ms` : null),
      thresholdCheck('fcp', ps.fcpMs, 1800, 3000, ps.fcpMs !== null ? `${ps.fcpMs} ms` : null),
    ];
    if (ps.fieldMetrics?.inpMs != null) {
      perfChecks.push(
        thresholdCheck('inp', ps.fieldMetrics.inpMs, 200, 500, `${ps.fieldMetrics.inpMs} ms`),
      );
    }
    if (deep?.transport) {
      const { httpVersion, compression } = deep.transport;
      const modernProto = httpVersion === 'HTTP/3' || httpVersion === 'HTTP/2';
      const hasComp =
        compression === 'br' ||
        compression === 'zstd' ||
        compression === 'gzip' ||
        compression === 'deflate';
      const transportStatus: CheckStatus =
        modernProto && hasComp
          ? 'pass'
          : httpVersion === 'HTTP/1.1' && compression === 'none'
            ? 'fail'
            : httpVersion || compression
              ? 'warn'
              : 'na';
      perfChecks.push({
        id: 'transport',
        status: transportStatus,
        points: null,
        maxPoints: 0,
        value: `${httpVersion || 'HTTP'} · ${compression || 'none'}`,
      });
    }
    if (ps.totalByteWeight != null && Number.isFinite(ps.totalByteWeight)) {
      const kb = Math.round(ps.totalByteWeight / 1024);
      const carbon = estimateCarbonGrams(ps.totalByteWeight);
      perfChecks.push({
        id: 'payloadCarbon',
        status:
          ps.totalByteWeight <= 1_500_000
            ? 'pass'
            : ps.totalByteWeight <= 3_000_000
              ? 'warn'
              : 'fail',
        points: null,
        maxPoints: 0,
        value: carbon !== null ? `${kb} KB · ~${carbon} g CO2` : `${kb} KB`,
      });
    } else if (deep?.dom?.htmlBytes != null) {
      const kb = Math.round(deep.dom.htmlBytes / 1024);
      perfChecks.push({
        id: 'payloadCarbon',
        status:
          deep.dom.htmlBytes <= 150_000
            ? 'pass'
            : deep.dom.htmlBytes <= 350_000
              ? 'warn'
              : 'fail',
        points: null,
        maxPoints: 0,
        value: `${kb} KB HTML`,
      });
    }
    pillars.push({
      id: 'performance',
      weight: weights.performance,
      score: validScore(ps.performanceScore) ? roundScore(ps.performanceScore) : null,
      checks: perfChecks,
    });
  }

  if (weights.accessibility !== undefined) {
    const langKnown = ts.modernWeb !== undefined;
    const statusKnown = isSuccessfulStatus(ts.statusCode);
    const accChecks: ScoreCheck[] = [
      {
        id: 'lang',
        status: !statusKnown || !langKnown ? 'na' : ts.modernWeb!.hasLangAttribute ? 'pass' : 'fail',
        points: null,
        maxPoints: 0,
        value: langKnown ? ts.modernWeb!.hasLangAttribute : null,
      },
      {
        id: 'viewport',
        status: !statusKnown ? 'na' : ts.hasViewportMeta ? 'pass' : 'fail',
        points: null,
        maxPoints: 0,
        value: statusKnown ? ts.hasViewportMeta : null,
      },
    ];
    if (deep?.dom && deep.dom.imagesTotal > 0) {
      const { imagesTotal, imagesMissingAlt } = deep.dom;
      accChecks.push({
        id: 'imageAlt',
        status: imagesMissingAlt === 0 ? 'pass' : imagesMissingAlt <= 2 ? 'warn' : 'fail',
        points: null,
        maxPoints: 0,
        value: `${imagesTotal - imagesMissingAlt}/${imagesTotal}`,
      });
    }
    pillars.push({
      id: 'accessibility',
      weight: weights.accessibility,
      score: validScore(ps.accessibilityScore) ? roundScore(ps.accessibilityScore) : null,
      checks: accChecks,
    });
  }

  if (weights.bestPractices !== undefined) {
    const hasModern = ts.modernWeb !== undefined && isSuccessfulStatus(ts.statusCode);
    const sriCount = ts.modernWeb?.unverifiedExternalAssets ?? null;
    const bpChecks: ScoreCheck[] = [
      {
        id: 'sri',
        status: !hasModern ? 'na' : sriCount === 0 ? 'pass' : 'warn',
        points: null,
        maxPoints: 0,
        value: hasModern ? sriCount : null,
      },
    ];
    let modernImagesPass = true;
    if (deep?.dom) {
      const modCount = deep.dom.modernImageCount ?? 0;
      const legCount = deep.dom.legacyImageCount ?? 0;
      modernImagesPass = deep.dom.imagesTotal === 0 || legCount === 0 || modCount >= legCount;
      bpChecks.push({
        id: 'modernImages',
        status: modernImagesPass ? 'pass' : 'warn',
        points: null,
        maxPoints: 0,
        value: `WebP/AVIF: ${modCount} · Legacy: ${legCount}`,
      });
    }
    let bpScore = validScore(ps.bestPracticesScore) ? roundScore(ps.bestPracticesScore) : null;
    if (input.category === 'umum' && deep && bpScore !== null) {
      let earned = 0;
      let possible = 0;
      if (deep.transport?.httpVersion) {
        possible += 35;
        if (deep.transport.httpVersion === 'HTTP/3' || deep.transport.httpVersion === 'HTTP/2') {
          earned += 35;
        }
      }
      if (deep.transport?.compression) {
        possible += 30;
        if (deep.transport.compression === 'br' || deep.transport.compression === 'zstd') {
          earned += 30;
        } else if (
          deep.transport.compression === 'gzip' ||
          deep.transport.compression === 'deflate'
        ) {
          earned += 24;
        }
      }
      if (deep.cookieHygiene) {
        possible += 20;
        earned +=
          deep.cookieHygiene.count === 0 || deep.cookieHygiene.allHardened === true ? 20 : 6;
      }
      if (deep.dom) {
        possible += 15;
        earned += modernImagesPass ? 15 : 5;
      }
      if (possible > 0) {
        const modernArchScore = (earned / possible) * 100;
        bpScore = roundScore(bpScore * 0.85 + modernArchScore * 0.15);
      }
    }
    pillars.push({
      id: 'bestPractices',
      weight: weights.bestPractices,
      score: bpScore,
      checks: bpChecks,
    });
  }

  if (weights.seo !== undefined) {
    const statusKnown = isSuccessfulStatus(ts.statusCode);
    const titleLen = ts.title?.trim().length ?? 0;
    const descLen = ts.metaDescription?.trim().length ?? 0;
    const titleStatus: CheckStatus = !statusKnown
      ? 'na'
      : titleLen === 0
        ? 'fail'
        : titleLen >= 10 && titleLen <= 70
          ? 'pass'
          : 'warn';
    const descStatus: CheckStatus = !statusKnown
      ? 'na'
      : ts.metaDescription === undefined
        ? 'na'
        : descLen === 0
          ? 'fail'
          : descLen >= 50 && descLen <= 170
            ? 'pass'
            : 'warn';

    const seoChecks: ScoreCheck[] = [
      { id: 'title', status: titleStatus, points: null, maxPoints: 0, value: statusKnown ? (ts.title ?? null) : null },
      {
        id: 'metaDescription',
        status: descStatus,
        points: null,
        maxPoints: 0,
        value: statusKnown && ts.metaDescription !== undefined ? (ts.metaDescription ?? null) : null,
      },
    ];

    let seoScore = validScore(ps.seoScore) ? roundScore(ps.seoScore) : null;
    if (deep) {
      const canonicalStatus: CheckStatus = deep.dom
        ? deep.dom.canonicalUrl
          ? 'pass'
          : 'fail'
        : 'na';
      const crawlStatus: CheckStatus =
        deep.robots.allowsAll === false
          ? 'fail'
          : deep.robots.present && deep.sitemap.present
            ? 'pass'
            : 'warn';
      const og = deep.dom?.openGraph;
      const socialStatus: CheckStatus = !deep.dom
        ? 'na'
        : og && og.title && og.description && og.image && deep.dom.twitterCard
          ? 'pass'
          : og && (og.title || og.description || og.image || deep.dom.twitterCard)
            ? 'warn'
            : 'fail';
      const structuredStatus: CheckStatus = !deep.dom
        ? 'na'
        : deep.dom.structuredDataTypes.length > 0
          ? 'pass'
          : 'warn';

      seoChecks.push(
        {
          id: 'canonical',
          status: canonicalStatus,
          points: null,
          maxPoints: 0,
          value: deep.dom?.canonicalUrl ?? null,
        },
        {
          id: 'crawlability',
          status: crawlStatus,
          points: null,
          maxPoints: 0,
          value:
            deep.robots.allowsAll === false
              ? 'Blocked'
              : `robots:${deep.robots.present ? 'OK' : '—'} sitemap:${deep.sitemap.present ? 'OK' : '—'}`,
        },
        {
          id: 'socialMeta',
          status: socialStatus,
          points: null,
          maxPoints: 0,
          value: og ? `OG ${[og.title, og.description, og.image].filter(Boolean).length}/3` : null,
        },
        {
          id: 'structuredData',
          status: structuredStatus,
          points: null,
          maxPoints: 0,
          value: deep.dom?.structuredDataTypes[0] ?? null,
        },
      );
      if (deep.llmsTxt) {
        seoChecks.push({
          id: 'llmsTxt',
          status: deep.llmsTxt.present ? 'pass' : 'warn',
          points: null,
          maxPoints: 0,
          value: deep.llmsTxt.present ? `${deep.llmsTxt.bytes ?? 0} B` : null,
        });
      }

      if (input.category === 'umum' && seoScore !== null) {
        let earnedDisc = 0;
        let possibleDisc = 0;
        if (canonicalStatus !== 'na') {
          possibleDisc += 25;
          if (canonicalStatus === 'pass') earnedDisc += 25;
        }
        possibleDisc += 25;
        if (crawlStatus === 'pass') earnedDisc += 25;
        else if (crawlStatus === 'warn') earnedDisc += 12;
        if (socialStatus !== 'na') {
          possibleDisc += 25;
          if (socialStatus === 'pass') earnedDisc += 25;
          else if (socialStatus === 'warn') earnedDisc += 12;
        }
        if (structuredStatus !== 'na') {
          possibleDisc += 25;
          if (structuredStatus === 'pass') earnedDisc += 25;
        }
        if (possibleDisc > 0) {
          const baseDisc = (earnedDisc / possibleDisc) * 100;
          const withLlms = Math.min(100, baseDisc + (deep.llmsTxt?.present ? 10 : 0));
          seoScore = roundScore(ps.seoScore! * 0.85 + withLlms * 0.15);
        }
      }
    }

    pillars.push({
      id: 'seo',
      weight: weights.seo,
      score: seoScore,
      checks: seoChecks,
    });
  }

  if (weights.security !== undefined) {
    pillars.push(computeSecurityPillar(ts, input.pageUrl, weights.security, deep));
  }

  if (weights.publicService !== undefined) {
    pillars.push(computePublicServicePillar(input.links, weights.publicService, input.verifiedContent));
  }

  const rawComplete = pillars.every((pillar) => pillar.score !== null);
  const measuredWeight = pillars.reduce((sum, pillar) => sum + (pillar.score !== null ? pillar.weight : 0), 0);
  const wafBlocked = Boolean(ts.wafProtection?.blockedProbe);
  const coreMeasured = pillars
    .filter((p) => p.id !== 'publicService')
    .every((p) => p.score !== null);
  const normalizedByWaf = !rawComplete && wafBlocked && coreMeasured && measuredWeight >= 0.7;
  const complete = rawComplete || normalizedByWaf;
  const coverage = Math.round(measuredWeight * 100);
  const total = rawComplete
    ? roundScore(pillars.reduce((sum, pillar) => sum + (pillar.score ?? 0) * pillar.weight, 0))
    : normalizedByWaf
      ? roundScore(
          pillars.reduce((sum, pillar) => sum + (pillar.score ?? 0) * pillar.weight, 0) /
            measuredWeight,
        )
      : null;

  return {
    version: SCORE_VERSION,
    category: input.category,
    total,
    grade: gradeLetter(total),
    coverage,
    complete,
    ...(normalizedByWaf ? { normalizedByWaf: true } : {}),
    pillars,
  };
}
