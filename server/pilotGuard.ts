import { timingSafeEqual } from 'node:crypto';
import type { RequestHandler } from 'express';

type PilotConfig = { accessToken: string | null; allowedTargets: string[] };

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

export function createPilotGate(
  config: PilotConfig,
  options: { isProduction?: boolean; adsenseEnabled?: boolean } = {},
): RequestHandler {
  const expected = config.accessToken === null ? null : Buffer.from(`prakom:${config.accessToken}`, 'utf8');
  return (req, res, next) => {
    const headers: Record<string, string> = {
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
      'X-Frame-Options': 'DENY',
    };
    if (options.isProduction) {
      headers['Content-Security-Policy'] = options.adsenseEnabled ? ADSENSE_CSP : PRODUCTION_CSP;
    }
    res.set(headers);
    if (expected === null || (req.method === 'GET' && req.originalUrl.split('?')[0] === '/api/health')) {
      next();
      return;
    }
    const match = /^Basic ([A-Za-z0-9+/]+={0,2})$/i.exec(req.get('authorization') || '');
    if (match) {
      const candidate = Buffer.from(match[1], 'base64');
      const canonical = candidate.toString('base64') === match[1];
      // Pad unequal inputs to avoid crypto exceptions; never accept padded credentials.
      const sameLength = candidate.length === expected.length;
      const equal = timingSafeEqual(sameLength ? candidate : Buffer.alloc(expected.length), expected);
      if (canonical && sameLength && equal) {
        next();
        return;
      }
    }
    res.set('WWW-Authenticate', 'Basic realm="Juru Website Pilot", charset="UTF-8"');
    res.set('Cache-Control', 'no-store');
    res.status(401).type('text/plain').send('Authentication required.');
  };
}

export function assertPilotTarget(url: string, config: PilotConfig): void {
  if (!config.allowedTargets.length) return;
  let hostname: string;
  try {
    hostname = new URL(url).hostname;
  } catch {
    throw new Error('Pilot target is not allowed.');
  }
  if (!config.allowedTargets.includes(hostname)) throw new Error('Pilot target is not allowed.');
}

// Syntax only: public IP resolution and redirect safety remain the caller's SSRF boundary.
function isDomain(host: string): boolean {
  const labels = host.split('.');
  const reserved = /(?:^|\.)(?:localhost|localdomain|local|internal|lan|home|test|invalid|example|onion|arpa|corp|svc|cluster|private|alt)$/;
  return host.length <= 253 && labels.length >= 2 && !reserved.test(host)
    && labels.every(label => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label))
    && /^(?:[a-z]{2,63}|xn--[a-z0-9-]+)$/.test(labels.at(-1)!);
}

export function parsePilotConfig(env: NodeJS.ProcessEnv): PilotConfig {
  const host = env.HOST || '127.0.0.1';
  const explicitHosts = (env.ALLOWED_HOSTS || '').split(',').map(value => value.trim()).filter(Boolean);
  const isLoopback = ['127.0.0.1', 'localhost', '::1'].includes(host);

  if (env.PUBLIC_MODE === 'true') {
    if (!isLoopback && !explicitHosts.length) {
      throw new Error('Non-loopback public binding requires explicit ALLOWED_HOSTS.');
    }
    return { accessToken: null, allowedTargets: [] };
  }

  const accessToken = env.PILOT_ACCESS_TOKEN || null;
  if (accessToken !== null && (accessToken.length < 24 || !accessToken.trim() || /[:\x00-\x1f\x7f]/.test(accessToken))) {
    throw new Error('Invalid pilot access token configuration.');
  }
  const rawTargets = env.PILOT_ALLOWED_TARGETS || '';
  if (/[^\x20-\x7e]/.test(rawTargets)) throw new Error('Invalid pilot target configuration.');
  const targets = rawTargets ? rawTargets.split(',').map(value => value.trim().toLowerCase()) : [];
  if (targets.some(value => !isDomain(value))) throw new Error('Invalid pilot target configuration.');
  const allowedTargets = [...new Set(targets)];
  if (!isLoopback && (!accessToken || !explicitHosts.length || !allowedTargets.length)) {
    throw new Error('Non-loopback pilot binding requires explicit access and host/target allowlists.');
  }
  return { accessToken, allowedTargets };
}
