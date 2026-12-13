import type { AdSenseConfig } from '../server/adsenseConfig.ts';
import { buildAdsTxt } from '../server/adsenseConfig.ts';
import type { AuditStorageResult } from '../server/auditStore.ts';
import { extractPageLinks } from '../server/checklist.ts';
import { AUDIT_REPORT_UUID_RE } from '../server/reportValidation.ts';
import type { MonthlyRankingStore, RankingFilterCategory } from '../server/monthlyRanking.ts';
import { combinePageSpeedMetrics } from '../server/pageSpeed.ts';
import { buildMeasuredReport } from '../server/report.ts';
import {
  COURT_SERVICE_PATTERNS,
  VALID_AUDIT_CATEGORIES,
  computePublicServicePillar,
  computeSecurityPillar,
  gradeLetter,
  isCourtCategory,
} from '../src/scoring/juruScore.ts';
import type {
  AuditCategory,
  AuditErrorCode,
  AuditReport,
  AuditStepId,
  AuditStrategy,
  AuditStreamEvent,
  ContentVerificationResult,
  CourtDirectoryEntry,
  CourtType,
  DailyQuotaStatus,
  DeepDiagnostics,
  DualDeviceScores,
  PageSpeedMetrics,
  PublicAppConfig,
  RankingPosition,
  TechnicalSignals,
} from '../src/types/audit.ts';
import { normalizeDomain, normalizeUrl } from '../src/utils/auditLogic.ts';
import { buildImprovementPlan } from '../src/utils/recommendations.ts';

export interface AsyncAuditRankingStore {
  record(report: AuditReport): Promise<{ ranked: boolean }>;
  monthly(category?: RankingFilterCategory, month?: string, limit?: number): ReturnType<MonthlyRankingStore['monthly']> extends infer R ? Promise<R> : never;
  getDomainSummary(domain: string, category?: RankingFilterCategory, month?: string): ReturnType<MonthlyRankingStore['getDomainSummary']> extends infer R ? Promise<R> : never;
  getDomainRank(domain: string, month?: string): Promise<RankingPosition | null>;
  listAuditedDomains(categories: AuditCategory[], month?: string): ReturnType<MonthlyRankingStore['listAuditedDomains']> extends infer R ? Promise<R> : never;
  currentMonth(): string;
}

export interface AsyncDailyQuotaStore {
  getStatus(domain: string, category: AuditCategory, strategy: AuditStrategy): Promise<{
    status: DailyQuotaStatus;
    lastReport: AuditReport | null;
    lastAuditedAtMs: number | null;
  }>;
  recordAudit(report: AuditReport, consumeQuota: boolean): Promise<DailyQuotaStatus>;
}

export interface WebsiteWorkerDeps {
  validate(url: string): Promise<unknown>;
  probe(url: string): Promise<{ url: string; html?: string; technicalSignals: TechnicalSignals }>;
  deepInspect?(
    url: string,
    html?: string,
    opts?: { onSitemapUrls?: (urls: string[]) => void },
  ): Promise<DeepDiagnostics>;
  verifyContent?(input: {
    finalUrl: string;
    html?: string;
    sitemapUrls?: string[];
  }): Promise<Record<string, ContentVerificationResult> | null>;
  measure(url: string, strategy: AuditStrategy): Promise<PageSpeedMetrics>;
  persist?(report: AuditReport): Promise<AuditStorageResult>;
  readSaved?(id: string): Promise<AuditReport | null>;
  ranking?: AsyncAuditRankingStore;
  dailyQuota?: AsyncDailyQuotaStore;
  courtsDirectory?: CourtDirectoryEntry[];
  adsense: AdSenseConfig;
  analyticsProxy?: (action: 'status' | 'consent' | 'visit' | 'withdraw', request: Request) => Promise<Response>;
}

export interface WebsiteWorkerOptions {
  allowedHosts?: string[];
  maxPerWindow?: number;
  maxConcurrent?: number;
  maxDailyAudits?: number;
  cacheTtlMs?: number;
  cooldownMs?: number;
  publicReportsEnabled?: boolean;
  publicConfig: PublicAppConfig;
  now?: () => number;
}

const DOMAIN_RE =
  /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const ANALYTICS_PATH_RE = /^\/_juru\/analytics\/(status|consent|visit|withdraw)$/;
const READ_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const WRITE_METHODS = new Set(['POST', 'OPTIONS']);
const MAX_JSON_BODY_BYTES = 8 * 1024;
const utf8Encoder = new TextEncoder();

const PRODUCTION_CSP =
  "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; font-src 'self' data:; frame-ancestors 'none'; base-uri 'self'; form-action 'self'";

