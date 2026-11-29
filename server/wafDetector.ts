import type { WafProtectionSignal } from '../src/types/audit.ts';

const BLOCKED_WAF_STATUSES = new Set([403, 406, 429, 451, 503]);

const CHALLENGE_HTML_PATTERNS: ReadonlyArray<{ provider: string; re: RegExp }> = [
  {
    provider: 'Cloudflare WAF',
    re: /cdn-cgi\/challenge-platform|__cf_chl_|cf-challenge|attention required!\s*\|\s*cloudflare/i,
  },
  {
    provider: 'Sucuri WAF',
    re: /sucuri website firewall|cloudproxy@sucuri\.net|access denied\s*-\s*sucuri/i,
  },
  {
    provider: 'Imperva WAF',
    re: /incapsula incident id|_incapsula_resource|powered by imperva/i,
  },
  {
    provider: 'Imunify360 / ModSecurity',
    re: /imunify360|webshield|mod_security|modsecurity|bitninja|one moment, please|bot verification/i,
  },
  {
    provider: 'AWS WAF',
    re: /awswaf|request blocked by aws/i,
  },
];

function lowerHeaders(headers: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(headers)) {
    if (typeof v === 'string') out[k.toLowerCase()] = v;
  }
  return out;
}

export function detectWafProtection(
  statusCode: number | null,
  headers: Record<string, string>,
  html = '',
): WafProtectionSignal {
  const h = lowerHeaders(headers);
  const blockedStatus = statusCode !== null && BLOCKED_WAF_STATUSES.has(statusCode);
  const serverVal = h['server'] ?? '';

  let provider: string | null = null;
  if (h['cf-mitigated'] || (h['cf-ray'] && blockedStatus) || /cloudflare/i.test(serverVal)) {
    provider = blockedStatus || h['cf-mitigated'] ? 'Cloudflare WAF' : 'Cloudflare Edge';
  } else if (h['x-sucuri-id'] || h['x-sucuri-cache'] || /sucuri/i.test(serverVal)) {
    provider = 'Sucuri WAF';
  } else if (h['x-iinfo'] || /imperva|incapsula/i.test(h['x-cdn'] ?? '')) {
    provider = 'Imperva WAF';
  } else if (h['x-akamai-transformed'] || h['akamai-grn'] || /akamaighost/i.test(serverVal)) {
    provider = 'Akamai Edge WAF';
  } else if (h['x-amzn-waf-action'] || (h['x-amz-cf-id'] && blockedStatus)) {
    provider = 'AWS WAF / CloudFront';
  } else if (/ddos-guard|bitninja|imunify360|mod_security|modsecurity/i.test(serverVal) || h['x-imunify360'] || h['x-waf']) {
    provider = 'Active Web Firewall';
  }

  if (!provider && html) {
    for (const pattern of CHALLENGE_HTML_PATTERNS) {
      if (pattern.re.test(html)) {
        provider = pattern.provider;
        break;
      }
    }
  }

  if (blockedStatus) {
    const resolvedProvider = provider ?? `Firewall / Proteksi HTTP ${statusCode}`;
    return {
      detected: true,
      provider: resolvedProvider,
      blockedProbe: true,
      bonusPoints: 20,
      reason: `${resolvedProvider} melindungi situs dari pemindaian otomatis (HTTP ${statusCode}); dihitung sebagai poin pengamanan tambahan.`,
    };
  }

  if (provider) {
    return {
      detected: true,
      provider,
      blockedProbe: false,
      bonusPoints: 10,
      reason: `Proteksi tepi aktif (${provider}) terdeteksi melalui header respons.`,
    };
  }

  return {
    detected: false,
    provider: null,
    blockedProbe: false,
    bonusPoints: 0,
    reason: 'Tidak terdeteksi firewall tepi atau tantangan anti-bot.',
  };
}
