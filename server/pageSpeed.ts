import type {
  AuditStrategy,
  DeviceScoreSnapshot,
  DualDeviceScores,
  FieldExperienceMetrics,
  PageSpeedMetrics,
} from '../src/types/audit.ts';

export function missingPageSpeed(fetchWarning: string): PageSpeedMetrics {
  return {
    performanceScore: null,
    accessibilityScore: null,
    bestPracticesScore: null,
    seoScore: null,
    lcp: 'Tidak tersedia',
    fcp: 'Tidak tersedia',
    cls: 'Tidak tersedia',
    tbt: 'Tidak tersedia',
    speedIndex: 'Tidak tersedia',
    lcpMs: null,
    fcpMs: null,
    clsNum: null,
    tbtMs: null,
    source: 'server_probe',
    fetchWarning,
  };
}

export function matchesPageSpeedTarget(url: string, identity: { requestedUrl?: unknown; finalUrl?: unknown }): boolean {
  try {
    const expected = new URL(url).href;
    return (
      typeof identity.requestedUrl === 'string' &&
      typeof identity.finalUrl === 'string' &&
      new URL(identity.requestedUrl).href === expected &&
      new URL(identity.finalUrl).href === expected
    );
  } catch {
    return false;
  }
}

export async function fetchPageSpeed(
  url: string,
  strategy: AuditStrategy,
  fetcher: typeof fetch = fetch,
  env: Readonly<Record<string, string | undefined>> = process.env,
): Promise<PageSpeedMetrics> {
  const apiStrategy = strategy === 'DESKTOP' ? 'DESKTOP' : 'MOBILE';
  const endpoint = new URL('https://www.googleapis.com/pagespeedonline/v5/runPagespeed');
  endpoint.searchParams.set('url', url);
  endpoint.searchParams.set('strategy', apiStrategy);
  for (const cat of ['PERFORMANCE', 'ACCESSIBILITY', 'BEST_PRACTICES', 'SEO']) {
    endpoint.searchParams.append('category', cat);
  }
  try {
    const headers: Record<string, string> = {};
    if (env.PAGESPEED_API_KEY?.trim()) headers['x-goog-api-key'] = env.PAGESPEED_API_KEY.trim();
    const response = await fetcher(endpoint.toString(), {
      signal: AbortSignal.timeout(75000),
      redirect: 'error',
      headers,
    });
    if (!response.ok) {
      return missingPageSpeed(`PageSpeed tidak tersedia (HTTP ${response.status}); tidak ada skor pengganti.`);
    }
    const data = (await response.json()) as {
      lighthouseResult?: unknown;
      loadingExperience?: { metrics?: Record<string, { percentile?: unknown; category?: unknown }> };
      originLoadingExperience?: { metrics?: Record<string, { percentile?: unknown; category?: unknown }> };
    } | null;
    const parsed = parseLighthouseResult(url, data?.lighthouseResult);
    if (parsed.source === 'pagespeed') {
      const fieldMetrics = parseFieldExperience(data);
      if (fieldMetrics) {
        parsed.fieldMetrics = fieldMetrics;
      }
    }
    return parsed;
  } catch {
    return missingPageSpeed('PageSpeed tidak tersedia atau melewati batas waktu; silakan ukur ulang.');
  }
}

export function parseFieldExperience(rawData: unknown): FieldExperienceMetrics | null {
  const root = rawData as {
    loadingExperience?: { metrics?: Record<string, { percentile?: unknown; category?: unknown }> };
    originLoadingExperience?: { metrics?: Record<string, { percentile?: unknown; category?: unknown }> };
  } | null;
  if (!root || typeof root !== 'object') return null;

  const hasPageInp = typeof root.loadingExperience?.metrics?.INTERACTION_TO_NEXT_PAINT?.percentile === 'number';
  const sourceBlock = hasPageInp
    ? root.loadingExperience
    : root.originLoadingExperience ?? root.loadingExperience;
  const scope: 'page' | 'origin' = hasPageInp ? 'page' : 'origin';
  const metrics = sourceBlock?.metrics;
  if (!metrics || typeof metrics !== 'object') return null;

  const readInt = (key: string): number | null => {
    const val = metrics[key]?.percentile;
    return typeof val === 'number' && Number.isFinite(val) && val >= 0 ? Math.round(val) : null;
  };
  const inpMs = readInt('INTERACTION_TO_NEXT_PAINT');
  const rawCat = metrics.INTERACTION_TO_NEXT_PAINT?.category;
  const inpCategory = rawCat === 'FAST' || rawCat === 'AVERAGE' || rawCat === 'SLOW' ? rawCat : null;
  const lcpMs = readInt('LARGEST_CONTENTFUL_PAINT_MS');
  const rawCls = readInt('CUMULATIVE_LAYOUT_SHIFT_SCORE');
  const clsNum = rawCls !== null ? Number((rawCls / 100).toFixed(2)) : null;

  if (inpMs === null && lcpMs === null && clsNum === null) return null;
  return { inpMs, inpCategory, lcpMs, clsNum, scope };
}