const ADSENSE_CSP =
  "default-src 'self'; " +
  "img-src 'self' data: https:; " +
  "style-src 'self' 'unsafe-inline'; " +
  "script-src 'self' https://pagead2.googlesyndication.com https://partner.googleadservices.com https://tpc.googlesyndication.com https://www.googletagservices.com https://ep1.adtrafficquality.google https://ep2.adtrafficquality.google https://fundingchoicesmessages.google.com; " +
  "frame-src 'self' https://googleads.g.doubleclick.net https://tpc.googlesyndication.com https://ep1.adtrafficquality.google https://ep2.adtrafficquality.google https://www.google.com https://fundingchoicesmessages.google.com; " +
  "connect-src 'self' https://pagead2.googlesyndication.com https://googleads.g.doubleclick.net https://ep1.adtrafficquality.google https://ep2.adtrafficquality.google https://fundingchoicesmessages.google.com; " +
  "font-src 'self' data: https://fonts.gstatic.com; " +
  "object-src 'none'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'";

function isValidRankingCategory(raw: string): raw is RankingFilterCategory {
  return (
    raw === 'all' ||
    raw === 'peradilan' ||
    VALID_AUDIT_CATEGORIES.includes(raw as AuditCategory)
  );
}

function escapeXml(value: string): string {
  return value.replace(/[<>&'"]/g, (ch) =>
    ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[ch] ?? ch),
  );
}

