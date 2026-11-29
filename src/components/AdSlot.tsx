import { useEffect, useRef } from 'react';
import { useI18n } from '../i18n';
import type { PublicAppConfig } from '../types/audit';

declare global {
  interface Window {
    adsbygoogle?: Array<Record<string, unknown>> & { requestNonPersonalizedAds?: 0 | 1 };
    gtag?: (...args: unknown[]) => void;
  }
}

interface AdSlotProps {
  config: PublicAppConfig['adsense'];
  placement: keyof PublicAppConfig['adsense']['slots'];
  format?: 'horizontal' | 'rectangle' | 'auto';
  className?: string;
}

export function AdSlot({
  config,
  placement,
  format = 'horizontal',
  className = '',
}: AdSlotProps) {
  const { t } = useI18n();
  const insRef = useRef<HTMLModElement | null>(null);
  const pushedRef = useRef(false);

  const slotId = config.slots[placement];
  const active = Boolean(config.enabled && config.clientId && slotId);

  useEffect(() => {
    if (!active || pushedRef.current || typeof window === 'undefined') return;
    if (insRef.current?.getAttribute('data-adsbygoogle-status')) return;
    pushedRef.current = true;
    try {
      (window.adsbygoogle = window.adsbygoogle || []).push({});
    } catch {
      // Ad blockers or offline contexts are ignored silently.
    }
  }, [active, slotId, config.clientId]);

  if (!active || !config.clientId || !slotId) return null;

  const minHeightClass =
    format === 'rectangle' ? 'min-h-[250px]' : 'min-h-[90px]';

  return (
    <aside
      aria-label={t('ads.label')}
      data-ad-placement={placement}
      className={`print:hidden juru-card overflow-hidden px-3 py-2.5 text-center ${className}`}
    >
      <div className="mb-1.5 text-[10px] font-medium uppercase tracking-wider text-[var(--text-3)]">
        {t('ads.label')}
      </div>
      <div className={`flex w-full items-center justify-center overflow-hidden ${minHeightClass}`}>
        <ins
          ref={insRef}
          className="adsbygoogle block w-full"
          style={{ display: 'block', minHeight: format === 'rectangle' ? 250 : 90 }}
          data-ad-client={config.clientId}
          data-ad-slot={slotId}
          data-ad-format={format === 'horizontal' ? 'horizontal' : 'auto'}
          data-full-width-responsive="true"
        />
      </div>
    </aside>
  );
}
