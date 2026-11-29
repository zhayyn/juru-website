import { useEffect, useState } from 'react';
import { Shield } from 'lucide-react';
import { useI18n } from '../i18n';

export type ConsentChoice = 'all' | 'essential';
const CONSENT_KEY = 'juru_consent';

export function applyConsentChoice(choice: ConsentChoice) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(CONSENT_KEY, choice);
  } catch {
    // ignore storage errors
  }
  const granted = choice === 'all' ? 'granted' : 'denied';
  if (typeof window.gtag === 'function') {
    window.gtag('consent', 'update', {
      ad_storage: granted,
      ad_user_data: granted,
      ad_personalization: granted,
    });
  }
  const q = (window.adsbygoogle = window.adsbygoogle || []);
  q.requestNonPersonalizedAds = choice === 'essential' ? 1 : 0;
}

interface ConsentBannerProps {
  forceOpen?: boolean;
  onResolved?: () => void;
  onOpenPrivacy?: () => void;
}

export function ConsentBanner({
  forceOpen = false,
  onResolved,
  onOpenPrivacy,
}: ConsentBannerProps) {
  const { t } = useI18n();
  const [mounted, setMounted] = useState(false);
  const [choice, setChoice] = useState<ConsentChoice | null>(null);

  useEffect(() => {
    setMounted(true);
    try {
      const saved = window.localStorage.getItem(CONSENT_KEY);
      if (saved === 'all' || saved === 'essential') {
        setChoice(saved);
        applyConsentChoice(saved);
      }
    } catch {
      // ignore
    }
  }, []);

  if (!mounted || (!forceOpen && choice !== null)) return null;

  const choose = (next: ConsentChoice) => {
    setChoice(next);
    applyConsentChoice(next);
    onResolved?.();
  };

  return (
    <div
      role="dialog"
      aria-label={t('consent.title')}
      className="print:hidden fixed bottom-4 right-4 left-4 z-50 mx-auto max-w-[520px] rounded-[var(--radius-card)] border border-[var(--border-strong)] bg-[var(--surface)] p-4 shadow-2xl sm:left-auto"
    >
      <div className="flex items-start gap-3">
        <Shield className="mt-0.5 h-4 w-4 shrink-0 text-[var(--text-2)]" aria-hidden="true" />
        <div className="min-w-0 flex-1 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[13px] font-semibold text-[var(--text)]">
              {t('consent.title')}
            </h2>
            {onOpenPrivacy && (
              <button
                type="button"
                onClick={onOpenPrivacy}
                className="text-[11px] font-medium text-[var(--text-2)] underline underline-offset-2 hover:text-[var(--text)] cursor-pointer"
              >
                {t('footer.privacy')}
              </button>
            )}
          </div>
          <p className="text-xs leading-relaxed text-[var(--text-2)]">
            {t('consent.body')}
          </p>
          <div className="flex flex-wrap items-center justify-end gap-2 pt-0.5">
            <button
              type="button"
              onClick={() => choose('essential')}
              className="inline-flex h-8 items-center rounded-[8px] border border-[var(--border-strong)] bg-[var(--surface-2)] px-3 text-xs font-medium text-[var(--text)] hover:opacity-90 cursor-pointer"
            >
              {t('consent.essentialOnly')}
            </button>
            <button
              type="button"
              onClick={() => choose('all')}
              className="inline-flex h-8 items-center rounded-[8px] bg-[var(--primary)] px-3 text-xs font-semibold text-[var(--on-primary)] hover:opacity-90 cursor-pointer"
            >
              {t('consent.acceptAll')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
