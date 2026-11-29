import { useEffect } from 'react';
import { Award } from 'lucide-react';
import { useI18n } from '../i18n';
import type { AuditReport, RankingPosition } from '../types/audit';
import { ScoreRing } from './ScoreRing';

interface AuditResultPopupProps {
  open: boolean;
  report: AuditReport | null;
  rankingPosition: RankingPosition | null;
  onClose: () => void;
}

export function AuditResultPopup({
  open,
  report,
  rankingPosition,
  onClose,
}: AuditResultPopupProps) {
  const { t, fmtMonth } = useI18n();

  useEffect(() => {
    if (!open || typeof window === 'undefined') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open || !report) return null;

  return (
    <div
      id="audit-result-popup"
      role="dialog"
      aria-modal="true"
      aria-labelledby="audit-result-popup-title"
      onClick={onClose}
      className="print:hidden fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4 backdrop-blur-[6px] cursor-pointer"
    >
      <div className="juru-popup-card w-full max-w-[356px] rounded-[20px] border border-[var(--border-strong)] bg-[var(--surface)]/95 px-6 py-6 text-center shadow-2xl">
        <div
          id="audit-result-popup-title"
          className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-3)]"
        >
          {t('popup.title')}
        </div>
        <div className="mt-1 truncate font-mono text-sm font-semibold text-[var(--text)]">
          {report.domain}
        </div>

        <div className="mt-5 flex justify-center">
          <ScoreRing score={report.totalScore} size={136} />
        </div>

        <div className="mt-5 rounded-xl border border-[var(--border)] bg-[var(--surface-2)]/70 px-4 py-3">
          <div className="flex items-center justify-center gap-1.5 text-[11px] font-medium text-[var(--text-2)]">
            <Award className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
            <span>{t('popup.rankLabel')}</span>
          </div>
          {rankingPosition ? (
            <>
              <div className="mt-1 font-mono text-lg font-semibold tracking-tight text-[var(--good)]">
                {t('popup.rankValue', { rank: rankingPosition.rank })}
              </div>
              <div className="text-xs text-[var(--text-2)]">
                {t('popup.rankOutOf', {
                  total: rankingPosition.total,
                  month: fmtMonth(rankingPosition.month),
                })}
              </div>
            </>
          ) : (
            <div className="mt-1 text-xs font-medium text-[var(--text-2)]">
              {t('popup.unranked')}
            </div>
          )}
        </div>

        <p className="mt-4 text-[11px] text-[var(--text-3)]">
          {t('popup.dismissHint')}
        </p>
      </div>
    </div>
  );
}
