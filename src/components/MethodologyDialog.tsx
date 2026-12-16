import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { useI18n, type TranslationKey } from '../i18n';
import { COURT_SERVICE_PATTERNS, PILLAR_WEIGHTS, isCourtCategory } from '../scoring/juruScore';
import type { PillarId } from '../types/audit';
import { QuestBoard } from './QuestBoard';

interface MethodologyDialogProps {
  open: boolean;
  onClose: () => void;
}

const MODERN_WEB_INDICATORS = [
  'transport',
  'security',
  'discoverability',
  'crux',
  'sustainability',
] as const;

const SECURITY_POINTS: Array<{ id: string; points: number }> = [
  { id: 'https', points: 30 },
  { id: 'hsts', points: 20 },
  { id: 'csp', points: 20 },
  { id: 'nosniff', points: 10 },
  { id: 'frameProtection', points: 10 },
  { id: 'referrerPolicy', points: 10 },
];

export function MethodologyDialog({ open, onClose }: MethodologyDialogProps) {
  const { locale, t } = useI18n();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const triggerRef = useRef<HTMLElement | null>(null);
  const [tab, setTab] = useState<'umum' | 'peradilan_agama'>('umum');

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open) {
      triggerRef.current = document.activeElement as HTMLElement | null;
      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
      triggerRef.current?.focus();
    }
  }, [open]);

  const weights = Object.entries(PILLAR_WEIGHTS[tab]) as Array<[PillarId, number]>;

  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current) onClose();
      }}
      aria-labelledby="methodology-dialog-title"
      className="m-auto w-[min(780px,calc(100vw-24px))] max-h-[88dvh] overflow-hidden rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-0 text-[var(--text)] shadow-2xl"
    >
      <div className="flex items-start justify-between gap-4 border-b border-[var(--border)] px-6 py-4">
        <div>
          <h2 id="methodology-dialog-title" className="text-base font-semibold text-[var(--text)]">
            {t('method.title')}
          </h2>
          <p className="mt-0.5 font-mono text-xs text-[var(--text-3)]">
            {t('method.subtitle')}
          </p>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label={t('common.close')}
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-2)] hover:bg-[var(--surface-2)] hover:text-[var(--text)] cursor-pointer"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <div className="max-h-[calc(88dvh-132px)] overflow-y-auto px-6 py-5 space-y-6">
        {/* Tabs */}
        <div
          role="tablist"
          aria-label={t('method.title')}
          className="inline-flex flex-wrap items-center gap-1 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface-2)] p-1"
        >
          {(
            [
              { id: 'umum', label: t('method.tab.umum') },
              { id: 'peradilan_agama', label: t('method.tab.pa') },
            ] as const
          ).map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setTab(item.id)}
                className={`h-8 rounded-[7px] px-3 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-[var(--surface-active)] text-[var(--text)] shadow-xs'
                    : 'text-[var(--text-2)] hover:text-[var(--text)]'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>

        {/* Weights table */}
        <div>
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-3)]">
            {t('method.weightsHeading')}
          </h3>
          <div className="mt-2.5 overflow-hidden rounded-xl border border-[var(--border)]">
            <table className="w-full border-collapse text-left text-[13px]">
              <thead className="border-b border-[var(--border)] bg-[var(--surface-2)]/60 text-xs text-[var(--text-2)]">
                <tr>
                  <th className="px-4 py-2.5 font-medium">{t('method.pillarCol')}</th>
                  <th className="px-4 py-2.5 text-right font-medium">{t('method.weightCol')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {weights.map(([pillarId, w]) => (
                  <tr key={pillarId}>
                    <td className="px-4 py-2.5">
                      <div className="font-medium text-[var(--text)]">
                        {t(`pillar.${pillarId}.name` as TranslationKey)}
                      </div>
                      <div className="text-xs text-[var(--text-2)]">
                        {t(`pillar.${pillarId}.info` as TranslationKey)}
                      </div>
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono text-xs font-semibold tabular-nums text-[var(--text)]">
                      {Math.round(w * 100)}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-2)]/40 px-4 py-3 space-y-1">
          <div className="text-xs font-semibold text-[var(--text)]">{t('method.quotaHeading')}</div>
          <p className="text-xs leading-relaxed text-[var(--text-2)]">{t('method.quotaBody')}</p>
        </div>

        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-2)]/40 px-4 py-3 space-y-1">
          <div className="text-xs font-semibold text-[var(--text)]">
            {t('method.passiveSecHeading')}
          </div>
          <p className="text-xs leading-relaxed text-[var(--text-2)]">
            {t('method.passiveSecBody')}
          </p>
        </div>

        {!isCourtCategory(tab) ? (
          <div className="space-y-5">
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-3)]">
                {t('method.securityHeading')}
              </h3>
              <div className="mt-2.5 overflow-hidden rounded-xl border border-[var(--border)]">
                <table className="w-full border-collapse text-left text-[13px]">
                  <thead className="border-b border-[var(--border)] bg-[var(--surface-2)]/60 text-xs text-[var(--text-2)]">
                    <tr>
                      <th className="px-4 py-2.5 font-medium">{t('method.pillarCol')}</th>
                      <th className="px-4 py-2.5 text-right font-medium">{t('method.pointsCol')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border)]">
                    {SECURITY_POINTS.map((item) => (
                      <tr key={item.id}>
                        <td className="px-4 py-2.5">
                          <div className="font-medium text-[var(--text)]">
                            {t(`check.${item.id}.name` as TranslationKey)}
                          </div>
                          <div className="text-xs text-[var(--text-2)]">
                            {t(`check.${item.id}.info` as TranslationKey)}
                          </div>
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono text-xs font-semibold tabular-nums text-[var(--text)]">
                          {item.points}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-3)]">
                {t('method.modernHeading')}
              </h3>
              <p className="mt-1 text-xs text-[var(--text-2)]">{t('method.modernSub')}</p>
              <ul className="mt-2.5 divide-y divide-[var(--border)] rounded-xl border border-[var(--border)]">
                {MODERN_WEB_INDICATORS.map((id) => (
                  <li key={id} className="px-4 py-2.5 text-[13px]">
                    <div className="font-medium text-[var(--text)]">
                      {t(`method.modern.${id}.name` as TranslationKey)}
                    </div>
                    <div className="text-xs text-[var(--text-2)]">
                      {t(`method.modern.${id}.info` as TranslationKey)}
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        ) : (
          <div className="space-y-5">
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-3)]">
                {t('method.servicesHeading10')}
              </h3>
              <ul className="mt-2.5 divide-y divide-[var(--border)] rounded-xl border border-[var(--border)]">
                {COURT_SERVICE_PATTERNS.map(({ id }) => (
                  <li key={id} className="px-4 py-2.5 text-[13px]">
                    <div className="font-medium text-[var(--text)]">
                      {t(`check.${id}.name` as TranslationKey)}
                    </div>
                    <div className="text-xs text-[var(--text-2)]">
                      {t(`check.${id}.info` as TranslationKey)}
                    </div>
                  </li>
                ))}
              </ul>
            </div>

            <div className="space-y-2.5">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-3)]">
                {t('method.fieldGuideHeading')}
              </h3>
              {locale === 'en' && (
                <p className="text-xs text-[var(--text-2)]">
                  {t('method.fieldGuideEnNote')}
                </p>
              )}
              <QuestBoard />
            </div>
          </div>
        )}
      </div>

      <div className="border-t border-[var(--border)] bg-[var(--surface-2)]/50 px-6 py-3 text-xs text-[var(--text-2)]">
        {t('method.disclaimer')}
      </div>
    </dialog>
  );
}
