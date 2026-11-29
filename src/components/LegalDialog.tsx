import { useEffect, useRef } from 'react';
import { ExternalLink, Mail, X } from 'lucide-react';
import { useI18n } from '../i18n';

export type LegalTab = 'about' | 'privacy' | 'terms' | 'contact';

interface LegalDialogProps {
  open: boolean;
  activeTab: LegalTab;
  onTabChange: (tab: LegalTab) => void;
  onClose: () => void;
  contactEmail: string | null;
}

export function LegalDialog({
  open,
  activeTab,
  onTabChange,
  onClose,
  contactEmail,
}: LegalDialogProps) {
  const { t } = useI18n();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const triggerRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open) {
      triggerRef.current = document.activeElement as HTMLElement | null;
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
      triggerRef.current?.focus();
    }
  }, [open]);

  const tabs: Array<{ id: LegalTab; label: string }> = [
    { id: 'about', label: t('legal.tab.about') },
    { id: 'privacy', label: t('legal.tab.privacy') },
    { id: 'terms', label: t('legal.tab.terms') },
    { id: 'contact', label: t('legal.tab.contact') },
  ];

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
      aria-labelledby="legal-dialog-title"
      className="m-auto w-[min(680px,calc(100vw-24px))] max-h-[85dvh] overflow-hidden rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-0 text-[var(--text)] shadow-2xl"
    >
      <div className="flex items-center justify-between gap-4 border-b border-[var(--border)] px-6 py-4">
        <h2 id="legal-dialog-title" className="text-base font-semibold text-[var(--text)]">
          {t('legal.title')}
        </h2>
        <button
          type="button"
          onClick={onClose}
          aria-label={t('common.close')}
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-2)] hover:bg-[var(--surface-2)] hover:text-[var(--text)] cursor-pointer"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <div className="max-h-[calc(85dvh-76px)] overflow-y-auto px-6 py-5 space-y-5">
        <div
          role="tablist"
          aria-label={t('legal.title')}
          className="inline-flex flex-wrap items-center gap-1 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface-2)] p-1"
        >
          {tabs.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onTabChange(item.id)}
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

        {activeTab === 'about' && (
          <div className="space-y-3 text-sm leading-relaxed text-[var(--text-2)]">
            <p>{t('legal.aboutBody1')}</p>
            <p>{t('legal.aboutBody2')}</p>
          </div>
        )}

        {activeTab === 'privacy' && (
          <div className="space-y-3 text-sm leading-relaxed text-[var(--text-2)]">
            <p>{t('legal.privacyBody1')}</p>
            <p>{t('legal.privacyBody2')}</p>
            <p>{t('legal.privacyBody3')}</p>
          </div>
        )}

        {activeTab === 'terms' && (
          <div className="space-y-3 text-sm leading-relaxed text-[var(--text-2)]">
            <p>{t('legal.termsBody1')}</p>
            <p>{t('legal.termsBody2')}</p>
          </div>
        )}

        {activeTab === 'contact' && (
          <div className="space-y-4 text-sm leading-relaxed text-[var(--text-2)]">
            <p>{t('legal.contactBody1')}</p>
            <div className="space-y-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface-2)]/60 p-4">
              {contactEmail ? (
                <div className="flex items-center gap-2 text-xs text-[var(--text)]">
                  <Mail className="h-4 w-4 shrink-0 text-[var(--text-2)]" aria-hidden="true" />
                  <span className="font-medium">{t('legal.contactEmailLabel')}:</span>
                  <a href={`mailto:${contactEmail}`} className="font-mono underline">
                    {contactEmail}
                  </a>
                </div>
              ) : (
                <p className="text-xs text-[var(--text-3)]">{t('legal.contactUnconfigured')}</p>
              )}
              <div>
                <a
                  href="https://wa.me/6281317361689"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text)] underline underline-offset-4"
                >
                  <span>{t('legal.contactWhatsapp')}</span>
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                </a>
              </div>
            </div>
          </div>
        )}
      </div>
    </dialog>
  );
}
