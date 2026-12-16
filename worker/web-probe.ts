import type {
  CookieHygieneDiagnostic,
  DeepDiagnostics,
  LlmsTxtDiagnostic,
  RobotsDiagnostic,
  SecurityTxtDiagnostic,
  SitemapDiagnostic,
  TransportDiagnostic,
} from '../src/types/audit.ts';
import type { CandidateResponse } from '../server/contentVerifierCore.ts';
import {
  extractSitemapUrls,
  inspectCookieHygiene,
  inspectDomDiagnostics,
  parseRobotsTxt,
  parseSecurityTxt,
} from '../server/diagnosticsCore.ts';

export interface TargetAddress {
  address: string;
  family: 4 | 6;
}

const utf8Encoder = new TextEncoder();
const utf8Decoder = new TextDecoder('utf-8', { fatal: false, ignoreBOM: false });

function parseIpv4Int(address: string): number | null {
  const parts = address.split('.');
  if (parts.length !== 4) return null;
  let value = 0;
  for (const part of parts) {
    if (!/^(?:0|[1-9]\d{0,2})$/.test(part)) return null;
    const octet = Number(part);
    if (octet < 0 || octet > 255) return null;
    value = value * 256 + octet;
  }
  return value;
}

function expandIpv6(address: string): bigint | null {
  if (!address || address.includes('.') || address.includes('%')) return null;
  const halves = address.split('::');
  if (halves.length > 2) return null;
  const left = halves[0] ? halves[0].split(':') : [];
  const right = halves[1] ? halves[1].split(':') : [];
  if (halves.length === 1 && left.length !== 8) return null;
  if (halves.length === 2 && left.length + right.length >= 8) return null;
  const missing = halves.length === 2 ? 8 - left.length - right.length : 0;
  const words = [...left, ...Array<string>(missing).fill('0'), ...right];
  if (words.length !== 8) return null;
  let result = 0n;
  for (const word of words) {
    if (!/^[0-9a-f]{1,4}$/i.test(word)) return null;
    result = (result << 16n) | BigInt(`0x${word}`);
  }
  return result;
}

const BLOCKED_V4_RANGES: Array<[number, number]> = [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.31.196.0', 24],
  ['192.52.193.0', 24],
  ['192.88.99.0', 24],
  ['192.168.0.0', 16],
  ['192.175.48.0', 24],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 4],
  ['240.0.0.0', 4],
].map(([network, prefix]) => [parseIpv4Int(String(network))!, Number(prefix)]);

export function isPublicAddress(record: { address: string; family: number }): boolean {
  if (!record || typeof record.address !== 'string' || record.address.includes('%')) return false;
  if (record.family === 4) {
    const addr = parseIpv4Int(record.address);
    if (addr === null) return false;
    return !BLOCKED_V4_RANGES.some(
      ([network, prefix]) => Math.floor(addr / 2 ** (32 - prefix)) === Math.floor(network / 2 ** (32 - prefix)),
    );
  }
  if (record.family === 6) {
    const addr = expandIpv6(record.address);
    if (addr === null) return false;
    const inRange = (network: string, prefix: number) => {
      const net = expandIpv6(network);
      if (net === null) return false;
      const shift = BigInt(128 - prefix);
      return addr >> shift === net >> shift;
    };
    return (
      inRange('2000::', 3) &&
      !inRange('2001::', 23) &&
      !inRange('2001:db8::', 32) &&
      !inRange('2002::', 16) &&
      !inRange('2620:4f:8000::', 48) &&
      !inRange('3ffe::', 16) &&
      !inRange('3fff::', 20)
    );
  }
  return false;
}

