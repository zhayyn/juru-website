export interface AdSenseConfig {
  enabled: boolean;
  clientId: string | null;
  publisherNumericId: string | null;
  autoAds: boolean;
  slots: {
    top: string | null;
    report: string | null;
    ranking: string | null;
    footer: string | null;
  };
  contactEmail: string | null;
}

const CLIENT_ID_RE = /^ca-pub-(\d{10,20})$/;
const SLOT_ID_RE = /^\d{6,20}$/;
const EMAIL_RE = /^[^\s@<>]{1,64}@[^\s@<>]{1,128}\.[^\s@<>]{2,24}$/;

function cleanSlot(raw: string | undefined, fallback: string | null): string | null {
  const trimmed = raw?.trim();
  if (trimmed && SLOT_ID_RE.test(trimmed)) return trimmed;
  return fallback;
}

export function resolveAdSenseConfig(
  env: Readonly<Record<string, string | undefined>> = process.env,
): AdSenseConfig {
  const rawClient = env.ADSENSE_CLIENT_ID?.trim() ?? '';
  const match = CLIENT_ID_RE.exec(rawClient);
  const clientId = match ? rawClient : null;
  const publisherNumericId = match ? match[1] : null;
  const enabled = Boolean(clientId);

  const defaultSlot = cleanSlot(env.ADSENSE_DEFAULT_SLOT, null);
  const slots = {
    top: enabled ? cleanSlot(env.ADSENSE_SLOT_TOP, defaultSlot) : null,
    report: enabled ? cleanSlot(env.ADSENSE_SLOT_REPORT, defaultSlot) : null,
    ranking: enabled ? cleanSlot(env.ADSENSE_SLOT_RANKING, defaultSlot) : null,
    footer: enabled ? cleanSlot(env.ADSENSE_SLOT_FOOTER, defaultSlot) : null,
  };

  const autoAds = enabled && env.ADSENSE_AUTO_ADS !== 'false';
  const rawEmail = env.CONTACT_EMAIL?.trim() ?? '';
  const contactEmail = EMAIL_RE.test(rawEmail) ? rawEmail : null;

  return {
    enabled,
    clientId,
    publisherNumericId,
    autoAds,
    slots,
    contactEmail,
  };
}

export function buildAdsTxt(config: AdSenseConfig): string | null {
  if (!config.enabled || !config.publisherNumericId) return null;
  return `google.com, pub-${config.publisherNumericId}, DIRECT, f08c47fec0942fa0\n`;
}

export function injectAdSenseIntoHtml(html: string, config: AdSenseConfig): string {
  if (!config.enabled || !config.clientId) return html;
  const metaTag = `<meta name="google-adsense-account" content="${config.clientId}" />`;
  const scriptTag = config.autoAds
    ? `\n    <script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${config.clientId}" crossorigin="anonymous"></script>`
    : '';
  return html.replace('</head>', `    ${metaTag}${scriptTag}\n  </head>`);
}
