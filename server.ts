import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { homedir } from 'node:os';
import { resolveStorageConfig } from './server/storageConfig.ts';
import { createAuditStore } from './server/auditStore.ts';
import { createMonthlyRankingStore, type MonthlyRankingStore } from './server/monthlyRanking.ts';
import { createDailyQuotaStore, type DailyQuotaStore } from './server/dailyQuotaStore.ts';
import { createAuditApi } from './server/api.ts';
import { assertPublicTarget, fetchPublicHtml } from './server/publicTarget.ts';
import { collectDeepDiagnostics } from './server/deepDiagnostics.ts';
import { verifyCourtPublicServices } from './server/contentVerifier.ts';
import { buildAdsTxt, injectAdSenseIntoHtml, resolveAdSenseConfig } from './server/adsenseConfig.ts';
import { fetchPageSpeed } from './server/pageSpeed.ts';
import { detectWafProtection } from './server/wafDetector.ts';
import { localMeasurementEnabled } from './server/localLighthouse.ts';
import { analyzeWithAi } from './server/aiProvider.ts';
import { publishRanking } from './server/rankingStore.ts';
import type { CourtDirectoryEntry } from './src/types/audit.ts';
import { inspectModernWebSignals } from './src/utils/auditLogic.ts';
import { parsePilotConfig, createPilotGate, assertPilotTarget } from './server/pilotGuard.ts';

const directory = path.dirname(fileURLToPath(import.meta.url));
const port = Number(process.env.PORT || 3000);
const host = process.env.HOST || '127.0.0.1';
const allowedHosts = (process.env.ALLOWED_HOSTS || `127.0.0.1:${port},localhost:${port}`).split(',').map(s => s.trim()).filter(Boolean);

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