export function parsePublicUrl(rawUrl: string): URL {
  if (typeof rawUrl !== 'string' || /[\u0000-\u0020\u007f\\]/.test(rawUrl)) {
    throw new Error('URL tidak valid.');
  }
  if (rawUrl.includes('?') || rawUrl.includes('#')) {
    throw new Error('URL dengan kueri atau fragmen tidak diizinkan.');
  }
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new Error('URL tidak valid.');
  }
  if (!['http:', 'https:'].includes(url.protocol) || !/^https?:\/\//i.test(rawUrl)) {
    throw new Error('Protokol URL harus HTTP atau HTTPS.');
  }
  const authority = rawUrl.match(/^https?:\/\/([^/?#]*)/i)?.[1] ?? '';
  if (!authority || authority.endsWith(':')) throw new Error('Authority URL tidak valid.');
  if (url.username || url.password || authority.includes('@')) {
    throw new Error('URL dengan kredensial tidak diizinkan.');
  }
  if (url.port) throw new Error('Port URL harus port standar HTTP/HTTPS.');
  const hostname = url.hostname.toLowerCase().replace(/\.$/, '');
  const stripped = hostname.replace(/^\[|\]$/g, '');
  if (parseIpv4Int(stripped) !== null || expandIpv6(stripped) !== null) {
    throw new Error('URL alamat IP literal tidak diizinkan; gunakan hostname publik.');
  }
  const labels = hostname.split('.');
  const reserved = [
    'localhost',
    'local',
    'lan',
    'internal',
    'intranet',
    'home',
    'corp',
    'test',
    'invalid',
    'example',
    'localdomain',
    'onion',
    'arpa',
    'alt',
    'svc',
    'cluster',
    'private',
  ];
  if (
    labels.length < 2 ||
    labels.some((label) => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label)) ||
    hostname.length > 253 ||
    reserved.some((suffix) => hostname === suffix || hostname.endsWith(`.${suffix}`))
  ) {
    throw new Error('Hostname lokal, internal, reserved, atau tidak valid tidak diizinkan.');
  }
  url.hostname = hostname;
  return url;
}

interface DohAnswer {
  type?: number;
  data?: string;
}

export async function assertPublicTargetViaDoh(
  rawUrl: string,
  fetchImpl: typeof fetch = globalThis.fetch,
  timeoutMs = 8000,
): Promise<{ url: URL; addresses: TargetAddress[] }> {
  const url = parsePublicUrl(rawUrl);
  const queryType = async (rrtype: 'A' | 'AAAA', family: 4 | 6): Promise<TargetAddress[]> => {
    const endpoint = `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(url.hostname)}&type=${rrtype}`;
    const res = await fetchImpl(endpoint, {
      headers: { Accept: 'application/dns-json' },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) {
      throw new Error(`DoH HTTP ${res.status}`);
    }
    const payload = (await res.json()) as { Answer?: DohAnswer[] };
    const wantCode = family === 4 ? 1 : 28;
    const list: TargetAddress[] = [];
    for (const ans of payload.Answer ?? []) {
      if (ans?.type === wantCode && typeof ans.data === 'string') {
        list.push({ address: ans.data.trim(), family });
      }
    }
    return list;
  };

  let addresses: TargetAddress[];
  try {
    const [v4, v6] = await Promise.allSettled([queryType('A', 4), queryType('AAAA', 6)]);
    if (v4.status === 'rejected' && v6.status === 'rejected') {
      throw new Error('Resolusi DNS hostname gagal.');
    }
    addresses = [
      ...(v4.status === 'fulfilled' ? v4.value : []),
      ...(v6.status === 'fulfilled' ? v6.value : []),
    ];
  } catch (err) {
    if (err instanceof DOMException && err.name === 'TimeoutError') {
      throw new Error('Batas waktu DNS terlampaui.');
    }
    throw err instanceof Error ? err : new Error('Resolusi DNS hostname gagal.');
  }

  if (addresses.length === 0 || !addresses.every(isPublicAddress)) {
    throw new Error('DNS harus hanya berisi alamat IP publik.');
  }
  return { url, addresses };
}

async function readBoundedText(
  response: Response,
  maxBytes: number,
): Promise<{ text: string; byteLength: number }> {
  if (!response.body) {
    return { text: '', byteLength: 0 };
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value || value.byteLength === 0) continue;
      if (totalBytes + value.byteLength >= maxBytes) {
        const remaining = maxBytes - totalBytes;
        chunks.push(value.subarray(0, remaining));
        totalBytes += value.byteLength;
        await reader.cancel().catch(() => undefined);
        break;
      }
      chunks.push(value);
      totalBytes += value.byteLength;
    }
  } finally {
    reader.releaseLock();
  }

  const combined = new Uint8Array(chunks.reduce((sum, c) => sum + c.byteLength, 0));
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return {
    text: utf8Decoder.decode(combined),
    byteLength: totalBytes,
  };
}