function buildBadgeSvg(domain: string, score: number | null, grade: string | null): string {
  const label = domain ? `Juru · ${domain.slice(0, 32)}` : 'Juru Score';
  const value = score !== null && grade ? `${score.toFixed(1)} ${grade}` : '—';
  const color =
    score === null ? '#64748b' : score >= 90 ? '#2563eb' : score >= 50 ? '#7c3aed' : '#e11d48';
  const labelWidth = Math.max(76, label.length * 6.5 + 16);
  const valueWidth = Math.max(46, value.length * 7.2 + 16);
  const totalWidth = Math.round(labelWidth + valueWidth);
  const lx = Math.round(labelWidth / 2);
  const vx = Math.round(labelWidth + valueWidth / 2);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${totalWidth}" height="20" role="img" aria-label="${escapeXml(label)}: ${escapeXml(value)}">
  <clipPath id="r"><rect width="${totalWidth}" height="20" rx="4" fill="#fff"/></clipPath>
  <g clip-path="url(#r)">
    <rect width="${Math.round(labelWidth)}" height="20" fill="#0f172a"/>
    <rect x="${Math.round(labelWidth)}" width="${Math.round(valueWidth)}" height="20" fill="${color}"/>
  </g>
  <g fill="#fff" text-anchor="middle" font-family="ui-sans-serif,system-ui,-apple-system,sans-serif" font-size="11" font-weight="600">
    <text x="${lx}" y="14">${escapeXml(label)}</text>
    <text x="${vx}" y="14">${escapeXml(value)}</text>
  </g>
</svg>`;
}

function applySecurityHeaders(response: Response, adsenseEnabled: boolean, isApi: boolean): Response {
  const headers = new Headers(response.headers);
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  headers.set('X-Frame-Options', 'DENY');
  headers.set('Content-Security-Policy', adsenseEnabled ? ADSENSE_CSP : PRODUCTION_CSP);
  if (isApi && !headers.has('Cache-Control')) {
    headers.set('Cache-Control', 'no-store');
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

function jsonError(
  status: number,
  code: AuditErrorCode,
  error: string,
  extraHeaders?: Record<string, string>,
): Response {
  return Response.json(
    { code, error },
    {
      status,
      headers: {
        'Cache-Control': 'no-store',
        ...(extraHeaders ?? {}),
      },
    },
  );
}

async function readJsonBody(request: Request): Promise<Record<string, unknown>> {
  const raw = await request.text();
  if (utf8Encoder.encode(raw).byteLength > MAX_JSON_BODY_BYTES) {
    throw Object.assign(new Error('Payload too large'), { status: 413 });
  }
  const parsed: unknown = JSON.parse(raw);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw Object.assign(new Error('Invalid JSON'), { status: 400 });
  }
  return parsed as Record<string, unknown>;
}

export function createWebsiteWorkerHandler(deps: WebsiteWorkerDeps, options: WebsiteWorkerOptions) {
  const now = options.now ?? Date.now;
  const maxConcurrent = options.maxConcurrent ?? 2;
  const maxDailyAudits = options.maxDailyAudits ?? 50;
  const cacheTtlMs = options.cacheTtlMs ?? 15 * 60 * 1000;
  const cooldownMs = options.cooldownMs ?? 120_000;
  const maxPerWindow = options.maxPerWindow ?? 5;
  const allowedHosts = options.allowedHosts ?? [];

  const cache = new Map<string, { expires: number; report: AuditReport }>();
  const inFlight = new Map<
    string,
    Promise<{ report: AuditReport; quota?: DailyQuotaStatus; rankingPosition?: RankingPosition | null }>
  >();
  const rateHits = new Map<string, { count: number; until: number }>();
  let daily = { day: '', count: 0 };

  async function runAudit(
    url: string,
    category: AuditCategory,
    strategy: AuditStrategy,
    emit: (event: AuditStreamEvent) => void,
  ): Promise<{ report: AuditReport; quota?: DailyQuotaStatus; rankingPosition?: RankingPosition | null }> {
    let currentStep: AuditStepId = 'resolve';
    const step = (
      id: AuditStepId,
      status: 'running' | 'done' | 'skipped' | 'failed',
      progress: number,
      data?: Record<string, unknown>,
    ) => {
      currentStep = id;
      emit({ type: 'step', step: id, status, progress, ...(data ? { data } : {}) });
    };

    try {
      step('resolve', 'running', 5, { host: new URL(url).hostname });
      await deps.validate(url);
      step('resolve', 'done', 12, { host: new URL(url).hostname });

      step('fetch', 'running', 18);
      const probe = await deps.probe(url);
      step('fetch', 'done', 28, {
        status: probe.technicalSignals.statusCode,
        ms: probe.technicalSignals.responseTimeMs,
        https: probe.technicalSignals.httpsValid,
        finalUrl: probe.url,
        waf: probe.technicalSignals.wafProtection?.detected
          ? probe.technicalSignals.wafProtection.provider
          : null,
      });

      step('security', 'running', 32);
      const secPillar = computeSecurityPillar(probe.technicalSignals, probe.url);
      const secPassed = secPillar.checks.filter((c) => c.status === 'pass').length;
      step('security', 'done', 40, {
        score: secPillar.score,
        passed: secPassed,
        total: secPillar.checks.length,
        waf: probe.technicalSignals.wafProtection?.detected ?? false,
      });

      step('content', 'running', 45);
      let deepDiagnostics: DeepDiagnostics | undefined;
      let sitemapUrls: string[] = [];
      if (deps.deepInspect) {
        try {
          deepDiagnostics = await deps.deepInspect(probe.url, probe.html, {
            onSitemapUrls: (urls) => {
              sitemapUrls = urls;
            },
          });
        } catch {
          deepDiagnostics = undefined;
        }
      }

      let verifiedContent: Record<string, ContentVerificationResult> | null | undefined;
      if (isCourtCategory(category)) {
        let found = 0;
        let verifiable = false;
        if (probe.technicalSignals.wafProtection?.blockedProbe) {
          verifiedContent = null;
          found = 0;
          verifiable = false;
        } else if (deps.verifyContent) {
          try {
            verifiedContent = await deps.verifyContent({
              finalUrl: probe.url,
              html: probe.html,
              sitemapUrls,
            });
          } catch {
            verifiedContent = null;
          }
          const psPillar = computePublicServicePillar(null, undefined, verifiedContent ?? null);
          found = psPillar.checks.filter((c) => c.status === 'pass').length;
          verifiable = psPillar.score !== null;
        } else {
          const extracted = extractPageLinks(probe.html, probe.url);
          const psPillar = computePublicServicePillar(extracted.reliable ? extracted.links : null);
          found = psPillar.checks.filter((c) => c.status === 'pass').length;
          verifiable = extracted.reliable;
        }
        step('content', 'done', 56, {
          found,
          total: COURT_SERVICE_PATTERNS.length,
          verifiable,
          wafBlocked: Boolean(probe.technicalSignals.wafProtection?.blockedProbe),
          verifiedLive: Boolean(deps.verifyContent),
          ...(deepDiagnostics
            ? { tls: Boolean(deepDiagnostics.tls?.authorized), robots: deepDiagnostics.robots.present }
            : {}),
        });
      } else {
        step('content', 'done', 56, {
          title: Boolean(probe.technicalSignals.title),
          description: Boolean(probe.technicalSignals.metaDescription),
          lang: Boolean(probe.technicalSignals.modernWeb?.hasLangAttribute),
          viewport: Boolean(probe.technicalSignals.hasViewportMeta),
          ...(deepDiagnostics
            ? { tls: Boolean(deepDiagnostics.tls?.authorized), robots: deepDiagnostics.robots.present }
            : {}),
        });
      }

      step(
        'lighthouse',
        'running',
        60,
        strategy === 'COMBINED' ? { completedDevices: 0, totalDevices: 2 } : undefined,
      );
      let pageSpeed: PageSpeedMetrics;
      let deviceScores: DualDeviceScores | undefined;

      if (strategy === 'COMBINED') {
        let completedDevices = 0;
        const measureSide = async (side: 'MOBILE' | 'DESKTOP') => {
          const res = await deps.measure(probe.url, side);
          completedDevices += 1;
          if (completedDevices === 1) {
            step('lighthouse', 'running', 76, {
              completedDevices: 1,
              totalDevices: 2,
              lastDevice: side,
            });
          }
          return res;
        };
        const [mobileRes, desktopRes] = await Promise.all([
          measureSide('MOBILE'),
          measureSide('DESKTOP'),
        ]);
        const merged = combinePageSpeedMetrics(mobileRes, desktopRes);
        pageSpeed = merged.combined;
        deviceScores = merged.deviceScores;
      } else {
        pageSpeed = await deps.measure(probe.url, strategy);
      }

      const allNull = [
        pageSpeed.performanceScore,
        pageSpeed.accessibilityScore,
        pageSpeed.bestPracticesScore,
        pageSpeed.seoScore,
      ].every((v) => v === null);
      if (allNull) {
        step('lighthouse', 'failed', 90, { reason: pageSpeed.fetchWarning || 'Unavailable' });
      } else {
        step('lighthouse', 'done', 90, {
          performance: pageSpeed.performanceScore,
          accessibility: pageSpeed.accessibilityScore,
          bestPractices: pageSpeed.bestPracticesScore,
          seo: pageSpeed.seoScore,
          source: pageSpeed.source,
          ...(deviceScores
            ? { mobile: deviceScores.mobile.overall, desktop: deviceScores.desktop.overall }
            : {}),
        });
      }

      step('score', 'running', 93);
      const report = buildMeasuredReport({
        url: probe.url,
        category,
        strategy,
        html: probe.html,
        technicalSignals: probe.technicalSignals,
        pageSpeed,
        deepDiagnostics,
        verifiedContent,
        deviceScores,
      });
      report.aiStatus = 'Tidak digunakan';
      step('score', 'done', 96, { total: report.totalScore, grade: report.scorecard?.grade ?? null });

      step('save', 'running', 98);
      const response: AuditReport & { improvementPlan: ReturnType<typeof buildImprovementPlan> } = {
        ...report,
        improvementPlan: buildImprovementPlan(report),
        storage: { status: 'disabled', message: 'Penyimpanan server tidak diaktifkan.' },
      };

      if (deps.persist) {
        try {
          response.storage = await deps.persist(response);
        } catch {
          response.storage = {
            status: 'failed',
            backend: 'sqlite',
            message: 'Laporan belum tersimpan; simpan PDF dan coba audit kembali setelah cache berakhir.',
          };
        }
      }

      let ranked = false;
      let rankingPosition: RankingPosition | null = null;
      if (deps.ranking) {
        try {
          ranked = (await deps.ranking.record(response)).ranked;
          rankingPosition = await deps.ranking.getDomainRank(response.domain);
        } catch {
          ranked = false;
          rankingPosition = null;
        }
      }

      let quotaStatus: DailyQuotaStatus | undefined;
      if (deps.dailyQuota) {
        try {
          const consumeQuota = response.pageSpeed.source !== 'server_probe';
          quotaStatus = await deps.dailyQuota.recordAudit(response, consumeQuota);
        } catch {
          quotaStatus = undefined;
        }
      }

      step('save', 'done', 100, { ranked, storage: response.storage?.status ?? 'disabled' });
      emit({
        type: 'report',
        report: response,
        ...(quotaStatus ? { quota: quotaStatus } : {}),
        ...(rankingPosition ? { rankingPosition } : {}),
      });
      return { report: response, quota: quotaStatus, rankingPosition };
    } catch (err) {
      emit({ type: 'step', step: currentStep, status: 'failed' });
      emit({
        type: 'error',
        code: 'target_failed',
        error:
          'Target tidak valid atau pemeriksaan gagal. Hanya halaman publik HTTP/HTTPS tanpa parameter/fragmen didukung.',
      });
      throw err;
    }
  }

  async function handleApi(
    request: Request,
    url: URL,
    waitUntil?: (p: Promise<unknown>) => void,
  ): Promise<Response> {
    const pathname = url.pathname;
    const method = request.method.toUpperCase();

    if (method === 'GET' && pathname === '/api/health') {
      return Response.json({ status: 'ok', methodology: 'juru-score-v2' });
    }

    const reqHost = request.headers.get('host') || url.host || '';
    if (allowedHosts.length > 0 && !allowedHosts.includes(reqHost)) {
      return jsonError(403, 'host_forbidden', 'Host tidak diizinkan.');
    }

    const origin = request.headers.get('origin');
    if (
      request.headers.get('sec-fetch-site') === 'cross-site' ||
      (origin && !['http://' + reqHost, 'https://' + reqHost].includes(origin))
    ) {
      return jsonError(403, 'cross_origin', 'Permintaan lintas origin ditolak.');
    }

    if (method === 'GET' && pathname === '/api/public-config') {
      return Response.json(options.publicConfig);
    }

    if (method === 'GET' && pathname === '/api/rankings') {
      const rawCat = (url.searchParams.get('category') || '').trim() || 'all';
      if (!isValidRankingCategory(rawCat)) {
        return jsonError(400, 'invalid_input', 'Kategori peringkat tidak valid.');
      }
      const currentMonth =
        deps.ranking?.currentMonth() ?? new Date(now()).toISOString().slice(0, 7);
      const rawMonth = (url.searchParams.get('month') || '').trim() || currentMonth;
      if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(rawMonth) || rawMonth > currentMonth) {
        return jsonError(400, 'invalid_input', 'Bulan peringkat tidak valid atau di masa depan.');
      }
      if (!deps.ranking) {
        return Response.json({
          enabled: false,
          month: rawMonth,
          category: rawCat,
          months: [currentMonth],
          entries: [],
          total: 0,
        });
      }
      const data = await deps.ranking.monthly(rawCat, rawMonth);
      return Response.json({ enabled: true, ...data });
    }

    if (method === 'GET' && pathname === '/api/courts') {
      const baseEntries = deps.courtsDirectory ?? [];
      const liveList = deps.ranking
        ? await deps.ranking.listAuditedDomains(['peradilan_agama', 'peradilan_umum'])
        : [];
      const liveMap = new Map<
        string,
        { siteName: string; category: AuditCategory; score: number; grade: NonNullable<CourtDirectoryEntry['grade']> }
      >();
      for (const item of liveList) {
        liveMap.set(item.domain, {
          siteName: item.siteName,
          category: item.category,
          score: item.score,
          grade: item.grade,
        });
      }

      const merged: CourtDirectoryEntry[] = [];
      const seen = new Set<string>();
      for (const entry of baseEntries) {
        const live = liveMap.get(entry.domain);
        seen.add(entry.domain);
        merged.push({
          ...entry,
          ...(live ? { score: live.score, grade: live.grade } : {}),
        });
      }

      const inferCourtType = (domain: string): CourtType | null => {
        if (/^pta-/.test(domain)) return 'PTA';
        if (/^pt-/.test(domain)) return 'PT';
        if (/^ms-/.test(domain))
          return domain.includes('aceh.go.id') && domain === 'ms-aceh.go.id' ? 'PTA' : 'MS';
        if (/^pa-/.test(domain)) return 'PA';
        if (/^pn-/.test(domain)) return 'PN';
        return null;
      };

      for (const item of liveList) {
        if (seen.has(item.domain)) continue;
        const inferred = inferCourtType(item.domain);
        if (!inferred) continue;
        const category = inferred === 'PN' || inferred === 'PT' ? 'peradilan_umum' : 'peradilan_agama';
        merged.push({
          name: item.siteName || item.domain,
          domain: item.domain,
          type: inferred,
          city: '',
          province: '',
          category,
          score: item.score,
          grade: item.grade,
        });
      }

      merged.sort((a, b) => a.name.localeCompare(b.name, 'id'));
      return Response.json({ entries: merged, total: merged.length });
    }

    if (method === 'GET' && pathname === '/api/badge.svg') {
      const rawDomain = (url.searchParams.get('domain') || '')
        .trim()
        .toLowerCase()
        .replace(/^www\./, '');
      const rawCat = (url.searchParams.get('category') || '').trim() || 'all';
      if (!DOMAIN_RE.test(rawDomain) || !isValidRankingCategory(rawCat)) {
        return new Response(buildBadgeSvg('invalid', null, null), {
          status: 400,
          headers: { 'Content-Type': 'image/svg+xml; charset=utf-8' },
        });
      }
      const summary =
        (await deps.ranking?.getDomainSummary(rawDomain, rawCat as RankingFilterCategory)) ??
        (await deps.ranking?.getDomainSummary(rawDomain, 'all')) ??
        null;
      return new Response(
        buildBadgeSvg(
          rawDomain,
          summary?.score ?? null,
          summary ? (gradeLetter(summary.score) ?? summary.grade) : null,
        ),
        {
          status: 200,
          headers: {
            'Content-Type': 'image/svg+xml; charset=utf-8',
            'Cache-Control': 'public, max-age=300',
          },
        },
      );
    }

    if (method === 'GET' && pathname.startsWith('/api/reports/')) {
      const id = decodeURIComponent(pathname.slice('/api/reports/'.length));
      if (!options.publicReportsEnabled || !deps.readSaved) {
        return jsonError(404, 'invalid_input', 'Endpoint tidak tersedia.');
      }
      if (!AUDIT_REPORT_UUID_RE.test(id)) {
        return jsonError(400, 'invalid_input', 'ID laporan tidak valid.');
      }
      try {
        const report = await deps.readSaved(id);
        if (!report) {
          return jsonError(
            404,
            'invalid_input',
            'Laporan tidak ditemukan atau sudah melewati retensi.',
          );
        }
        return Response.json(report);
      } catch {
        return jsonError(503, 'server_error', 'Penyimpanan sementara tidak tersedia.');
      }
    }

    if (method === 'POST' && pathname === '/api/audit/analyze') {
      const ip =
        request.headers.get('cf-connecting-ip') ||
        request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
        'unknown';
      const t = now();
      for (const [k, v] of rateHits) {
        if (v.until < t) rateHits.delete(k);
      }
      if (rateHits.size >= 1000 && !rateHits.has(ip)) {
        return jsonError(503, 'busy', 'Antrean penuh.');
      }
      const rateEntry = rateHits.get(ip) || { count: 0, until: t + 60_000 };
      rateEntry.count += 1;
      rateHits.set(ip, rateEntry);
      if (rateEntry.count > maxPerWindow) {
        return jsonError(
          429,
          'rate_limited',
          'Batas audit tercapai; coba lagi setelah satu menit.',
          { 'Retry-After': '60' },
        );
      }

      let body: Record<string, unknown>;
      try {
        body = await readJsonBody(request);
      } catch (err) {
        const status =
          err && typeof err === 'object' && 'status' in err && err.status === 413 ? 413 : 400;
        return jsonError(
          status,
          'invalid_input',
          status === 413 ? 'Permintaan terlalu besar.' : 'Permintaan tidak valid atau server gagal memproses.',
        );
      }

      const wantsStream = (request.headers.get('accept') || '').includes('application/x-ndjson');
      if (
        Object.keys(body).some((k) => !['url', 'category', 'strategy', 'forceRefresh'].includes(k))
      ) {
        return jsonError(
          400,
          'invalid_input',
          'Kirim hanya URL, kategori dan strategi; skor hanya dihitung oleh server.',
        );
      }

      const strategyVal = body.strategy === undefined ? 'COMBINED' : body.strategy;
      if (
        typeof body.url !== 'string' ||
        body.url.length > 2048 ||
        !VALID_AUDIT_CATEGORIES.includes(body.category as AuditCategory) ||
        !['COMBINED', 'MOBILE', 'DESKTOP'].includes(String(strategyVal)) ||
        (body.forceRefresh !== undefined && typeof body.forceRefresh !== 'boolean')
      ) {
        return jsonError(400, 'invalid_input', 'URL, kategori atau strategi tidak valid.');
      }

      let normalizedUrl: string;
      let domain: string;
      try {
        normalizedUrl = normalizeUrl(body.url);
        domain = normalizeDomain(normalizedUrl);
      } catch {
        return jsonError(
          400,
          'invalid_input',
          'Target tidak valid atau pemeriksaan gagal. Hanya halaman publik HTTP/HTTPS tanpa parameter/fragmen didukung.',
        );
      }

      const category = body.category as AuditCategory;
      const strategy = strategyVal as AuditStrategy;
      const forceRefresh = body.forceRefresh === true;
      const cacheKey = `${normalizedUrl}|${category}|${strategy}`;

      const quotaLookup = deps.dailyQuota
        ? await deps.dailyQuota.getStatus(domain, category, strategy)
        : undefined;

      if (quotaLookup?.status.limitReached && quotaLookup.lastReport) {
        const servedQuota: DailyQuotaStatus = { ...quotaLookup.status, servedFromLastResult: true };
        const rankingPosition = (await deps.ranking?.getDomainRank(domain)) ?? null;
        if (wantsStream) {
          const line =
            JSON.stringify({
              type: 'report',
              report: quotaLookup.lastReport,
              cached: true,
              quota: servedQuota,
              ...(rankingPosition ? { rankingPosition } : {}),
            } satisfies AuditStreamEvent) + '\n';
          return new Response(line, {
            status: 200,
            headers: {
              'Content-Type': 'application/x-ndjson; charset=utf-8',
              'Cache-Control': 'no-store',
            },
          });
        }
        return Response.json(quotaLookup.lastReport);
      }

      const stored = cache.get(cacheKey);
      const withinCooldown =
        cooldownMs > 0 &&
        quotaLookup?.lastAuditedAtMs != null &&
        now() - quotaLookup.lastAuditedAtMs < cooldownMs;

      if (stored && stored.expires > now() && (!forceRefresh || withinCooldown)) {
        const rankingPosition = (await deps.ranking?.getDomainRank(domain)) ?? null;
        if (wantsStream) {
          const line =
            JSON.stringify({
              type: 'report',
              report: stored.report,
              cached: true,
              ...(quotaLookup ? { quota: quotaLookup.status } : {}),
              ...(rankingPosition ? { rankingPosition } : {}),
            } satisfies AuditStreamEvent) + '\n';
          return new Response(line, {
            status: 200,
            headers: {
              'Content-Type': 'application/x-ndjson; charset=utf-8',
              'Cache-Control': 'no-store',
            },
          });
        }
        return Response.json(stored.report);
      }

      if (inFlight.has(cacheKey)) {
        const pending = inFlight.get(cacheKey)!;
        if (!wantsStream) {
          try {
            const outcome = await pending;
            return Response.json(outcome.report);
          } catch {
            return jsonError(
              400,
              'target_failed',
              'Target tidak valid atau pemeriksaan gagal. Hanya halaman publik HTTP/HTTPS tanpa parameter/fragmen didukung.',
            );
          }
        }
        const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>();
        const writer = writable.getWriter();
        const streamTask = (async () => {
          const pingTimer = setInterval(() => {
            void writer
              .write(utf8Encoder.encode(JSON.stringify({ type: 'ping' } satisfies AuditStreamEvent) + '\n'))
              .catch(() => undefined);
          }, 10_000);
          try {
            const outcome = await pending;
            const rankPos =
              outcome.rankingPosition ?? (await deps.ranking?.getDomainRank(domain)) ?? null;
            await writer.write(
              utf8Encoder.encode(
                JSON.stringify({
                  type: 'report',
                  report: outcome.report,
                  cached: true,
                  ...(outcome.quota ? { quota: outcome.quota } : {}),
                  ...(rankPos ? { rankingPosition: rankPos } : {}),
                } satisfies AuditStreamEvent) + '\n',
              ),
            );
          } catch {
            await writer
              .write(
                utf8Encoder.encode(
                  JSON.stringify({
                    type: 'error',
                    code: 'target_failed',
                    error:
                      'Target tidak valid atau pemeriksaan gagal. Hanya halaman publik HTTP/HTTPS tanpa parameter/fragmen didukung.',
                  } satisfies AuditStreamEvent) + '\n',
                ),
              )
              .catch(() => undefined);
          } finally {
            clearInterval(pingTimer);
            await writer.close().catch(() => undefined);
          }
        })();
        waitUntil?.(streamTask);
        return new Response(readable, {
          status: 200,
          headers: {
            'Content-Type': 'application/x-ndjson; charset=utf-8',
            'Cache-Control': 'no-store',
          },
        });
      }

      if (inFlight.size >= maxConcurrent) {
        return jsonError(503, 'busy', 'Pemeriksa sedang penuh; coba lagi sebentar.', {
          'Retry-After': '30',
        });
      }

      const day = new Date(now()).toISOString().slice(0, 10);
      if (daily.day !== day) daily = { day, count: 0 };
      if (daily.count >= maxDailyAudits) {
        return jsonError(
          429,
          'daily_quota',
          'Kuota pilot harian tercapai; coba lagi besok (UTC).',
          { 'Retry-After': '3600' },
        );
      }
      daily.count += 1;

      if (!wantsStream) {
        const work = (async () => {
          const outcome = await runAudit(normalizedUrl, category, strategy, () => undefined);
          if (cache.size >= 100) cache.delete(cache.keys().next().value!);
          cache.set(cacheKey, { expires: now() + cacheTtlMs, report: outcome.report });
          return outcome;
        })();
        inFlight.set(cacheKey, work);
        try {
          const outcome = await work;
          return Response.json(outcome.report);
        } catch {
          return jsonError(
            400,
            'target_failed',
            'Target tidak valid atau pemeriksaan gagal. Hanya halaman publik HTTP/HTTPS tanpa parameter/fragmen didukung.',
          );
        } finally {
          inFlight.delete(cacheKey);
        }
      }

      const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>();
      const writer = writable.getWriter();
      const writeEvent = (ev: AuditStreamEvent) => {
        void writer.write(utf8Encoder.encode(JSON.stringify(ev) + '\n')).catch(() => undefined);
      };

      const work = (async () => {
        const pingTimer = setInterval(() => writeEvent({ type: 'ping' }), 10_000);
        try {
          const outcome = await runAudit(normalizedUrl, category, strategy, writeEvent);
          if (cache.size >= 100) cache.delete(cache.keys().next().value!);
          cache.set(cacheKey, { expires: now() + cacheTtlMs, report: outcome.report });
          return outcome;
        } finally {
          clearInterval(pingTimer);
          await writer.close().catch(() => undefined);
          inFlight.delete(cacheKey);
        }
      })();
      inFlight.set(cacheKey, work);
      waitUntil?.(work.catch(() => undefined));

      return new Response(readable, {
        status: 200,
        headers: {
          'Content-Type': 'application/x-ndjson; charset=utf-8',
          'Cache-Control': 'no-store',
        },
      });
    }

    return Response.json({ error: 'Endpoint tidak tersedia.' }, { status: 404 });
  }

  return async function handleRequest(
    request: Request,
    waitUntil?: (p: Promise<unknown>) => void,
  ): Promise<Response> {
    const url = new URL(request.url);
    const pathname = url.pathname;
    const method = request.method.toUpperCase();

    if (pathname === '/db/analitik' || pathname === '/db/analitik/') {
      if (!READ_METHODS.has(method)) {
        return new Response('Method Not Allowed', { status: 405 });
      }
      return Response.redirect('https://cpns.juru.ai.id/db/analitik', 302);
    }

    const analyticsMatch = ANALYTICS_PATH_RE.exec(pathname);
    if (analyticsMatch && deps.analyticsProxy) {
      const action = analyticsMatch[1] as 'status' | 'consent' | 'visit' | 'withdraw';
      const allowed = action === 'status' ? READ_METHODS : WRITE_METHODS;
      if (!allowed.has(method)) {
        return new Response('Method Not Allowed', { status: 405 });
      }
      return deps.analyticsProxy(action, request);
    }

    if (method === 'GET' && pathname === '/ads.txt') {
      const content = buildAdsTxt(deps.adsense);
      if (!content) {
        return applySecurityHeaders(
          new Response('ADSENSE_CLIENT_ID is not configured.\n', {
            status: 404,
            headers: { 'Content-Type': 'text/plain; charset=utf-8' },
          }),
          deps.adsense.enabled,
          false,
        );
      }
      return applySecurityHeaders(
        new Response(content, {
          status: 200,
          headers: {
            'Content-Type': 'text/plain; charset=utf-8',
            'Cache-Control': 'public, max-age=3600',
          },
        }),
        deps.adsense.enabled,
        false,
      );
    }

    if (method === 'GET' && pathname === '/robots.txt') {
      const reqHost = request.headers.get('host') || allowedHosts[0] || url.host;
      const proto = request.headers.get('x-forwarded-proto') === 'https' || url.protocol === 'https:'
        ? 'https'
        : 'http';
      return applySecurityHeaders(
        new Response(
          `User-agent: *\nAllow: /\nDisallow: /api/\nSitemap: ${proto}://${reqHost}/sitemap.xml\n`,
          {
            status: 200,
            headers: { 'Content-Type': 'text/plain; charset=utf-8' },
          },
        ),
        deps.adsense.enabled,
        false,
      );
    }

    if (method === 'GET' && pathname === '/sitemap.xml') {
      const reqHost = request.headers.get('host') || allowedHosts[0] || url.host;
      const proto = request.headers.get('x-forwarded-proto') === 'https' || url.protocol === 'https:'
        ? 'https'
        : 'http';
      const base = `${proto}://${reqHost}`;
      const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>${base}/</loc><changefreq>daily</changefreq><priority>1.0</priority></url>\n</urlset>\n`;
      return applySecurityHeaders(
        new Response(xml, {
          status: 200,
          headers: { 'Content-Type': 'application/xml; charset=utf-8' },
        }),
        deps.adsense.enabled,
        false,
      );
    }

    if (pathname === '/api' || pathname.startsWith('/api/')) {
      const res = await handleApi(request, url, waitUntil);
      return applySecurityHeaders(res, deps.adsense.enabled, true);
    }

    return new Response('Not Found', { status: 404 });
  };
}
