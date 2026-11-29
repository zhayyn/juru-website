import type { PublicAppConfig } from '../types/audit';

export const DEFAULT_PUBLIC_CONFIG: PublicAppConfig = {
  adsense: {
    enabled: false,
    clientId: null,
    autoAds: false,
    slots: { top: null, report: null, ranking: null, footer: null },
  },
  contactEmail: null,
  publicReportsEnabled: false,
};

export async function fetchPublicConfig(signal?: AbortSignal): Promise<PublicAppConfig> {
  try {
    const res = await fetch('/api/public-config', { signal });
    if (!res.ok) return DEFAULT_PUBLIC_CONFIG;
    return (await res.json()) as PublicAppConfig;
  } catch {
    return DEFAULT_PUBLIC_CONFIG;
  }
}
