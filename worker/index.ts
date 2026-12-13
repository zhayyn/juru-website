import { resolveAdSenseConfig } from '../server/adsenseConfig.ts';
import { fetchPageSpeed } from '../server/pageSpeed.ts';
import { detectWafProtection } from '../server/wafDetector.ts';
import courtsData from '../src/data/courts.json';
import type { CourtDirectoryEntry } from '../src/types/audit.ts';
import { inspectModernWebSignals } from '../src/utils/auditLogic.ts';
import { verifyCourtPublicServicesCore } from '../server/contentVerifierCore.ts';
import {
  createD1AuditStore,
  createD1DailyQuotaStore,
  createD1MonthlyRankingStore,
} from './d1-stores.ts';
import { createWebsiteWorkerHandler } from './router.ts';
import {
  assertPublicTargetViaDoh,
  collectDeepDiagnosticsWorker,
  createWorkerCandidateFetcher,
  fetchPublicHtmlWorker,
} from './web-probe.ts';

function sanitizeHeaderValue(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  const cleaned = raw
    .replace(/[<>]/g, ' ')
    .replace(/(https?:\/\/[^\s"'<>?#]+)[?#][^\s"'<>]*/gi, '$1')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 300);
  return cleaned || undefined;
}

function extractMetaDescription(html: string): string | null {
  for (const match of html.matchAll(/<meta\b[^>]*>/gi)) {
    const tag = match[0];
    if (!/\bname\s*=\s*(?:"description"|'description'|description\b)/i.test(tag)) continue;
    const contentMatch = tag.match(/\bcontent\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
    const raw = contentMatch?.[1] ?? contentMatch?.[2] ?? contentMatch?.[3];
    if (raw !== undefined) {
      const cleaned = raw
        .replace(/<[^>]*>/g, '')
        .replace(/(https?:\/\/[^\s"'<>?#]+)[?#][^\s"'<>]*/gi, '$1')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 300);
      return cleaned || null;
    }
  }
  return null;
}

function createHandlerForEnv(env: Env) {
  const safeFetch: typeof fetch = (input, init) => globalThis.fetch(input, init);
  const psiFetch: typeof fetch = async (input, init) => {
    const res = await globalThis.fetch(input, {
      ...init,
      redirect: 'manual',
    });
    if (res.status >= 300 && res.status < 400) {
      await res.body?.cancel().catch(() => undefined);
      throw new Error('Unexpected redirect');
    }
    return res;
  };

  const dohCache = new Map<
    string,
    { expiresAt: number; result: Awaited<ReturnType<typeof assertPublicTargetViaDoh>> }
  >();
  const assertPublicTargetCached = async (rawUrl: string) => {
    const nowMs = Date.now();
    const cached = dohCache.get(rawUrl);
    if (cached && cached.expiresAt > nowMs) {
      return cached.result;
    }
    const result = await assertPublicTargetViaDoh(rawUrl, safeFetch);
    if (dohCache.size >= 256) dohCache.clear();
    dohCache.set(rawUrl, { expiresAt: nowMs + 60_000, result });
    return result;
  };
  const envRecord: Record<string, string | undefined> = {
    ADSENSE_CLIENT_ID: env.ADSENSE_CLIENT_ID,
    ADSENSE_AUTO_ADS: String(env.ADSENSE_AUTO_ADS ?? 'true'),
    CONTACT_EMAIL: env.CONTACT_EMAIL,
    PAGESPEED_API_KEY: env.PAGESPEED_API_KEY,
  };
  const adsense = resolveAdSenseConfig(envRecord);
  const publicReportsEnabled = String(env.PUBLIC_REPORTS_ENABLED) !== 'false';
  const resetTz = env.DAILY_RESET_TZ?.trim() || 'Asia/Jakarta';
  const maxDailyPerDomain = Math.max(1, Number(env.MAX_DAILY_AUDITS_PER_DOMAIN || 3) || 3);
  const cooldownMs = Math.max(0, Number(env.AUDIT_COOLDOWN_MS ?? 120_000) || 120_000);
  const maxConcurrent = Math.max(1, Number(env.MAX_CONCURRENT_AUDITS || 2) || 2);
  const maxDailyAudits = Math.max(1, Number(env.MAX_DAILY_AUDITS || 50) || 50);
  const allowedHosts = (env.ALLOWED_HOSTS || '')
    .split(',')
    .map((h) => h.trim())
    .filter(Boolean);

  const auditStore = createD1AuditStore(env.DB);
  const rankingStore = createD1MonthlyRankingStore(env.DB, { timeZone: resetTz });
  const dailyQuotaStore = createD1DailyQuotaStore(env.DB, {
    limit: maxDailyPerDomain,
    timeZone: resetTz,
  });

  const courtsDirectory = Array.isArray((courtsData as { entries?: CourtDirectoryEntry[] }).entries)
    ? (courtsData as { entries: CourtDirectoryEntry[] }).entries
    : [];

  return createWebsiteWorkerHandler(
    {
      validate: (url) => assertPublicTargetCached(url),
      probe: async (url) => {
        const result = await fetchPublicHtmlWorker(url, {
          fetchImpl: safeFetch,
          assertTarget: assertPublicTargetCached,
        });
        const wafProtection = detectWafProtection(result.status, result.headers, result.html);
        const usableHtml = !wafProtection.blockedProbe && result.status >= 200 && result.status < 300;
        const title = usableHtml
          ? result.html
              .match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]
              ?.replace(/<[^>]*>/g, '')
              .replace(/(https?:\/\/[^\s"'<>?#]+)[?#][^\s"'<>]*/gi, '$1')
              .replace(/\s+/g, ' ')
              .trim()
              .slice(0, 300) || null
          : null;
        return {
          url: result.url,
          ...(usableHtml ? { html: result.html } : {}),
          technicalSignals: {
            statusCode: result.status,
            httpsValid: result.url.startsWith('https://'),
            title,
            hasViewportMeta:
              usableHtml && /<meta\b(?=[^>]*\bname\s*=\s*["']viewport["'])[^>]*>/i.test(result.html),
            responseTimeMs: result.responseTimeMs,
            securityHeaders: {
              hsts: Boolean(result.headers['strict-transport-security']),
              xFrameOptions: Boolean(result.headers['x-frame-options']),
              xContentTypeOptions: Boolean(result.headers['x-content-type-options']),
              csp: Boolean(result.headers['content-security-policy']),
            },
            headerValues: {
              hsts: sanitizeHeaderValue(result.headers['strict-transport-security']),
              csp: sanitizeHeaderValue(result.headers['content-security-policy']),
              cspReportOnly: sanitizeHeaderValue(result.headers['content-security-policy-report-only']),
              xContentTypeOptions: sanitizeHeaderValue(result.headers['x-content-type-options']),
              xFrameOptions: sanitizeHeaderValue(result.headers['x-frame-options']),
              referrerPolicy: sanitizeHeaderValue(result.headers['referrer-policy']),
              permissionsPolicy: sanitizeHeaderValue(result.headers['permissions-policy']),
            },
            ...(usableHtml
              ? {
                  metaDescription: extractMetaDescription(result.html),
                  modernWeb: inspectModernWebSignals(result.html, result.url),
                }
              : {}),
            wafProtection,
          },
        };
      },
      deepInspect: (url, html, opts) =>
        collectDeepDiagnosticsWorker(url, html, {
          ...opts,
          fetchImpl: safeFetch,
          assertTarget: assertPublicTargetCached,
        }),
      verifyContent: (input) =>
        verifyCourtPublicServicesCore({
          finalUrl: input.finalUrl,
          html: input.html,
          sitemapUrls: input.sitemapUrls,
          fetchCandidate: createWorkerCandidateFetcher({
            fetchImpl: safeFetch,
            assertTarget: assertPublicTargetCached,
          }),
        }),
      measure: (url, strategy) => fetchPageSpeed(url, strategy, psiFetch, envRecord),
      persist: (report) => auditStore.save(report),
      readSaved: (id) => auditStore.get(id),
      ranking: rankingStore,
      dailyQuota: dailyQuotaStore,
      courtsDirectory,
      adsense,
      analyticsProxy: async (action, request) => {
        const forwardHeaders = new Headers();
        const origin = request.headers.get('origin');
        if (origin) forwardHeaders.set('origin', origin);
        const contentType = request.headers.get('content-type');
        if (contentType) forwardHeaders.set('content-type', contentType);
        const method = request.method.toUpperCase();
        const forwarded = new Request(`https://cpns.juru.ai.id/api/analytics/${action}`, {
          method,
          headers: forwardHeaders,
          body: method === 'GET' || method === 'HEAD' || method === 'OPTIONS' ? undefined : request.body,
        });
        return env.CPNS_API.fetch(forwarded);
      },
    },
    {
      allowedHosts,
      maxConcurrent,
      maxDailyAudits,
      cooldownMs,
      cacheTtlMs: cooldownMs,
      publicReportsEnabled,
      publicConfig: {
        adsense: {
          enabled: adsense.enabled,
          clientId: adsense.clientId,
          autoAds: adsense.autoAds,
          slots: adsense.slots,
        },
        contactEmail: adsense.contactEmail,
        publicReportsEnabled,
      },
    },
  );
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    return createHandlerForEnv(env)(request, (p) => ctx.waitUntil(p));
  },

  async scheduled(_controller: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    const auditStore = createD1AuditStore(env.DB);
    const quotaStore = createD1DailyQuotaStore(env.DB);
    ctx.waitUntil(Promise.all([auditStore.prune(), quotaStore.prune()]));
  },
} satisfies ExportedHandler<Env>;
