import http from 'node:http';
import https from 'node:https';
import type { LookupFunction } from 'node:net';
import type { ContentVerificationResult } from '../src/types/audit.ts';
import { assertPublicTarget, type TargetAddress } from './publicTarget.ts';
import {
  FALLBACK_SLUGS,
  evaluateCandidateResponse,
  isTrustedCourtHost,
  verifyCourtPublicServicesCore,
  type CandidateResponse,
} from './contentVerifierCore.ts';

export type { CandidateResponse };
export { FALLBACK_SLUGS, evaluateCandidateResponse, isTrustedCourtHost };

export interface VerifyCourtContentInput {
  finalUrl: string;
  html?: string;
  sitemapUrls?: string[];
  validateTarget?: (url: string) => void;
  fetchCandidate?: (url: string) => Promise<CandidateResponse | null>;
  maxRequests?: number;
  deadlineMs?: number;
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

async function fetchSinglePinned(
  targetUrl: URL,
  address: TargetAddress,
  timeoutMs = 3500,
  maxBytes = 64 * 1024,
): Promise<{ status: number; location?: string; contentType: string; body: string; byteLength: number } | null> {
  return new Promise((resolve) => {
    let settled = false;
    let req: http.ClientRequest | undefined;
    const finish = (
      val: { status: number; location?: string; contentType: string; body: string; byteLength: number } | null,
    ) => {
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
          Accept: 'text/html, application/pdf, */*;q=0.8',
          'Accept-Encoding': 'identity',
          'User-Agent': 'JuruWebsiteBot/2.0 (+https://website.juru.ai.id)',
        },
        lookup: pinnedLookup(targetUrl.hostname, address),
        family: address.family,
        autoSelectFamily: false,
        agent: false,
        servername: targetUrl.hostname,
        rejectUnauthorized: true,
      };
      req = (targetUrl.protocol === 'https:' ? https : http).request(targetUrl, reqOptions, (res) => {
        const status = res.statusCode ?? 0;
        const contentType = String(res.headers['content-type'] ?? '').toLowerCase();
        const location = typeof res.headers.location === 'string' ? res.headers.location : undefined;
        if (status >= 300 && status < 400) {
          finish({ status, location, contentType, body: '', byteLength: 0 });
          return;
        }
        const chunks: Buffer[] = [];
        let bytes = 0;
        res.on('data', (chunk) => {
          if (settled) return;
          const buf = Buffer.from(chunk);
          bytes += buf.length;
          if (bytes >= maxBytes) {
            const combined = Buffer.concat([...chunks, buf]).subarray(0, maxBytes);
            finish({
              status,
              contentType,
              body: combined.toString('utf8'),
              byteLength: bytes,
            });
            return;
          }
          chunks.push(buf);
        });
        res.once('end', () => {
          const combined = Buffer.concat(chunks);
          finish({
            status,
            contentType,
            body: combined.toString('utf8'),
            byteLength: bytes,
          });
        });
        res.once('error', () => finish(null));
      });
      req.once('error', () => finish(null));
      req.end();
    } catch {
      finish(null);
    }
  });
}

async function defaultFetchCandidate(
  rawUrl: string,
  validateTarget?: (url: string) => void,
): Promise<CandidateResponse | null> {
  let currentUrl = rawUrl;
  for (let hop = 0; hop < 3; hop++) {
    let parsed: URL;
    try {
      parsed = new URL(currentUrl);
      if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password) {
        return null;
      }
      validateTarget?.(parsed.href);
    } catch {
      return null;
    }

    let primaryAddress: TargetAddress;
    try {
      const resolved = await assertPublicTarget(parsed.href);
      primaryAddress = resolved.addresses[0];
    } catch {
      return null;
    }

    const res = await fetchSinglePinned(parsed, primaryAddress);
    if (!res) return null;

    if (res.status >= 300 && res.status < 400 && res.location) {
      try {
        const nextUrl = new URL(res.location, parsed);
        if (!['http:', 'https:'].includes(nextUrl.protocol) || nextUrl.username || nextUrl.password) {
          return null;
        }
        currentUrl = nextUrl.href;
        continue;
      } catch {
        return null;
      }
    }

    return {
      status: res.status,
      contentType: res.contentType,
      body: res.body,
      byteLength: res.byteLength,
    };
  }
  return null;
}

export async function verifyCourtPublicServices(
  input: VerifyCourtContentInput,
): Promise<Record<string, ContentVerificationResult> | null> {
  const fetchCandidate =
    input.fetchCandidate ??
    ((targetUrl: string) => defaultFetchCandidate(targetUrl, input.validateTarget));
  return verifyCourtPublicServicesCore({
    finalUrl: input.finalUrl,
    html: input.html,
    sitemapUrls: input.sitemapUrls,
    fetchCandidate,
    maxRequests: input.maxRequests,
    deadlineMs: input.deadlineMs,
  });
}