export function parseLighthouseResult(url: string, raw: unknown): PageSpeedMetrics {
  const data = raw as any;
  if (data?.runtimeError != null) {
    return missingPageSpeed('Lighthouse melaporkan kegagalan pengukuran; skor tidak digunakan.');
  }
  if (!matchesPageSpeedTarget(url, data)) {
    return missingPageSpeed('Identitas halaman PageSpeed berbeda atau tidak lengkap; skor tidak digunakan.');
  }
  const cats = data?.categories ?? {};
  const audits = data?.audits ?? {};
  if (audits['http-status-code']?.score === 0) {
    return missingPageSpeed(
      'Halaman mengembalikan status error HTTP (4xx/5xx) atau blokir anti-bot saat diuji Lighthouse; skor tidak digunakan.',
    );
  }
  const number = (value: unknown): number | null =>
    typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
  const percent = (value: unknown): number | null => {
    const n = number(value);
    return n !== null && n <= 1 ? Math.round(n * 100) : null;
  };
  const metric = (id: string) => number(audits[id]?.numericValue);
  const display = (id: string): string =>
    typeof audits[id]?.displayValue === 'string' ? audits[id].displayValue.slice(0, 80) : 'Tidak tersedia';
  const rawTotalBytes = metric('total-byte-weight');
  return {
    requestedUrl: new URL(data.requestedUrl).href,
    finalUrl: new URL(data.finalUrl).href,
    performanceScore: percent(cats.performance?.score),
    accessibilityScore: percent(cats.accessibility?.score),
    bestPracticesScore: percent(cats['best-practices']?.score),
    seoScore: percent(cats.seo?.score),
    lcp: display('largest-contentful-paint'),
    fcp: display('first-contentful-paint'),
    cls: display('cumulative-layout-shift'),
    tbt: display('total-blocking-time'),
    speedIndex: display('speed-index'),
    lcpMs: metric('largest-contentful-paint') === null ? null : Math.round(metric('largest-contentful-paint')!),
    fcpMs: metric('first-contentful-paint') === null ? null : Math.round(metric('first-contentful-paint')!),
    clsNum: metric('cumulative-layout-shift'),
    tbtMs: metric('total-blocking-time') === null ? null : Math.round(metric('total-blocking-time')!),
    ...(rawTotalBytes !== null ? { totalByteWeight: Math.round(rawTotalBytes) } : {}),
    source: 'pagespeed',
  };
}

export function hasCompleteLighthouseScores(metrics: PageSpeedMetrics): boolean {
  return (
    metrics.source !== 'server_probe' &&
    metrics.performanceScore !== null &&
    metrics.accessibilityScore !== null &&
    metrics.bestPracticesScore !== null &&
    metrics.seoScore !== null
  );
}

export function toDeviceSnapshot(metrics: PageSpeedMetrics): DeviceScoreSnapshot {
  const scores = [
    metrics.performanceScore,
    metrics.accessibilityScore,
    metrics.bestPracticesScore,
    metrics.seoScore,
  ].filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  const overall =
    scores.length === 4
      ? Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 10) / 10
      : null;

  return {
    performance: metrics.performanceScore,
    accessibility: metrics.accessibilityScore,
    bestPractices: metrics.bestPracticesScore,
    seo: metrics.seoScore,
    overall,
    renderTimeMs: metrics.lcpMs ?? metrics.fcpMs ?? null,
    lcpMs: metrics.lcpMs,
    fcpMs: metrics.fcpMs,
    clsNum: metrics.clsNum,
    tbtMs: metrics.tbtMs,
    speedIndex: metrics.speedIndex,
    source: metrics.source,
  };
}

