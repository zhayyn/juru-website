import http from 'node:http';
import https from 'node:https';
import type { LookupFunction } from 'node:net';
import tls from 'node:tls';
import type {
  CookieHygieneDiagnostic,
  DeepDiagnostics,
  DomDiagnostics,
  LlmsTxtDiagnostic,
  RobotsDiagnostic,
  SitemapDiagnostic,
  TlsDiagnostic,
  TransportDiagnostic,
} from '../src/types/audit.ts';
import { assertPublicTarget, type TargetAddress } from './publicTarget.ts';

function sanitizeCleanUrl(raw: string | undefined, baseUrl: string): string | null {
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

function sanitizeText(value: unknown, max = 120): string | null {
  if (typeof value !== 'string') return null;
  const cleaned = value.replace(/[<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
  return cleaned || null;
}

export function inspectDomDiagnostics(html: string | null | undefined, pageUrl: string): DomDiagnostics | null {
  if (!html) return null;
  const htmlBytes = Buffer.byteLength(html, 'utf8');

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

  const twitterCard =
    /<meta\b[^>]*\bname\s*=\s*["']twitter:card["'][^>]*>/i.test(html);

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

function pinnedLookup(hostname: string, address: TargetAddress): LookupFunction {
  return (requestedHost, options, callback) => {
    if (requestedHost !== hostname) {
      callback(new Error('Hostname mismatch.'), '', 0);
      return;
    }
    if (typeof options === 'object' && options.all) {
      callback(null, [{ ...address }]);
    } else {
      callback(null, address.address, address.family);
    }
  };
}

async function inspectTlsWithAlpn(
  hostname: string,
  address: TargetAddress,
  timeoutMs = 3500,
): Promise<{ tls: TlsDiagnostic; alpnProtocol: string | null } | null> {
  return new Promise((resolve) => {
    let settled = false;
    const done = (val: { tls: TlsDiagnostic; alpnProtocol: string | null } | null) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve(val);
    };

    const socket = tls.connect(
      {
        host: address.address,
        port: 443,
        servername: hostname,
        ALPNProtocols: ['h2', 'http/1.1'],
        rejectUnauthorized: false,
        timeout: timeoutMs,
      },
      () => {
        try {
          const protocol = socket.getProtocol() ?? null;
          const alpnRaw = socket.alpnProtocol;
          const alpnProtocol = typeof alpnRaw === 'string' && alpnRaw && alpnRaw !== 'false' ? alpnRaw : null;
          const authorized = socket.authorized;
          const cert = socket.getPeerCertificate(false);
          const issuerRaw =
            cert?.issuer?.O || cert?.issuer?.CN || undefined;
          const issuer = sanitizeText(
            Array.isArray(issuerRaw) ? issuerRaw[0] : issuerRaw,
            120,
          );
          let validTo: string | null = null;
          let daysRemaining: number | null = null;
          if (cert?.valid_to) {
            const parsed = new Date(cert.valid_to);
            if (Number.isFinite(parsed.getTime())) {
              validTo = parsed.toISOString();
              daysRemaining = Math.floor((parsed.getTime() - Date.now()) / 86_400_000);
            }
          }
          done({ tls: { protocol, authorized, issuer, validTo, daysRemaining }, alpnProtocol });
        } catch {
          done(null);
        }
      },
    );

    socket.setTimeout(timeoutMs, () => done(null));
    socket.once('error', () => done(null));
  });
}

export async function inspectTlsCertificate(
  hostname: string,
  address: TargetAddress,
  timeoutMs = 3500,
): Promise<TlsDiagnostic | null> {
  const result = await inspectTlsWithAlpn(hostname, address, timeoutMs);
  return result?.tls ?? null;
}

type TransportHeadersSnapshot = {
  httpVersion: TransportDiagnostic['httpVersion'];
  altSvcHttp3: boolean;
  compression: TransportDiagnostic['compression'];
  cookieHygiene: CookieHygieneDiagnostic;
};

function parseCompressionHeader(raw: string | string[] | undefined): TransportDiagnostic['compression'] {
  const value = Array.isArray(raw) ? raw.join(',') : (raw ?? '');
  const token = value.split(',')[0]?.trim().toLowerCase() ?? '';
  if (token === 'br' || token === 'zstd' || token === 'gzip' || token === 'deflate') {
    return token;
  }
  return 'none';
}

async function inspectTransportAndCookies(
  targetUrl: URL,
  address: TargetAddress,
  timeoutMs = 3000,
): Promise<TransportHeadersSnapshot | null> {
  return new Promise((resolve) => {
    let settled = false;
    let req: http.ClientRequest | undefined;
    const finish = (val: TransportHeadersSnapshot | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      req?.destroy();
      resolve(val);
    };
    const timer = setTimeout(() => finish(null), timeoutMs);

    try {
      const reqOptions: https.RequestOptions & { autoSelectFamily: boolean } = {
        method: 'GET',
        headers: {
          Accept: 'text/html, application/xhtml+xml, */*',
          'Accept-Encoding': 'br, zstd, gzip, deflate',
        },
        lookup: pinnedLookup(targetUrl.hostname, address),
        family: address.family,
        autoSelectFamily: false,
        agent: false,
        servername: targetUrl.hostname,
        rejectUnauthorized: true,
      };
      req = (targetUrl.protocol === 'https:' ? https : http).request(
        targetUrl,
        reqOptions,
        (res) => {
          const altSvcRaw = res.headers['alt-svc'];
          const altSvcText = Array.isArray(altSvcRaw) ? altSvcRaw.join(', ') : (altSvcRaw ?? '');
          const altSvcHttp3 = /\bh3(?:-\d+)?=/i.test(altSvcText);
          const compression = parseCompressionHeader(res.headers['content-encoding']);
          const cookieHygiene = inspectCookieHygiene(res.headers['set-cookie']);
          const httpVersion: TransportDiagnostic['httpVersion'] = altSvcHttp3
            ? 'HTTP/3'
            : res.httpVersionMajor >= 2
              ? 'HTTP/2'
              : res.httpVersionMajor === 1
                ? 'HTTP/1.1'
                : null;
          res.destroy();
          finish({ httpVersion, altSvcHttp3, compression, cookieHygiene });
        },
      );
      req.once('error', () => finish(null));
      req.end();
    } catch {
      finish(null);
    }
  });
}

async function fetchPinnedText(
  targetUrl: URL,
  address: TargetAddress,
  options: { timeoutMs?: number; maxBytes?: number } = {},
): Promise<{ status: number; location?: string; body: string } | null> {
  const timeoutMs = options.timeoutMs ?? 3500;
  const maxBytes = options.maxBytes ?? 64 * 1024;
  return new Promise((resolve) => {
    let settled = false;
    let req: http.ClientRequest | undefined;
    const finish = (val: { status: number; location?: string; body: string } | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      req?.destroy();
      resolve(val);
    };
    const timer = setTimeout(() => finish(null), timeoutMs);

    try {
      const reqOptions: https.RequestOptions & { autoSelectFamily: boolean } = {
        method: 'GET',
        headers: { Accept: 'text/plain, application/xml, text/xml, */*', 'Accept-Encoding': 'identity' },
        lookup: pinnedLookup(targetUrl.hostname, address),
        family: address.family,
        autoSelectFamily: false,
        agent: false,
        servername: targetUrl.hostname,
        rejectUnauthorized: true,
      };
      req = (targetUrl.protocol === 'https:' ? https : http).request(
        targetUrl,
        reqOptions,
        (res) => {
          const status = res.statusCode ?? 0;
          const location = res.headers.location;
          if (status >= 300 && status < 400) {
            finish({ status, location, body: '' });
            return;
          }
          const chunks: Buffer[] = [];
          let bytes = 0;
          res.on('data', (chunk) => {
            if (settled) return;
            const buf = Buffer.from(chunk);
            bytes += buf.length;
            if (bytes > maxBytes) {
              finish({ status, body: Buffer.concat(chunks).toString('utf8') });
              return;
            }
            chunks.push(buf);
          });
          res.once('end', () => {
            finish({ status, body: Buffer.concat(chunks).toString('utf8') });
          });
          res.once('error', () => finish(null));
        },
      );
      req.once('error', () => finish(null));
      req.end();
    } catch {
      finish(null);
    }
  });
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

export async function collectDeepDiagnostics(
  finalUrl: string,
  html: string | undefined,
  deps: { validateTarget?: (url: string) => void; onSitemapUrls?: (urls: string[]) => void } = {},
): Promise<DeepDiagnostics> {
  const dom = inspectDomDiagnostics(html, finalUrl);
  const emptyRobots: RobotsDiagnostic = { status: null, present: false, allowsAll: null, sitemapCount: 0 };
  const emptySitemap: SitemapDiagnostic = { status: null, present: false, urlCount: null };

  let parsed: URL;
  try {
    parsed = new URL(finalUrl);
  } catch {
    return { tls: null, httpRedirectsToHttps: null, robots: emptyRobots, sitemap: emptySitemap, dom };
  }

  let addresses: TargetAddress[] = [];
  try {
    const resolved = await assertPublicTarget(`${parsed.protocol}//${parsed.hostname}/`);
    addresses = resolved.addresses;
  } catch {
    return { tls: null, httpRedirectsToHttps: null, robots: emptyRobots, sitemap: emptySitemap, dom };
  }
  const primaryAddress = addresses[0];

  const httpUrl = new URL(`http://${parsed.hostname}/`);
  const robotsUrl = new URL('/robots.txt', parsed.origin);
  const llmsUrl = new URL('/llms.txt', parsed.origin);

  const canCheckHttpRedirect = (() => {
    try {
      deps.validateTarget?.(httpUrl.href);
      return true;
    } catch {
      return false;
    }
  })();

  const [tlsResult, httpRedirectResult, robotsResult, llmsResult, transportResult] = await Promise.allSettled([
    parsed.protocol === 'https:' ? inspectTlsWithAlpn(parsed.hostname, primaryAddress) : Promise.resolve(null),
    canCheckHttpRedirect ? fetchPinnedText(httpUrl, primaryAddress, { timeoutMs: 3000, maxBytes: 4096 }) : Promise.resolve(null),
    fetchPinnedText(robotsUrl, primaryAddress, { timeoutMs: 3000, maxBytes: 64 * 1024 }),
    fetchPinnedText(llmsUrl, primaryAddress, { timeoutMs: 2500, maxBytes: 16 * 1024 }),
    inspectTransportAndCookies(parsed, primaryAddress, 3000),
  ]);

  const tlsWrapped = tlsResult.status === 'fulfilled' ? tlsResult.value : null;
  const tlsInfo = tlsWrapped?.tls ?? null;
  const alpnProtocol = tlsWrapped?.alpnProtocol ?? null;
  const transportSnap = transportResult.status === 'fulfilled' ? transportResult.value : null;
  const httpVersion: TransportDiagnostic['httpVersion'] =
    transportSnap?.altSvcHttp3
      ? 'HTTP/3'
      : alpnProtocol === 'h2'
        ? 'HTTP/2'
        : alpnProtocol === 'http/1.1'
          ? 'HTTP/1.1'
          : transportSnap?.httpVersion ?? null;
  const transport: TransportDiagnostic = {
    httpVersion,
    alpnProtocol,
    altSvcHttp3: Boolean(transportSnap?.altSvcHttp3),
    compression: transportSnap?.compression ?? null,
  };
  const cookieHygiene = transportSnap?.cookieHygiene ?? null;
  let llmsTxt: LlmsTxtDiagnostic = { status: null, present: false, bytes: null };
  if (llmsResult.status === 'fulfilled' && llmsResult.value) {
    const res = llmsResult.value;
    const isHtml = /<!doctype\s+html|<html\b/i.test(res.body);
    const present = res.status >= 200 && res.status < 300 && !isHtml && res.body.trim().length >= 20;
    llmsTxt = {
      status: res.status || null,
      present,
      bytes: present ? Buffer.byteLength(res.body, 'utf8') : null,
    };
  }

  let httpRedirectsToHttps: boolean | null = null;
  if (httpRedirectResult.status === 'fulfilled' && httpRedirectResult.value) {
    const res = httpRedirectResult.value;
    if (res.status >= 300 && res.status < 400 && res.location) {
      try {
        const dest = new URL(res.location, httpUrl);
        httpRedirectsToHttps = dest.protocol === 'https:';
      } catch {
        httpRedirectsToHttps = false;
      }
    } else if (res.status > 0) {
      httpRedirectsToHttps = false;
    }
  }

  let robots: RobotsDiagnostic = emptyRobots;
  let candidateSitemapUrl = new URL('/sitemap.xml', parsed.origin);
  if (robotsResult.status === 'fulfilled' && robotsResult.value) {
    const res = robotsResult.value;
    const isHtml = /<!doctype\s+html|<html\b/i.test(res.body);
    const present = res.status >= 200 && res.status < 300 && !isHtml;
    const parsedRobots = present ? parseRobotsTxt(res.body, parsed.origin) : { allowsAll: null, sitemaps: [] };
    robots = {
      status: res.status || null,
      present,
      allowsAll: parsedRobots.allowsAll,
      sitemapCount: parsedRobots.sitemaps.length,
    };
    if (parsedRobots.sitemaps[0]) {
      try {
        candidateSitemapUrl = new URL(parsedRobots.sitemaps[0]);
      } catch {
        // keep /sitemap.xml
      }
    }
  }

  let sitemap: SitemapDiagnostic = emptySitemap;
  const sitemapRes = await fetchPinnedText(candidateSitemapUrl, primaryAddress, {
    timeoutMs: 3000,
    maxBytes: 128 * 1024,
  });
  if (sitemapRes) {
    const present = sitemapRes.status >= 200 && sitemapRes.status < 300 && /<(?:urlset|sitemapindex)\b/i.test(sitemapRes.body);
    const matches = present ? sitemapRes.body.match(/<(?:loc|sitemap)\b/gi) : null;
    if (present && deps.onSitemapUrls) {
      deps.onSitemapUrls(extractSitemapUrls(sitemapRes.body, parsed.origin));
    }
    sitemap = {
      status: sitemapRes.status || null,
      present,
      urlCount: present ? (matches ? matches.length : 0) : null,
    };
  }

  return {
    tls: tlsInfo,
    httpRedirectsToHttps,
    robots,
    sitemap,
    dom,
    transport,
    cookieHygiene,
    llmsTxt,
  };
}
