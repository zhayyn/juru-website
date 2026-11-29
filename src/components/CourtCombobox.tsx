import { Building2, ShieldCheck } from 'lucide-react';
import { getAvailableCourtLetters, searchCourts, type CourtTypeFilter } from '../data/courts';
import { useI18n } from '../i18n';
import type { CourtDirectoryEntry } from '../types/audit';

interface CourtComboboxProps {
  courts: CourtDirectoryEntry[];
  query: string;
  open: boolean;
  onSelect: (entry: CourtDirectoryEntry) => void;
  typeFilter: CourtTypeFilter;
  onTypeFilterChange: (filter: CourtTypeFilter) => void;
  letter: string;
  onLetterChange: (letter: string) => void;
  activeIndex: number;
  onActiveIndexChange: (idx: number) => void;
}

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');

export function computeFilteredCourts(
  courts: CourtDirectoryEntry[],
  query: string,
  typeFilter: CourtTypeFilter,
  letter: string,
): CourtDirectoryEntry[] {
  const cleanQuery = query
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/\/.*$/, '');
  return searchCourts(courts, {
    query: cleanQuery,
    typeFilter,
    letter,
    limit: 60,
  });
}

export function CourtCombobox({
  courts,
  query,
  open,
  onSelect,
  typeFilter,
  onTypeFilterChange,
  letter,
  onLetterChange,
  activeIndex,
  onActiveIndexChange,
}: CourtComboboxProps) {
  const { t, fmtNumber } = useI18n();

  if (!open) return null;

  const availableLetters = new Set(getAvailableCourtLetters(courts, typeFilter));
  const filtered = computeFilteredCourts(courts, query, typeFilter, letter);

  const filterButtons: Array<{ id: CourtTypeFilter; label: string }> = [
    { id: 'ALL', label: t('courts.all') },
    { id: 'PA_MS', label: t('courts.type.pams') },
    { id: 'PTA', label: t('courts.type.pta') },
    { id: 'PN', label: t('courts.type.pn') },
    { id: 'PT', label: t('courts.type.pt') },
  ];

  return (
    <div className="court-dropdown text-left">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--surface-2)]/60 px-3 py-2">
        <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Filter jenis pengadilan">
          {filterButtons.map((btn) => {
            const active = typeFilter === btn.id;
            return (
              <button
                key={btn.id}
                type="button"
                aria-pressed={active}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  onTypeFilterChange(btn.id);
                  onActiveIndexChange(0);
                }}
                className={`h-7 rounded-md px-2 text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-[var(--surface-active)] text-[var(--text)] shadow-xs'
                    : 'text-[var(--text-2)] hover:text-[var(--text)]'
                }`}
              >
                {btn.label}
              </button>
            );
          })}
        </div>
        <span className="inline-flex items-center gap-1 text-[11px] text-[var(--text-3)]">
          <ShieldCheck className="h-3 w-3 text-[var(--good)]" aria-hidden="true" />
          <span>{t('courts.verifiedBadge', { count: courts.length })}</span>
        </span>
      </div>

      {/* A-Z index bar */}
      <div
        className="flex flex-wrap items-center gap-0.5 border-b border-[var(--border)] px-2.5 py-1.5"
        role="group"
        aria-label="Filter huruf A-Z"
      >
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            onLetterChange('');
            onActiveIndexChange(0);
          }}
          className={`h-6 rounded px-1.5 text-[10.5px] font-semibold cursor-pointer ${
            letter === ''
              ? 'bg-[var(--primary)] text-[var(--on-primary)]'
              : 'text-[var(--text-2)] hover:bg-[var(--surface-2)]'
          }`}
        >
          *
        </button>
        {ALPHABET.map((ch) => {
          const exists = availableLetters.has(ch);
          const selected = letter === ch;
          return (
            <button
              key={ch}
              type="button"
              disabled={!exists}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                onLetterChange(selected ? '' : ch);
                onActiveIndexChange(0);
              }}
              className={`h-6 w-6 rounded text-[10.5px] font-mono font-medium transition-colors ${
                selected
                  ? 'bg-[var(--primary)] text-[var(--on-primary)] cursor-pointer'
                  : exists
                    ? 'text-[var(--text-2)] hover:bg-[var(--surface-2)] hover:text-[var(--text)] cursor-pointer'
                    : 'text-[var(--text-3)]/40 cursor-not-allowed'
              }`}
            >
              {ch}
            </button>
          );
        })}
      </div>

      {/* Filtered options list */}
      <div
        id="court-directory-listbox"
        role="listbox"
        aria-label="Direktori pengadilan Indonesia"
        className="max-h-[280px] divide-y divide-[var(--border)] overflow-y-auto"
      >
        {filtered.length === 0 ? (
          <div className="px-4 py-6 text-center text-xs text-[var(--text-3)]">
            {t('courts.empty')}
          </div>
        ) : (
          filtered.map((entry, idx) => {
            const isHighlighted = idx === activeIndex;
            return (
              <button
                key={`${entry.type}:${entry.domain}`}
                id={`court-option-${idx}`}
                type="button"
                role="option"
                aria-selected={isHighlighted}
                onMouseDown={(e) => e.preventDefault()}
                onMouseEnter={() => onActiveIndexChange(idx)}
                onClick={() => onSelect(entry)}
                className={`flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left transition-colors cursor-pointer ${
                  isHighlighted ? 'bg-[var(--surface-2)]' : 'hover:bg-[var(--surface-2)]/60'
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <Building2 className="h-3.5 w-3.5 shrink-0 text-[var(--text-3)]" aria-hidden="true" />
                    <span className="truncate text-[13px] font-medium text-[var(--text)]">
                      {entry.name}
                    </span>
                  </div>
                  <div className="pl-5 font-mono text-[11px] text-[var(--text-2)] truncate">
                    {entry.domain}
                    {entry.province ? ` · ${entry.province}` : ''}
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  {typeof entry.score === 'number' && Number.isFinite(entry.score) && (
                    <span className="rounded-full bg-[var(--good-soft)] px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-[var(--good)]">
                      {fmtNumber(entry.score, 1)}
                      {entry.grade ? ` ${entry.grade}` : ''}
                    </span>
                  )}
                  <span className="rounded-md border border-[var(--border)] bg-[var(--surface)] px-1.5 py-0.5 font-mono text-[10.5px] font-semibold text-[var(--text-2)]">
                    {entry.type}
                  </span>
                </div>
              </button>
            );
          })
        )}
      </div>
    </div>
  );
}