function blendInt(a: number | null, b: number | null, wA = 0.6, wB = 0.4): number | null {
  if (a !== null && b !== null) return Math.round(a * wA + b * wB);
  return a ?? b ?? null;
}

function blendFloat(a: number | null, b: number | null, wA = 0.6, wB = 0.4): number | null {
  if (a !== null && b !== null) return Number((a * wA + b * wB).toFixed(3));
  return a ?? b ?? null;
}

export function combinePageSpeedMetrics(
  mobile: PageSpeedMetrics,
  desktop: PageSpeedMetrics,
): { combined: PageSpeedMetrics; deviceScores: DualDeviceScores } {
  const mobileSnap = toDeviceSnapshot(mobile);
  const desktopSnap = toDeviceSnapshot(desktop);
  const mobileReady = hasCompleteLighthouseScores(mobile);
  const desktopReady = hasCompleteLighthouseScores(desktop);

  if (mobileReady && desktopReady) {
    const lcpMs = blendInt(mobile.lcpMs, desktop.lcpMs);
    const fcpMs = blendInt(mobile.fcpMs, desktop.fcpMs);
    const tbtMs = blendInt(mobile.tbtMs, desktop.tbtMs);
    const clsNum = blendFloat(mobile.clsNum, desktop.clsNum);
    const totalByteWeight = blendInt(mobile.totalByteWeight ?? null, desktop.totalByteWeight ?? null);
    const fieldMetrics = mobile.fieldMetrics ?? desktop.fieldMetrics ?? null;
    return {
      combined: {
        performanceScore: blendInt(mobile.performanceScore, desktop.performanceScore),
        accessibilityScore: blendInt(mobile.accessibilityScore, desktop.accessibilityScore),
        bestPracticesScore: blendInt(mobile.bestPracticesScore, desktop.bestPracticesScore),
        seoScore: blendInt(mobile.seoScore, desktop.seoScore),
        lcpMs,
        fcpMs,
        clsNum,
        tbtMs,
        ...(totalByteWeight !== null ? { totalByteWeight } : {}),
        ...(fieldMetrics ? { fieldMetrics } : {}),
        lcp: lcpMs !== null ? `${(lcpMs / 1000).toFixed(1)} s` : mobile.lcp,
        fcp: fcpMs !== null ? `${(fcpMs / 1000).toFixed(1)} s` : mobile.fcp,
        cls: clsNum !== null ? clsNum.toFixed(2) : mobile.cls,
        tbt: tbtMs !== null ? `${tbtMs} ms` : mobile.tbt,
        speedIndex: mobile.speedIndex !== 'Tidak tersedia' ? mobile.speedIndex : desktop.speedIndex,
        source: mobile.source === 'lighthouse_local' && desktop.source === 'lighthouse_local' ? 'lighthouse_local' : 'pagespeed',
        requestedUrl: mobile.requestedUrl ?? desktop.requestedUrl,
        finalUrl: mobile.finalUrl ?? desktop.finalUrl,
      },
      deviceScores: {
        mobile: mobileSnap,
        desktop: desktopSnap,
        combinedMethod: 'weighted_60_40',
      },
    };
  }

  if (mobileReady) {
    return {
      combined: mobile,
      deviceScores: {
        mobile: mobileSnap,
        desktop: desktopSnap,
        combinedMethod: 'mobile_only',
      },
    };
  }

  if (desktopReady) {
    return {
      combined: desktop,
      deviceScores: {
        mobile: mobileSnap,
        desktop: desktopSnap,
        combinedMethod: 'desktop_only',
      },
    };
  }

  return {
    combined: mobile.fetchWarning ? mobile : desktop,
    deviceScores: {
      mobile: mobileSnap,
      desktop: desktopSnap,
      combinedMethod: 'unavailable',
    },
  };
}