async function startServer() {
  const pilot = parsePilotConfig(process.env);
  const localMeasurement = localMeasurementEnabled(process.env);
  const validateTarget = (url: string) => assertPilotTarget(url, pilot);
  const storageConfig = resolveStorageConfig(process.env, homedir());
  let store: ReturnType<typeof createAuditStore> | undefined;
  if (storageConfig.enabled) {
    try { store = createAuditStore(storageConfig.path!); }
    catch { /* Audit remains usable; the response will explicitly report failed storage. */ }
  }
  const resetTz = process.env.DAILY_RESET_TZ?.trim() || 'Asia/Jakarta';
  const maxDailyPerDomainRaw = Number(process.env.MAX_DAILY_AUDITS_PER_DOMAIN || 3);
  const maxDailyPerDomain =
    Number.isSafeInteger(maxDailyPerDomainRaw) && maxDailyPerDomainRaw > 0
      ? maxDailyPerDomainRaw
      : 3;
  const cooldownMsRaw = Number(process.env.AUDIT_COOLDOWN_MS ?? 120000);
  const cooldownMs =
    Number.isFinite(cooldownMsRaw) && cooldownMsRaw >= 0 ? cooldownMsRaw : 120000;

  const rankingPath =
    process.env.RANKING_DB_PATH?.trim() ||
    (storageConfig.enabled && storageConfig.path ? path.join(path.dirname(storageConfig.path), 'rankings.sqlite') : '');
  let rankingStore: MonthlyRankingStore | undefined;
  if (rankingPath) {
    try { rankingStore = createMonthlyRankingStore(rankingPath, { timeZone: resetTz }); }
    catch { /* Monthly ranking remains disabled if SQLite cannot open. */ }
  }
  const quotaPath = rankingPath
    ? path.join(path.dirname(rankingPath), 'daily-quota.sqlite')
    : ':memory:';
  let dailyQuotaStore: DailyQuotaStore | undefined;
  try {
    dailyQuotaStore = createDailyQuotaStore(quotaPath, {
      limit: maxDailyPerDomain,
      timeZone: resetTz,
    });
  } catch {
    try {
      dailyQuotaStore = createDailyQuotaStore(':memory:', {
        limit: maxDailyPerDomain,
        timeZone: resetTz,
      });
    } catch {
      dailyQuotaStore = undefined;
    }
  }
  const courtsJsonPath = path.resolve(directory, 'src/data/courts.json');
  let courtsDirectory: CourtDirectoryEntry[] = [];
  if (fs.existsSync(courtsJsonPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(courtsJsonPath, 'utf8')) as {
        entries?: CourtDirectoryEntry[];
      };
      if (Array.isArray(parsed.entries)) {
        courtsDirectory = parsed.entries;
      }
    } catch {
      courtsDirectory = [];
    }
  }
  const maxConcurrent = Number(process.env.MAX_CONCURRENT_AUDITS || 2);
  const maxDailyAudits = Number(process.env.MAX_DAILY_AUDITS || 50);
  const trustProxyHops = Number(process.env.TRUST_PROXY_HOPS || 0);
  const adsense = resolveAdSenseConfig(process.env);
  const publicReportsEnabled = Boolean(
    storageConfig.enabled && process.env.PUBLIC_REPORTS_ENABLED !== 'false',
  );
  const publicConfig = {
    adsense: {
      enabled: adsense.enabled,
      clientId: adsense.clientId,
      autoAds: adsense.autoAds,
      slots: adsense.slots,
    },
    contactEmail: adsense.contactEmail,
    publicReportsEnabled,
  };
  const app = express();
  app.disable('x-powered-by');
  app.use(
    createPilotGate(pilot, {
      isProduction: process.env.NODE_ENV === 'production',
      adsenseEnabled: adsense.enabled,
    }),
  );
  app.use((req, res, next) => {
    if (!allowedHosts.includes(req.get('host') || '')) { res.status(403).json({ error: 'Host tidak diizinkan.' }); return; }
    next();
  });
  app.use(createAuditApi({
    validate: async url => { validateTarget(url); await assertPublicTarget(url); },
    probe: async url => {
      try {
        const result = await fetchPublicHtml(url, { validateTarget });
        validateTarget(result.url);
        const wafProtection = detectWafProtection(result.status, result.headers, result.html);
        const title = result.html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]?.replace(/<[^>]*>/g, '').replace(/(https?:\/\/[^\s"'<>?#]+)[?#][^\s"'<>]*/gi, '$1').replace(/\s+/g, ' ').trim().slice(0, 300) || null;
        return { url: result.url, html: result.html, technicalSignals: {
          statusCode: result.status, httpsValid: result.url.startsWith('https://'), title,
          hasViewportMeta: /<meta\b(?=[^>]*\bname\s*=\s*["']viewport["'])[^>]*>/i.test(result.html),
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
          metaDescription: extractMetaDescription(result.html),
          modernWeb: inspectModernWebSignals(result.html, result.url),
          wafProtection,
        } };
      } catch (err) {
        const msg = err instanceof Error ? err.message : '';
        const isSecurityOrValidation = /(?:tidak diizinkan|tidak valid|harus HTTP|alamat IP|Batas DNS|Resolusi DNS|redirect|Pilot)/i.test(msg);
        if (isSecurityOrValidation) throw err;
        // Target DNS/SSRF passed validate(), but active firewall/WAF dropped bare probe or sent non-HTML challenge.
        const hostname = new URL(url).hostname;
        return {
          url,
          html: '',
          technicalSignals: {
            statusCode: 403,
            httpsValid: url.startsWith('https://'),
            title: hostname,
            hasViewportMeta: false,
            responseTimeMs: null,
            securityHeaders: { hsts: false, xFrameOptions: false, xContentTypeOptions: false, csp: false },
            wafProtection: {
              detected: true,
              provider: 'Firewall / Proteksi Anti-Bot',
              blockedProbe: true,
              bonusPoints: 20,
              reason: 'Firewall aktif menyaring permintaan probe server; tetap diukur via Lighthouse/PageSpeed dengan poin proteksi tambahan.',
            },
          },
        };
      }
    },
    deepInspect: (url, html, opts) => collectDeepDiagnostics(url, html, { validateTarget, ...opts }),
    verifyContent: (input) => verifyCourtPublicServices({ ...input, validateTarget }),
    measure: localMeasurement ? async (url, strategy) => {
      const { fetchLocalLighthouse } = await import('./server/localLighthouse.ts');
      return fetchLocalLighthouse(url, strategy);
    } : fetchPageSpeed,
    analyze: async prompt => {
      if (process.env.AI_PROVIDER === 'gemini' && process.env.GEMINI_FREE_TIER_CONFIRMED !== 'true') throw new Error('Konfirmasi proyek Gemini unpaid diperlukan.');
      return analyzeWithAi(prompt);
    },
    publish: report => publishRanking(report),
    ...(rankingStore ? { ranking: rankingStore } : {}),
    ...(dailyQuotaStore ? { dailyQuota: dailyQuotaStore } : {}),
    courtsDirectory,
    ...(storageConfig.enabled ? {
      persist: async report => {
        if (!store || store.save(report).status !== 'saved') throw new Error('Penyimpanan tidak tersedia.');
      },
      readSaved: async id => {
        if (!store) throw new Error('Penyimpanan tidak tersedia.');
        return store.get(id);
      },
    } : {}),
  }, {
    allowedHosts,
    savedReportsEnabled: storageConfig.savedReportsEnabled,
    publicReportsEnabled,
    publicConfig,
    maxConcurrent: Number.isSafeInteger(maxConcurrent) && maxConcurrent > 0 ? maxConcurrent : 2,
    maxDailyAudits: Number.isSafeInteger(maxDailyAudits) && maxDailyAudits > 0 ? maxDailyAudits : 50,
    maxDailyPerDomain,
    cacheTtlMs: cooldownMs,
    cooldownMs,
    trustProxyHops: Number.isSafeInteger(trustProxyHops) && trustProxyHops >= 0 ? trustProxyHops : 0,
  }));
  app.get('/api/health', (_req, res) => res.json({ status: 'ok', methodology: 'juru-score-v2' }));
  app.use('/api', (_req, res) => { res.status(404).json({ error: 'Endpoint tidak tersedia.' }); });
  app.get('/ads.txt', (_req, res) => {
    const content = buildAdsTxt(adsense);
    if (!content) {
      res.status(404).type('text/plain; charset=utf-8').send('ADSENSE_CLIENT_ID is not configured.\n');
      return;
    }
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.type('text/plain; charset=utf-8').send(content);
  });
  app.get('/robots.txt', (req, res) => {
    const reqHost = req.get('host') || allowedHosts[0] || `127.0.0.1:${port}`;
    const proto = req.get('x-forwarded-proto') === 'https' || req.secure ? 'https' : 'http';
    res.type('text/plain; charset=utf-8').send(
      `User-agent: *\nAllow: /\nDisallow: /api/\nSitemap: ${proto}://${reqHost}/sitemap.xml\n`,
    );
  });
  app.get('/sitemap.xml', (req, res) => {
    const reqHost = req.get('host') || allowedHosts[0] || `127.0.0.1:${port}`;
    const proto = req.get('x-forwarded-proto') === 'https' || req.secure ? 'https' : 'http';
    const base = `${proto}://${reqHost}`;
    const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>${base}/</loc><changefreq>daily</changefreq><priority>1.0</priority></url>\n</urlset>\n`;
    res.type('application/xml; charset=utf-8').send(xml);
  });
  if (process.env.NODE_ENV !== 'production') {
    const { createDevelopmentServer } = await import('./server/development.ts');
    const vite = await createDevelopmentServer();
    app.use(vite.middlewares);
  } else {
    const dist = path.resolve(directory, 'dist');
    const rawHtml = fs.readFileSync(path.join(dist, 'index.html'), 'utf8');
    const servedHtml = injectAdSenseIntoHtml(rawHtml, adsense);
    app.use(express.static(dist, { index: false }));
    app.get('*', (_req, res) => res.type('text/html; charset=utf-8').send(servedHtml));
  }
  const server = app.listen(port, host, () => console.log(`Juru Website: http://${host}:${port}`));
  const closeStore = () => {
    store?.close();
    store = undefined;
    rankingStore?.close();
    rankingStore = undefined;
    dailyQuotaStore?.close();
    dailyQuotaStore = undefined;
  };
  server.once('error', () => { closeStore(); process.exitCode = 1; });
  const shutdown = () => {
    const deadline = setTimeout(() => { closeStore(); process.exit(1); }, 5000);
    deadline.unref();
    server.close(() => { clearTimeout(deadline); closeStore(); process.exit(0); });
  };
  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);
}
startServer().catch(() => { console.error('Server gagal dimulai; periksa konfigurasi lokal.'); process.exit(1); });
