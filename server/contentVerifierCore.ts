import { COURT_SERVICE_PATTERNS } from '../src/scoring/juruScore.ts';
import type { CheckStatus, ContentVerificationResult } from '../src/types/audit.ts';
import { extractPageLinks } from './checklist.ts';

export interface CandidateResponse {
  status: number;
  contentType: string;
  body: string;
  byteLength: number;
}

export interface VerifyCourtContentCoreInput {
  finalUrl: string;
  html?: string;
  sitemapUrls?: string[];
  fetchCandidate: (url: string) => Promise<CandidateResponse | null>;
  maxRequests?: number;
  deadlineMs?: number;
}

const TRUSTED_EXACT_HOSTS = new Set([
  'ecourt.mahkamahagung.go.id',
  'siwas.mahkamahagung.go.id',
  'elhkpn.kpk.go.id',
  'lapor.go.id',
  'www.lapor.go.id',
  'mahkamahagung.go.id',
  'www.mahkamahagung.go.id',
  'badilag.mahkamahagung.go.id',
  'badilum.mahkamahagung.go.id',
  'putusan3.mahkamahagung.go.id',
  'jdih.mahkamahagung.go.id',
]);

export function isTrustedCourtHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/\.$/, '');
  if (TRUSTED_EXACT_HOSTS.has(host)) return true;
  return /^sipp\.[a-z0-9.-]+\.go\.id$/i.test(host);
}

export const FALLBACK_SLUGS: Record<string, string[]> = {
  visi_misi: ['/visi-misi', '/profil/visi-dan-misi'],
  profil_struktur: ['/profil', '/struktur-organisasi'],
  anggaran_dipa: ['/transparansi-anggaran', '/dipa'],
  layanan_hukum: ['/posbakum', '/bantuan-hukum'],
  panjar_biaya: ['/panjar-biaya-perkara', '/biaya-perkara'],
  maklumat_pelayanan: ['/maklumat-pelayanan', '/ptsp'],
  survei_skm_ipk: ['/skm', '/survei-kepuasan-masyarakat'],
};

function sanitizeEvidenceUrl(raw: string): string | undefined {
  try {
    const parsed = new URL(raw);
    if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password) {
      return undefined;
    }
    parsed.search = '';
    parsed.hash = '';
    return parsed.href.slice(0, 300);
  } catch {
    return undefined;
  }
}

function cleanValue(raw: string): string {
  return raw.replace(/[<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
}

function stripVisibleText(html: string): { title: string; h1: string; text: string } {
  const titleMatch = html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
  const h1Match = html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i);
  const stripTags = (s: string) => s.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  const title = titleMatch ? stripTags(titleMatch[1]) : '';
  const h1 = h1Match ? stripTags(h1Match[1]) : '';

  const cleaned = html
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style|noscript|template|svg)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  return { title, h1, text: cleaned };
}

export function evaluateCandidateResponse(
  res: CandidateResponse | null,
): {
  status: CheckStatus;
  contentKind: ContentVerificationResult['contentKind'];
  httpStatus: number | null;
  textLength: number;
  value: string;
} {
  if (!res || res.status === 0) {
    return {
      status: 'fail',
      contentKind: 'none',
      httpStatus: res?.status ?? null,
      textLength: 0,
      value: 'Tidak dapat diakses',
    };
  }

  if (res.status < 200 || res.status >= 300) {
    return {
      status: 'fail',
      contentKind: 'none',
      httpStatus: res.status,
      textLength: 0,
      value: cleanValue(`HTTP ${res.status}`),
    };
  }

  if (res.contentType.includes('application/pdf') || res.body.startsWith('%PDF-')) {
    const validPdf = res.byteLength >= 2048;
    return {
      status: validPdf ? 'pass' : 'warn',
      contentKind: 'pdf',
      httpStatus: res.status,
      textLength: res.byteLength,
      value: validPdf ? '200 OK · PDF' : '200 OK · PDF kosong',
    };
  }

  const wafChallengeRe =
    /cdn-cgi\/challenge-platform|__cf_chl_|attention required!\s*\|\s*cloudflare|<title>\s*just a moment\.\.\.\s*<\/title>/i;
  if (wafChallengeRe.test(res.body)) {
    return {
      status: 'warn',
      contentKind: 'html',
      httpStatus: res.status,
      textLength: 0,
      value: 'Terhalang WAF/anti-bot',
    };
  }

  const { title, h1, text } = stripVisibleText(res.body);
  const soft404Heading =
    /\b(?:404|halaman tidak ditemukan|page not found|not found|coming soon|under construction|sedang dalam perbaikan)\b/i;
  const soft404 =
    soft404Heading.test(title) ||
    soft404Heading.test(h1) ||
    (text.length < 300 && soft404Heading.test(text));

  if (!soft404 && text.length >= 200) {
    return {
      status: 'pass',
      contentKind: 'html',
      httpStatus: res.status,
      textLength: text.length,
      value: '200 OK · HTML',
    };
  }

  return {
    status: 'warn',
    contentKind: 'html',
    httpStatus: res.status,
    textLength: text.length,
    value: soft404 ? '200 OK · Soft 404' : '200 OK · Konten tipis',
  };
}