function headersToRecord(headers: Headers): Record<string, string> {
  const out: Record<string, string> = {};
  headers.forEach((val, key) => {
    out[key.toLowerCase()] = val;
  });
  return out;
}

export async function fetchPublicHtmlWorker(
  rawUrl: string,
  options: {
    timeoutMs?: number;
    maxBytes?: number;
    maxRedirects?: number;
    fetchImpl?: typeof fetch;
    validateTarget?: (url: string) => void;
    assertTarget?: (url: string) => Promise<{ url: URL; addresses: TargetAddress[] }>;
  } = {},
): Promise<{
  url: string;
  status: number;
  headers: Record<string, string>;
  html: string;
  responseTimeMs: number;
}> {
  const timeoutMs = options.timeoutMs ?? 15000;
  const maxBytes = options.maxBytes ?? 512 * 1024;
  const maxRedirects = options.maxRedirects ?? 5;
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const resolveTarget =
    options.assertTarget ?? ((u: string) => assertPublicTargetViaDoh(u, fetchImpl));

  const startedAt = Date.now();
  let currentUrl = rawUrl;

  for (let hop = 0; hop <= maxRedirects; hop++) {
    options.validateTarget?.(currentUrl);
    const { url: parsed } = await resolveTarget(currentUrl);
    const elapsed = Date.now() - startedAt;
    const remainingMs = timeoutMs - elapsed;
    if (remainingMs <= 0) {
      throw new Error('Permintaan timeout.');
    }

    const res = await fetchImpl(parsed.href, {
      method: 'GET',
      redirect: 'manual',
      signal: AbortSignal.timeout(remainingMs),
      headers: {
        Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'id,en;q=0.8',
        'User-Agent': 'JuruWebsiteBot/2.0 (+https://website.juru.ai.id)',
      },
    });

    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get('location');
      await res.body?.cancel().catch(() => undefined);
      if (!location) {
        return {
          url: parsed.href,
          status: res.status,
          headers: headersToRecord(res.headers),
          html: '',
          responseTimeMs: Math.max(1, Date.now() - startedAt),
        };
      }
      if (hop === maxRedirects) {
        throw new Error('Terlalu banyak pengalihan.');
      }
      const nextUrl = new URL(location, parsed);
      if (!['http:', 'https:'].includes(nextUrl.protocol) || nextUrl.username || nextUrl.password) {
        throw new Error('URL redirect tidak valid.');
      }
      currentUrl = nextUrl.href;
      continue;
    }

    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    let html = '';
    if (!contentType || /html|xhtml|text\/plain/.test(contentType)) {
      const read = await readBoundedText(res, maxBytes);
      html = read.text;
    } else {
      await res.body?.cancel().catch(() => undefined);
    }

    return {
      url: parsed.href,
      status: res.status,
      headers: headersToRecord(res.headers),
      html,
      responseTimeMs: Math.max(1, Date.now() - startedAt),
    };
  }

  throw new Error('Terlalu banyak pengalihan.');
}

function parseCompressionHeader(raw: string | null): TransportDiagnostic['compression'] {
  const token = (raw ?? '').split(',')[0]?.trim().toLowerCase() ?? '';
  if (token === 'br' || token === 'zstd' || token === 'gzip' || token === 'deflate') {
    return token;
  }
  return 'none';
}

function readSetCookies(headers: Headers): string[] | string | undefined {
  const withGetSetCookie = headers as Headers & { getSetCookie?: () => string[] };
  if (typeof withGetSetCookie.getSetCookie === 'function') {
    const list = withGetSetCookie.getSetCookie();
    if (list.length > 0) return list;
  }
  return headers.get('set-cookie') ?? undefined;
}

