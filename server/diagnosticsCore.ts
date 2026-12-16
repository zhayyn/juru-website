import type {
  CookieHygieneDiagnostic,
  DomDiagnostics,
  SecurityTxtDiagnostic,
  TechnicalSignals,
} from '../src/types/audit.ts';

const utf8Encoder = new TextEncoder();

export function sanitizeHeaderValue(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  const cleaned = raw
    .replace(/[<>]/g, ' ')
    .replace(/(https?:\/\/[^\s"'<>?#]+)[?#][^\s"'<>]*/gi, '$1')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 300);
  return cleaned || undefined;
}

export function extractTechnicalHeaderValues(
  headers: Record<string, string>,
): NonNullable<TechnicalSignals['headerValues']> {
  const lower: Record<string, string> = {};
  for (const [k, v] of Object.entries(headers)) {
    if (typeof v === 'string') lower[k.toLowerCase()] = v;
  }

  const out: NonNullable<TechnicalSignals['headerValues']> = {};
  const setIf = (
    prop: keyof NonNullable<TechnicalSignals['headerValues']>,
    raw: string | undefined,
  ) => {
    const val = sanitizeHeaderValue(raw);
    if (val !== undefined) out[prop] = val;
  };

  setIf('hsts', lower['strict-transport-security']);
  setIf('csp', lower['content-security-policy']);
  setIf('cspReportOnly', lower['content-security-policy-report-only']);
  setIf('xContentTypeOptions', lower['x-content-type-options']);
  setIf('xFrameOptions', lower['x-frame-options']);
  setIf('referrerPolicy', lower['referrer-policy']);
  setIf('permissionsPolicy', lower['permissions-policy']);
  setIf('server', lower['server']);

  const poweredParts = [
    sanitizeHeaderValue(lower['x-powered-by']),
    sanitizeHeaderValue(lower['x-aspnet-version']),
  ].filter((v): v is string => Boolean(v));
  if (poweredParts.length > 0) {
    out.xPoweredBy = Array.from(new Set(poweredParts)).join(' · ').slice(0, 300);
  }

  setIf('xGenerator', lower['x-generator']);
  setIf('accessControlAllowOrigin', lower['access-control-allow-origin']);
  setIf('accessControlAllowCredentials', lower['access-control-allow-credentials']);
  setIf('crossOriginOpenerPolicy', lower['cross-origin-opener-policy']);
  setIf('crossOriginResourcePolicy', lower['cross-origin-resource-policy']);

  return out;
}

export function parseSecurityTxt(body: string, status: number | null): SecurityTxtDiagnostic {
  const isHtml = /<!doctype\s+html|<html\b/i.test(body);
  const ok = status !== null && status >= 200 && status < 300 && !isHtml;
  const hasContact = ok && /^\s*Contact\s*:\s*\S+/im.test(body);
  return {
    status: status || null,
    present: ok && hasContact,
    hasContact,
  };
}

export function sanitizeCleanUrl(raw: string | undefined, baseUrl: string): string | null {
  if (!raw) return null;
  try {
    const parsed = new URL(raw.trim(), baseUrl);
    if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password) {
      return null;
    }
    parsed.search = '';
    parsed.hash = '';
    return parsed.href.slice(0, 300);
  } catch {
    return null;
  }
}

export function sanitizeText(value: unknown, max = 120): string | null {
  if (typeof value !== 'string') return null;
  const cleaned = value.replace(/[<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
  return cleaned || null;
}

export function inspectDomDiagnostics(
  html: string | null | undefined,
  pageUrl: string,
): DomDiagnostics | null {
  if (!html) return null;
  const htmlBytes = utf8Encoder.encode(html).byteLength;

  let canonicalUrl: string | null = null;
  let faviconPresent = false;
  let stylesheets = 0;

  for (const match of html.matchAll(/<link\b[^>]*>/gi)) {
    const tag = match[0];
    const rel = tag.match(/\brel\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
    const relVal = (rel?.[1] ?? rel?.[2] ?? rel?.[3] ?? '').toLowerCase();
    const hrefMatch = tag.match(/\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
    const hrefVal = hrefMatch?.[1] ?? hrefMatch?.[2] ?? hrefMatch?.[3];

    if (/\bcanonical\b/.test(relVal) && !canonicalUrl) {
      canonicalUrl = sanitizeCleanUrl(hrefVal, pageUrl);
    }
    if (/\bicon\b/.test(relVal) && hrefVal) {
      faviconPresent = true;
    }
    if (/\bstylesheet\b/.test(relVal)) {
      stylesheets += 1;
    }
  }

  const h1Count = (html.match(/<h1\b[^>]*>/gi) ?? []).length;

  let imagesTotal = 0;
  let imagesMissingAlt = 0;
  let modernImageCount = 0;
  let legacyImageCount = 0;
  const modernExtRe = /\.(?:avif|webp)(?:[?#\s"']|$)|image\/(?:avif|webp)/i;
  const legacyExtRe = /\.(?:png|jpe?g|gif|bmp)(?:[?#\s"']|$)/i;
  const extractAttr = (tag: string, name: string): string => {
    const m = tag.match(new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i'));
    return m?.[1] ?? m?.[2] ?? m?.[3] ?? '';
  };

  for (const match of html.matchAll(/<img\b[^>]*>/gi)) {
    const tag = match[0];
    imagesTotal += 1;
    const altMatch = tag.match(/\balt\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
    const altText = (altMatch?.[1] ?? altMatch?.[2] ?? altMatch?.[3] ?? '').trim();
    if (!altMatch || !altText) {
      imagesMissingAlt += 1;
    }
  }

  const pictureRe = /<picture\b[\s\S]*?<\/picture>/gi;
  for (const picMatch of html.matchAll(pictureRe)) {
    const block = picMatch[0];
    if (modernExtRe.test(block)) {
      modernImageCount += 1;
    } else if (legacyExtRe.test(block)) {
      legacyImageCount += 1;
    }
  }
  const htmlWithoutPictures = html.replace(pictureRe, ' ');
  for (const match of htmlWithoutPictures.matchAll(/<img\b[^>]*>/gi)) {
    const tag = match[0];
    const sources = `${extractAttr(tag, 'src')} ${extractAttr(tag, 'srcset')} ${extractAttr(tag, 'data-src')}`;
    if (modernExtRe.test(sources)) {
      modernImageCount += 1;
    } else if (legacyExtRe.test(sources)) {
      legacyImageCount += 1;
    }
  }

  let externalScripts = 0;
  let pageHost = '';
  try {
    pageHost = new URL(pageUrl).hostname.toLowerCase();
  } catch {
    pageHost = '';
  }
  for (const match of html.matchAll(/<script\b[^>]*>/gi)) {
    const tag = match[0];
    const srcMatch = tag.match(/\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
    const srcVal = srcMatch?.[1] ?? srcMatch?.[2] ?? srcMatch?.[3];
    if (srcVal) {
      try {
        const scriptUrl = new URL(srcVal, pageUrl);
        if (scriptUrl.hostname.toLowerCase() !== pageHost) {
          externalScripts += 1;
        }
      } catch {
        // ignore invalid script URL
      }
    }
  }

  const hasMetaProp = (prop: string) =>
    new RegExp(`<meta\\b[^>]*\\bproperty\\s*=\\s*["']${prop}["'][^>]*\\bcontent\\s*=\\s*["'][^"']+["']`, 'i').test(html) ||
    new RegExp(`<meta\\b[^>]*\\bcontent\\s*=\\s*["'][^"']+["'][^>]*\\bproperty\\s*=\\s*["']${prop}["']`, 'i').test(html);

  const openGraph = {
    title: hasMetaProp('og:title'),
    description: hasMetaProp('og:description'),
    image: hasMetaProp('og:image'),
    url: hasMetaProp('og:url'),
  };

  const twitterCard = /<meta\b[^>]*\bname\s*=\s*["']twitter:card["'][^>]*>/i.test(html);

  const typeSet = new Set<string>();
  const collectTypes = (node: unknown) => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      for (const item of node) collectTypes(item);
      return;
    }
    const obj = node as Record<string, unknown>;
    const rawType = obj['@type'];
    if (typeof rawType === 'string') {
      const safe = rawType.replace(/[^a-zA-Z0-9_:-]/g, '').slice(0, 60);
      if (safe) typeSet.add(safe);
    } else if (Array.isArray(rawType)) {
      for (const t of rawType) {
        if (typeof t === 'string') {
          const safe = t.replace(/[^a-zA-Z0-9_:-]/g, '').slice(0, 60);
          if (safe) typeSet.add(safe);
        }
      }
    }
    if (Array.isArray(obj['@graph'])) collectTypes(obj['@graph']);
  };

  for (const match of html.matchAll(/<script\b[^>]*\btype\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    const body = match[1]?.trim();
    if (!body || body.length > 100_000) continue;
    try {
      collectTypes(JSON.parse(body));
    } catch {
      // ignore malformed JSON-LD
    }
    if (typeSet.size >= 10) break;
  }

  return {
    htmlBytes,
    canonicalUrl,
    h1Count,
    imagesTotal,
    imagesMissingAlt,
    modernImageCount,
    legacyImageCount,
    externalScripts,
    stylesheets,
    openGraph,
    twitterCard,
    structuredDataTypes: Array.from(typeSet).slice(0, 10),
    faviconPresent,
  };
}

export function inspectCookieHygiene(setCookie: string[] | string | undefined): CookieHygieneDiagnostic {
  const list = Array.isArray(setCookie)
    ? setCookie
    : typeof setCookie === 'string' && setCookie.trim()
      ? setCookie.split(/,(?=\s*[a-zA-Z0-9_-]+=)/)
      : [];
  const entries = list.map((item) => item.trim()).filter(Boolean);
  const count = entries.length;
  let secureCount = 0;
  let httpOnlyCount = 0;
  let sameSiteCount = 0;
  for (const raw of entries) {
    if (/(?:^|;)\s*secure\b/i.test(raw)) secureCount += 1;
    if (/(?:^|;)\s*httponly\b/i.test(raw)) httpOnlyCount += 1;
    if (/(?:^|;)\s*samesite\s*=\s*(?:strict|lax|none)\b/i.test(raw)) sameSiteCount += 1;
  }
  return {
    count,
    secureCount,
    httpOnlyCount,
    sameSiteCount,
    allHardened: count === 0 ? null : secureCount === count && sameSiteCount === count,
  };
}

export function parseRobotsTxt(body: string, pageOrigin: string): { allowsAll: boolean | null; sitemaps: string[] } {
  const lines = body.split(/\r?\n/);
  let inStarGroup = false;
  let sawStarGroup = false;
  let disallowRoot = false;
  const sitemaps: string[] = [];

  for (const rawLine of lines) {
    const line = rawLine.split('#', 1)[0].trim();
    if (!line) continue;
    const colon = line.indexOf(':');
    if (colon === -1) continue;
    const key = line.slice(0, colon).trim().toLowerCase();
    const val = line.slice(colon + 1).trim();
    if (key === 'user-agent') {
      inStarGroup = val === '*';
      if (inStarGroup) sawStarGroup = true;
    } else if (key === 'disallow' && inStarGroup) {
      if (val === '/') disallowRoot = true;
    } else if (key === 'sitemap' && val) {
      const clean = sanitizeCleanUrl(val, pageOrigin);
      if (clean && clean.startsWith(pageOrigin) && sitemaps.length < 5) {
        sitemaps.push(clean);
      }
    }
  }

  return {
    allowsAll: sawStarGroup ? !disallowRoot : true,
    sitemaps,
  };
}

export function extractSitemapUrls(xml: string, pageOrigin: string, maxUrls = 300): string[] {
  const urls: string[] = [];
  const seen = new Set<string>();
  for (const match of xml.matchAll(/<loc\b[^>]*>([\s\S]*?)<\/loc>/gi)) {
    const raw = match[1]?.trim();
    if (!raw) continue;
    const clean = sanitizeCleanUrl(raw, pageOrigin);
    if (!clean || !clean.startsWith(pageOrigin) || seen.has(clean)) continue;
    seen.add(clean);
    urls.push(clean);
    if (urls.length >= maxUrls) break;
  }
  return urls;
}