function detectHomepageSection(indicatorId: string, visibleText: string): boolean {
  if (indicatorId === 'visi_misi') {
    return /\bvisi\b[\s\S]{15,500}\bmisi\b/i.test(visibleText);
  }
  if (indicatorId === 'maklumat_pelayanan') {
    return /\bmaklumat\s+pelayanan\b[\s\S]{15,350}/i.test(visibleText);
  }
  return false;
}

export async function verifyCourtPublicServicesCore(
  input: VerifyCourtContentCoreInput,
): Promise<Record<string, ContentVerificationResult> | null> {
  let pageUrl: URL;
  try {
    pageUrl = new URL(input.finalUrl);
  } catch {
    return null;
  }

  const maxRequests = Math.max(1, input.maxRequests ?? 12);
  const deadlineMs = Math.max(500, input.deadlineMs ?? 9000);
  const startedAt = Date.now();
  const sitemapUrls = input.sitemapUrls ?? [];
  const extracted = extractPageLinks(input.html, pageUrl.href);
  const visibleText = input.html ? stripVisibleText(input.html).text : '';

  type BoundedFetchOutcome = { skipped: true } | { skipped: false; res: CandidateResponse | null };

  let requestsUsed = 0;
  const responseCache = new Map<string, Promise<CandidateResponse | null>>();
  const fetchBounded = async (targetUrl: string): Promise<BoundedFetchOutcome> => {
    const clean = sanitizeEvidenceUrl(targetUrl);
    if (!clean) return { skipped: false, res: null };
    if (responseCache.has(clean)) {
      return { skipped: false, res: await responseCache.get(clean)! };
    }
    if (requestsUsed >= maxRequests || Date.now() - startedAt >= deadlineMs) {
      return { skipped: true };
    }
    requestsUsed += 1;
    const work = input.fetchCandidate(clean).catch(() => null);
    responseCache.set(clean, work);
    return { skipped: false, res: await work };
  };

  interface DiscoveredCandidate {
    url: string;
    layer: ContentVerificationResult['discoveryLayer'];
    sameOrigin: boolean;
    trustedExternal: boolean;
  }

  const discovered = new Map<string, DiscoveredCandidate>();

  for (const { id, pattern } of COURT_SERVICE_PATTERNS) {
    let best: DiscoveredCandidate | null = null;
    for (const link of extracted.links) {
      let parsedLink: URL;
      try {
        parsedLink = new URL(link.url);
      } catch {
        continue;
      }
      const cleanHref = sanitizeEvidenceUrl(parsedLink.href);
      if (!cleanHref) continue;

      let decodedPath = parsedLink.pathname;
      try {
        decodedPath = decodeURIComponent(parsedLink.pathname);
      } catch {
        // keep encoded pathname
      }
      const haystack = `${link.text} ${parsedLink.hostname}${decodedPath}`;
      if (!pattern.test(haystack)) continue;

      const sameOrigin = parsedLink.origin === pageUrl.origin;
      const trustedExternal = !sameOrigin && isTrustedCourtHost(parsedLink.hostname);
      const rank = sameOrigin ? 3 : trustedExternal ? 2 : 1;
      const bestRank = !best ? 0 : best.sameOrigin ? 3 : best.trustedExternal ? 2 : 1;
      if (rank > bestRank) {
        best = { url: cleanHref, layer: 'homepage_link', sameOrigin, trustedExternal };
        if (sameOrigin) break;
      }
    }

    if (best) {
      discovered.set(id, best);
      continue;
    }

    if (detectHomepageSection(id, visibleText)) {
      const cleanHome = sanitizeEvidenceUrl(pageUrl.href);
      if (cleanHome) {
        discovered.set(id, {
          url: cleanHome,
          layer: 'homepage_section',
          sameOrigin: true,
          trustedExternal: false,
        });
        continue;
      }
    }

    for (const smUrl of sitemapUrls) {
      let parsedSm: URL;
      try {
        parsedSm = new URL(smUrl);
      } catch {
        continue;
      }
      let decodedPath = parsedSm.pathname;
      try {
        decodedPath = decodeURIComponent(parsedSm.pathname);
      } catch {
        // keep raw path
      }
      if (pattern.test(decodedPath)) {
        const cleanSm = sanitizeEvidenceUrl(parsedSm.href);
        if (cleanSm) {
          discovered.set(id, {
            url: cleanSm,
            layer: 'sitemap',
            sameOrigin: parsedSm.origin === pageUrl.origin,
            trustedExternal: isTrustedCourtHost(parsedSm.hostname),
          });
          break;
        }
      }
    }
  }

  const results: Record<string, ContentVerificationResult> = {};
  const primaryEntries = Array.from(discovered.entries());
  const verifyPrimary = async (id: string, candidate: DiscoveredCandidate) => {
    if (candidate.layer === 'homepage_section') {
      results[id] = {
        status: 'pass',
        evidenceUrl: candidate.url,
        httpStatus: 200,
        discoveryLayer: 'homepage_section',
        contentKind: 'html',
        textLength: visibleText.length,
        value: 'Beranda · HTML',
      };
      return;
    }

    if (!candidate.sameOrigin) {
      results[id] = candidate.trustedExternal
        ? {
            status: 'pass',
            evidenceUrl: candidate.url,
            discoveryLayer: candidate.layer,
            contentKind: 'external',
            value: 'Portal resmi',
          }
        : {
            status: 'warn',
            evidenceUrl: candidate.url,
            discoveryLayer: candidate.layer,
            contentKind: 'external',
            value: 'Tautan eksternal',
          };
      return;
    }

    const outcome = await fetchBounded(candidate.url);
    if (outcome.skipped) {
      results[id] = {
        status: 'warn',
        evidenceUrl: candidate.url,
        discoveryLayer: candidate.layer,
        contentKind: 'html',
        value: 'Tautan terdeteksi',
      };
      return;
    }
    const evaluated = evaluateCandidateResponse(outcome.res);
    results[id] = {
      status: evaluated.status,
      evidenceUrl: candidate.url,
      httpStatus: evaluated.httpStatus,
      discoveryLayer: candidate.layer,
      contentKind: evaluated.contentKind,
      textLength: evaluated.textLength,
      value: evaluated.value,
    };
  };

  for (let i = 0; i < primaryEntries.length; i += 4) {
    const batch = primaryEntries.slice(i, i + 4);
    await Promise.all(batch.map(([id, candidate]) => verifyPrimary(id, candidate)));
  }

  for (const { id } of COURT_SERVICE_PATTERNS) {
    if (results[id]) continue;
    const slugs = FALLBACK_SLUGS[id] ?? [];
    let resolvedFallback: ContentVerificationResult | null = null;

    for (const slug of slugs.slice(0, 2)) {
      if (requestsUsed >= maxRequests || Date.now() - startedAt >= deadlineMs) break;
      const candidateUrl = sanitizeEvidenceUrl(new URL(slug, pageUrl.origin).href);
      if (!candidateUrl) continue;
      const outcome = await fetchBounded(candidateUrl);
      if (outcome.skipped) break;
      const res = outcome.res;
      if (!res || res.status < 200 || res.status >= 300) continue;
      const evaluated = evaluateCandidateResponse(res);
      if (evaluated.status === 'pass' || evaluated.status === 'warn') {
        resolvedFallback = {
          status: evaluated.status,
          evidenceUrl: candidateUrl,
          httpStatus: evaluated.httpStatus,
          discoveryLayer: 'fallback_path',
          contentKind: evaluated.contentKind,
          textLength: evaluated.textLength,
          value: evaluated.value,
        };
        break;
      }
    }

    results[id] = resolvedFallback ?? {
      status: 'fail',
      contentKind: 'none',
      value: 'Tidak ditemukan',
    };
  }

  const hits = Object.values(results).filter((r) => r.status === 'pass' || r.status === 'warn').length;
  if (!extracted.reliable && sitemapUrls.length < 5 && hits < 3) {
    return null;
  }

  return results;
}