async function fetchValidatedText(
  targetUrl: URL,
  options: {
    timeoutMs?: number;
    maxBytes?: number;
    fetchImpl: typeof fetch;
    validateTarget?: (url: string) => void;
    assertTarget: (url: string) => Promise<{ url: URL; addresses: TargetAddress[] }>;
  },
): Promise<{ status: number; location: string | null; headers: Headers; body: string } | null> {
  try {
    options.validateTarget?.(targetUrl.href);
    await options.assertTarget(targetUrl.href);
    const res = await options.fetchImpl(targetUrl.href, {
      method: 'GET',
      redirect: 'manual',
      signal: AbortSignal.timeout(options.timeoutMs ?? 3000),
      headers: {
        Accept: 'text/plain, application/xml, text/xml, text/html;q=0.8, */*;q=0.5',
      },
    });
    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get('location');
      await res.body?.cancel().catch(() => undefined);
      return { status: res.status, location, headers: res.headers, body: '' };
    }
    const { text } = await readBoundedText(res, options.maxBytes ?? 64 * 1024);
    return { status: res.status, location: null, headers: res.headers, body: text };
  } catch {
    return null;
  }
}

export async function collectDeepDiagnosticsWorker(
  finalUrl: string,
  html: string | undefined,
  deps: {
    validateTarget?: (url: string) => void;
    onSitemapUrls?: (urls: string[]) => void;
    fetchImpl?: typeof fetch;
    assertTarget?: (url: string) => Promise<{ url: URL; addresses: TargetAddress[] }>;
  } = {},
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

  const fetchImpl = deps.fetchImpl ?? globalThis.fetch;
  const assertTarget =
    deps.assertTarget ?? ((u: string) => assertPublicTargetViaDoh(u, fetchImpl));

  const httpUrl = new URL(`http://${parsed.hostname}/`);
  const robotsUrl = new URL('/robots.txt', parsed.origin);
  const llmsUrl = new URL('/llms.txt', parsed.origin);
  const securityTxtUrl = new URL('/.well-known/security.txt', parsed.origin);

  const canCheckHttpRedirect = (() => {
    try {
      deps.validateTarget?.(httpUrl.href);
      return true;
    } catch {
      return false;
    }
  })();

  const [httpRedirectResult, robotsResult, llmsResult, securityTxtResult, transportResult] =
    await Promise.allSettled([
      canCheckHttpRedirect
        ? fetchValidatedText(httpUrl, {
            timeoutMs: 3000,
            maxBytes: 4096,
            fetchImpl,
            validateTarget: deps.validateTarget,
            assertTarget,
          })
        : Promise.resolve(null),
      fetchValidatedText(robotsUrl, {
        timeoutMs: 3000,
        maxBytes: 64 * 1024,
        fetchImpl,
        validateTarget: deps.validateTarget,
        assertTarget,
      }),
      fetchValidatedText(llmsUrl, {
        timeoutMs: 2500,
        maxBytes: 16 * 1024,
        fetchImpl,
        validateTarget: deps.validateTarget,
        assertTarget,
      }),
      fetchValidatedText(securityTxtUrl, {
        timeoutMs: 2500,
        maxBytes: 8 * 1024,
        fetchImpl,
        validateTarget: deps.validateTarget,
        assertTarget,
      }),
      fetchValidatedText(parsed, {
        timeoutMs: 3000,
        maxBytes: 4096,
        fetchImpl,
        validateTarget: deps.validateTarget,
        assertTarget,
      }),
    ]);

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

  let transport: TransportDiagnostic | undefined;
  let cookieHygiene: CookieHygieneDiagnostic | undefined;
  if (transportResult.status === 'fulfilled' && transportResult.value) {
    const headers = transportResult.value.headers;
    const altSvc = headers.get('alt-svc') ?? '';
    const altSvcHttp3 = /\bh3(?:-\d+)?=/i.test(altSvc);
    transport = {
      httpVersion: altSvcHttp3 ? 'HTTP/3' : 'HTTP/2',
      alpnProtocol: altSvcHttp3 ? 'h3' : 'h2',
      altSvcHttp3,
      compression: parseCompressionHeader(headers.get('content-encoding')),
    };
    cookieHygiene = inspectCookieHygiene(readSetCookies(headers));
  }

  let llmsTxt: LlmsTxtDiagnostic = { status: null, present: false, bytes: null };
  if (llmsResult.status === 'fulfilled' && llmsResult.value) {
    const res = llmsResult.value;
    const isHtml = /<!doctype\s+html|<html\b/i.test(res.body);
    const present = res.status >= 200 && res.status < 300 && !isHtml && res.body.trim().length >= 20;
    llmsTxt = {
      status: res.status || null,
      present,
      bytes: present ? utf8Encoder.encode(res.body).byteLength : null,
    };
  }

  let securityTxt: SecurityTxtDiagnostic = { status: null, present: false, hasContact: false };
  if (securityTxtResult.status === 'fulfilled' && securityTxtResult.value) {
    const res = securityTxtResult.value;
    securityTxt = parseSecurityTxt(res.body, res.status || null);
  }

  let robots: RobotsDiagnostic = emptyRobots;
  let candidateSitemapUrl = new URL('/sitemap.xml', parsed.origin);
  if (robotsResult.status === 'fulfilled' && robotsResult.value) {
    const res = robotsResult.value;
    const isHtml = /<!doctype\s+html|<html\b/i.test(res.body);
    const present = res.status >= 200 && res.status < 300 && !isHtml;
    const parsedRobots = present
      ? parseRobotsTxt(res.body, parsed.origin)
      : { allowsAll: null, sitemaps: [] };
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
  const sitemapRes = await fetchValidatedText(candidateSitemapUrl, {
    timeoutMs: 3000,
    maxBytes: 128 * 1024,
    fetchImpl,
    validateTarget: deps.validateTarget,
    assertTarget,
  });
  if (sitemapRes) {
    const present =
      sitemapRes.status >= 200 &&
      sitemapRes.status < 300 &&
      /<(?:urlset|sitemapindex)\b/i.test(sitemapRes.body);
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
    tls: null,
    httpRedirectsToHttps,
    robots,
    sitemap,
    dom,
    ...(transport ? { transport } : {}),
    ...(cookieHygiene ? { cookieHygiene } : {}),
    llmsTxt,
    securityTxt,
  };
}

export function createWorkerCandidateFetcher(options: {
  validateTarget?: (url: string) => void;
  fetchImpl?: typeof fetch;
  assertTarget?: (url: string) => Promise<{ url: URL; addresses: TargetAddress[] }>;
} = {}) {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const assertTarget =
    options.assertTarget ?? ((u: string) => assertPublicTargetViaDoh(u, fetchImpl));

  return async function fetchCandidate(rawUrl: string): Promise<CandidateResponse | null> {
    let currentUrl = rawUrl;
    for (let hop = 0; hop < 3; hop++) {
      let parsed: URL;
      try {
        parsed = new URL(currentUrl);
        if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password) {
          return null;
        }
        options.validateTarget?.(parsed.href);
        await assertTarget(parsed.href);
      } catch {
        return null;
      }

      let res: Response;
      try {
        res = await fetchImpl(parsed.href, {
          method: 'GET',
          redirect: 'manual',
          signal: AbortSignal.timeout(3500),
          headers: {
            Accept: 'text/html, application/pdf, */*;q=0.8',
            'User-Agent': 'JuruWebsiteBot/2.0 (+https://website.juru.ai.id)',
          },
        });
      } catch {
        return null;
      }

      const contentType = String(res.headers.get('content-type') ?? '').toLowerCase();
      if (res.status >= 300 && res.status < 400) {
        const location = res.headers.get('location');
        await res.body?.cancel().catch(() => undefined);
        if (!location) {
          return { status: res.status, contentType, body: '', byteLength: 0 };
        }
        try {
          const nextUrl = new URL(location, parsed);
          if (!['http:', 'https:'].includes(nextUrl.protocol) || nextUrl.username || nextUrl.password) {
            return null;
          }
          currentUrl = nextUrl.href;
          continue;
        } catch {
          return null;
        }
      }

      try {
        const read = await readBoundedText(res, 64 * 1024);
        return {
          status: res.status,
          contentType,
          body: read.text,
          byteLength: read.byteLength,
        };
      } catch {
        return null;
      }
    }
    return null;
  };
}
