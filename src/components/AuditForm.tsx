import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import {
  AlertCircle,
  ArrowLeftRight,
  ChevronDown,
  Globe,
  History,
  Loader2,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { getAvailableCourtLetters, type CourtTypeFilter } from '../data/courts';
import { useI18n } from '../i18n';
import { isCourtCategory } from '../scoring/juruScore';
import type { AuditCategory, CourtDirectoryEntry, GradeLetter } from '../types/audit';
import { CourtCombobox, computeFilteredCourts } from './CourtCombobox';
import { InfoTip } from './InfoTip';

export interface RecentAuditChip {
  domain: string;
  url: string;
  category: AuditCategory;
  score: number | null;
  grade: GradeLetter | null;
  auditedAt: string;
}

interface AuditFormProps {
  mode: 'single' | 'compare';
  onModeChange: (mode: 'single' | 'compare') => void;
  url: string;
  onUrlChange: (value: string) => void;
  compareUrl: string;
  onCompareUrlChange: (value: string) => void;
  category: AuditCategory;
  onCategoryChange: (value: AuditCategory) => void;
  isAuditing: boolean;
  errorMessage: string | null;
  onSubmit: (overrideUrl?: string, overrideCategory?: AuditCategory) => void;
  onCancel?: () => void;
  courts?: CourtDirectoryEntry[];
  recentChecks?: RecentAuditChip[];
  onClearRecentChecks?: () => void;
  onQuickCompare?: (targetUrl: string, targetCategory: AuditCategory) => void;
  topRankedDomain?: string | null;
}

const SAMPLE_PRESETS: Record<AuditCategory, Array<{ label: string; url: string }>> = {
  umum: [
    { label: 'wikipedia.org', url: 'https://wikipedia.org' },
    { label: 'indonesia.go.id', url: 'https://indonesia.go.id' },
    { label: 'cloudflare.com', url: 'https://cloudflare.com' },
  ],
  peradilan_agama: [
    { label: 'PA Semarang', url: 'https://pa-semarang.go.id' },
    { label: 'PA Jakarta Selatan', url: 'https://pa-jakartaselatan.go.id' },
    { label: 'MS Banda Aceh', url: 'https://ms-bandaaceh.go.id' },
  ],
  peradilan_umum: [
    { label: 'PT DKI Jakarta', url: 'https://pt-jakarta.go.id' },
    { label: 'PN Jakarta Selatan', url: 'https://pn-jakartaselatan.go.id' },
    { label: 'PN Surabaya', url: 'https://pn-surabayakota.go.id' },
  ],
};

export function AuditForm({
  mode,
  onModeChange,
  url,
  onUrlChange,
  compareUrl,
  onCompareUrlChange,
  category,
  onCategoryChange,
  isAuditing,
  errorMessage,
  onSubmit,
  onCancel,
  courts = [],
  recentChecks = [],
  onClearRecentChecks,
  onQuickCompare,
  topRankedDomain,
}: AuditFormProps) {
  const { t, fmtNumber } = useI18n();
  const isCourtMode = isCourtCategory(category);
  const [comboOpen, setComboOpen] = useState(false);
  const [activeField, setActiveField] = useState<'primary' | 'compare'>('primary');
  const [typeFilter, setTypeFilter] = useState<CourtTypeFilter>('ALL');
  const [letter, setLetter] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [arrowNavigated, setArrowNavigated] = useState(false);
  const wrapperRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (mode === 'single') {
      setActiveField('primary');
    }
  }, [mode]);

  const effectiveField: 'primary' | 'compare' = mode === 'compare' ? activeField : 'primary';
  const activeQuery = effectiveField === 'compare' ? compareUrl : url;

  const isCourtAutoSuggest = (rawVal: string) => {
    const trimmed = rawVal
      .trim()
      .toLowerCase()
      .replace(/^https?:\/\//, '')
      .replace(/\/.*$/, '');
    return (
      isCourtMode ||
      (trimmed.length >= 2 &&
        (!trimmed.includes('.') || trimmed.includes('go.id') || trimmed.includes('-')))
    );
  };

  const cleanQuery = activeQuery
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/\/.*$/, '');
  const autoSuggestAllowed = isCourtAutoSuggest(activeQuery);

  useEffect(() => {
    if (!isCourtMode && cleanQuery.length < 2) {
      setComboOpen(false);
    }
  }, [isCourtMode, cleanQuery]);

  useEffect(() => {
    if (!comboOpen) return;
    const handleOutside = (e: Event) => {
      if (!wrapperRef.current?.contains(e.target as Node)) {
        setComboOpen(false);
      }
    };
    document.addEventListener('click', handleOutside);
    document.addEventListener('focusin', handleOutside);
    return () => {
      document.removeEventListener('click', handleOutside);
      document.removeEventListener('focusin', handleOutside);
    };
  }, [comboOpen]);

  const filteredCourts =
    autoSuggestAllowed && courts.length > 0
      ? computeFilteredCourts(courts, activeQuery, isCourtMode ? typeFilter : 'ALL', isCourtMode ? letter : '')
      : [];

  const handleSelectCourt = (entry: CourtDirectoryEntry) => {
    const targetUrl = `https://${entry.domain}`;
    setComboOpen(false);
    setArrowNavigated(false);
    if (mode === 'compare' && effectiveField === 'compare') {
      onCompareUrlChange(targetUrl);
      if (!url.trim() && entry.category !== category) {
        onCategoryChange(entry.category);
      }
      return;
    }
    onUrlChange(targetUrl);
    if (entry.category !== category) {
      onCategoryChange(entry.category);
    }
    if (mode === 'compare' && !compareUrl.trim()) {
      setActiveField('compare');
      requestAnimationFrame(() => document.getElementById('audit-compare-input')?.focus());
    }
  };

  const handleShortcutFill = (targetUrl: string, targetCategory?: AuditCategory) => {
    setComboOpen(false);
    setArrowNavigated(false);
    if (mode === 'single') {
      if (targetCategory && targetCategory !== category) {
        onCategoryChange(targetCategory);
      }
      onUrlChange(targetUrl);
      onSubmit(targetUrl, targetCategory ?? category);
      return;
    }
    // Mode Bandingkan 2: isi baris aktif tanpa menimpa baris lain dan tanpa langsung eksekusi
    if (effectiveField === 'compare') {
      onCompareUrlChange(targetUrl);
      if (targetCategory && !url.trim() && targetCategory !== category) {
        onCategoryChange(targetCategory);
      }
      return;
    }
    onUrlChange(targetUrl);
    if (targetCategory && !compareUrl.trim() && targetCategory !== category) {
      onCategoryChange(targetCategory);
    }
    if (!compareUrl.trim()) {
      setActiveField('compare');
      requestAnimationFrame(() => document.getElementById('audit-compare-input')?.focus());
    }
  };

  const handleFieldFocus = (field: 'primary' | 'compare', currentValue: string) => {
    setActiveField(field);
    setActiveIndex(0);
    setArrowNavigated(false);
    if (courts.length === 0 || isAuditing) return;
    if (isCourtMode) {
      setComboOpen(true);
      return;
    }
    const allowAuto = isCourtAutoSuggest(currentValue);
    if (allowAuto) {
      const matches = computeFilteredCourts(courts, currentValue, 'ALL', '');
      setComboOpen(matches.length > 0);
    } else {
      setComboOpen(false);
    }
  };

  const handleFieldChange = (field: 'primary' | 'compare', nextVal: string) => {
    setActiveField(field);
    if (field === 'compare') onCompareUrlChange(nextVal);
    else onUrlChange(nextVal);
    setArrowNavigated(false);
    if (courts.length > 0) {
      if (isCourtAutoSuggest(nextVal)) {
        const matches = computeFilteredCourts(
          courts,
          nextVal,
          isCourtMode ? typeFilter : 'ALL',
          isCourtMode ? letter : '',
        );
        setComboOpen(isCourtMode || matches.length > 0);
        setActiveIndex(0);
      } else {
        setComboOpen(false);
      }
    }
  };

  const handleToggleDirectory = (field: 'primary' | 'compare') => {
    if (comboOpen && effectiveField === field) {
      setComboOpen(false);
      return;
    }
    setActiveField(field);
    setActiveIndex(0);
    setArrowNavigated(false);
    setComboOpen(true);
    requestAnimationFrame(() => {
      document.getElementById(field === 'compare' ? 'audit-compare-input' : 'audit-url-input')?.focus();
    });
  };

  const handleInputKeyDown = (e: KeyboardEvent<HTMLInputElement>, field: 'primary' | 'compare') => {
    const fieldVal = field === 'compare' ? compareUrl : url;
    const fieldAutoAllowed = isCourtAutoSuggest(fieldVal);
    if (!comboOpen || effectiveField !== field || filteredCourts.length === 0) {
      if (e.key === 'ArrowDown' && fieldAutoAllowed && courts.length > 0) {
        e.preventDefault();
        setActiveField(field);
        setComboOpen(true);
        setActiveIndex(0);
      }
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setArrowNavigated(true);
      setActiveIndex((prev) => (prev + 1) % filteredCourts.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setArrowNavigated(true);
      setActiveIndex((prev) => (prev - 1 + filteredCourts.length) % filteredCourts.length);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setComboOpen(false);
      setArrowNavigated(false);
    } else if (e.key === 'Enter' && (arrowNavigated || (!fieldVal.includes('.') && fieldVal.trim().length > 0))) {
      const selected = filteredCourts[activeIndex];
      if (selected) {
        e.preventDefault();
        handleSelectCourt(selected);
      }
    }
  };

  const handleFormSubmit = (e: FormEvent) => {
    e.preventDefault();
    setComboOpen(false);
    onSubmit();
  };

  const primaryModes = [
    {
      id: 'umum' as const,
      name: t('standard.umum.name'),
      badge: t('standard.umum.badge'),
      info: t('standard.umum.info'),
      checked: category === 'umum',
    },
    {
      id: 'peradilan' as const,
      name: t('standard.court.name'),
      badge: t('standard.court.badge'),
      info: t('standard.pa.info'),
      checked: isCourtMode,
    },
  ];

  const availableLettersCount = isCourtMode ? getAvailableCourtLetters(courts, typeFilter).length : 0;
  const quickSamples = SAMPLE_PRESETS[category];

  const isFieldComboboxVisible = (field: 'primary' | 'compare') =>
    !isAuditing &&
    effectiveField === field &&
    (isCourtMode || (comboOpen && filteredCourts.length > 0));

  const renderDirectoryButton = (field: 'primary' | 'compare') =>
    isCourtMode && courts.length > 0 ? (
      <button
        type="button"
        disabled={isAuditing}
        aria-expanded={comboOpen && effectiveField === field}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => handleToggleDirectory(field)}
        className="inline-flex h-9 shrink-0 items-center gap-1 rounded-[8px] border border-[var(--border)] bg-[var(--surface-2)] px-2.5 text-[11px] font-medium text-[var(--text-2)] hover:text-[var(--text)] cursor-pointer whitespace-nowrap"
        title={availableLettersCount > 0 ? t('courts.verifiedBadge', { count: courts.length }) : undefined}
      >
        <span className="hidden sm:inline">{t('courts.directoryBtn')}</span>
        <ChevronDown
          className={`h-3.5 w-3.5 transition-transform ${comboOpen && effectiveField === field ? 'rotate-180' : ''}`}
          aria-hidden="true"
        />
      </button>
    ) : null;

  const renderFieldCombobox = (field: 'primary' | 'compare', fieldValue: string) =>
    isFieldComboboxVisible(field) ? (
      <CourtCombobox
        courts={courts}
        query={fieldValue}
        open={comboOpen}
        onSelect={handleSelectCourt}
        typeFilter={isCourtMode ? typeFilter : 'ALL'}
        onTypeFilterChange={setTypeFilter}
        letter={isCourtMode ? letter : ''}
        onLetterChange={setLetter}
        activeIndex={activeIndex}
        onActiveIndexChange={setActiveIndex}
      />
    ) : null;

  return (
    <section
      id="analyze"
      aria-labelledby="analyze-heading"
      className="print:hidden mx-auto max-w-[720px] pt-6 sm:pt-10"
    >
      <div className="text-center">
        <h1
          id="analyze-heading"
          className="text-[34px] leading-[1.12] font-semibold tracking-[-0.03em] text-[var(--text)] sm:text-[46px] [text-wrap:balance]"
        >
          <span>{t('hero.title')}</span>
          <InfoTip label={t('hero.title')} align="center" placement="bottom" className="ml-1">
            {t('hero.info')}
          </InfoTip>
        </h1>
      </div>

      <form onSubmit={handleFormSubmit} className="mt-7 space-y-4" noValidate>
        {/* Single vs Compare 2 Mode */}
        <div className="flex justify-center">
          <div
            role="group"
            aria-label="Mode analisis"
            className="inline-flex items-center gap-1 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface-2)] p-1"
          >
            <button
              type="button"
              disabled={isAuditing}
              aria-pressed={mode === 'single'}
              onClick={() => onModeChange('single')}
              className={`inline-flex h-7 items-center gap-1.5 rounded-[7px] px-3 text-xs font-medium transition-colors cursor-pointer ${
                mode === 'single'
                  ? 'bg-[var(--surface-active)] text-[var(--text)] shadow-xs'
                  : 'text-[var(--text-2)] hover:text-[var(--text)]'
              }`}
            >
              <span>{t('hero.modeSingle')}</span>
            </button>
            <button
              type="button"
              disabled={isAuditing}
              aria-pressed={mode === 'compare'}
              onClick={() => {
                onModeChange('compare');
                if (url.trim() && !compareUrl.trim()) {
                  setActiveField('compare');
                  requestAnimationFrame(() => document.getElementById('audit-compare-input')?.focus());
                }
              }}
              className={`inline-flex h-7 items-center gap-1.5 rounded-[7px] px-3 text-xs font-medium transition-colors cursor-pointer ${
                mode === 'compare'
                  ? 'bg-[var(--surface-active)] text-[var(--text)] shadow-xs'
                  : 'text-[var(--text-2)] hover:text-[var(--text)]'
              }`}
            >
              <ArrowLeftRight className="h-3 w-3" aria-hidden="true" />
              <span>{t('hero.modeCompare')}</span>
            </button>
          </div>
        </div>

        {/* Main URL input + Compare URL input + Court A-Z Directory Combobox */}
        <div ref={wrapperRef} className="space-y-2.5">
          <div
            className={`juru-dock-3d flex h-14 items-center gap-2 rounded-[14px] p-1.5 ${
              mode === 'compare' && effectiveField === 'primary' ? 'ring-1 ring-[var(--accent)]/45' : ''
            }`}
          >
            <Globe
              className="ml-2.5 h-4 w-4 shrink-0 text-[var(--text-3)]"
              aria-hidden="true"
            />
            <label htmlFor="audit-url-input" className="sr-only">
              URL
            </label>
            <input
              id="audit-url-input"
              type={isCourtMode ? 'text' : 'url'}
              inputMode={isCourtMode ? 'search' : 'url'}
              role={isCourtMode || (comboOpen && effectiveField === 'primary') ? 'combobox' : undefined}
              aria-expanded={
                isCourtMode || (comboOpen && effectiveField === 'primary')
                  ? comboOpen && effectiveField === 'primary'
                  : undefined
              }
              aria-controls={comboOpen && effectiveField === 'primary' ? 'court-directory-listbox' : undefined}
              aria-activedescendant={
                comboOpen && effectiveField === 'primary' && filteredCourts[activeIndex]
                  ? `court-option-${activeIndex}`
                  : undefined
              }
              autoComplete="off"
              value={url}
              onFocus={() => handleFieldFocus('primary', url)}
              onChange={(e) => handleFieldChange('primary', e.target.value)}
              onKeyDown={(e) => handleInputKeyDown(e, 'primary')}
              disabled={isAuditing}
              placeholder={isCourtMode ? t('courts.searchPlaceholder') : t('hero.placeholder')}
              aria-invalid={errorMessage ? 'true' : 'false'}
              aria-describedby={errorMessage ? 'audit-url-error' : undefined}
              className="h-full min-w-0 flex-1 bg-transparent px-1 text-[15px] text-[var(--text)] placeholder:text-[var(--text-3)] focus:outline-none disabled:cursor-not-allowed disabled:opacity-60"
            />

            {!isCourtMode && !url && (
              <kbd className="hidden sm:inline-flex shrink-0 items-center rounded border border-[var(--border)] bg-[var(--surface-2)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-3)]">
                /
              </kbd>
            )}

            {renderDirectoryButton('primary')}

            {mode === 'single' &&
              (isAuditing && onCancel ? (
                <button
                  type="button"
                  onClick={onCancel}
                  className="inline-flex h-11 shrink-0 items-center gap-2 rounded-[10px] border border-[var(--border-strong)] bg-[var(--surface-2)] px-4 text-[13.5px] font-semibold text-[var(--text)] transition-opacity hover:opacity-85 cursor-pointer whitespace-nowrap"
                >
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span>{t('hero.cancel')}</span>
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={isAuditing}
                  className="juru-btn-primary inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-[10px] px-5 text-[13.5px] font-semibold disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer whitespace-nowrap"
                >
                  <span>{isAuditing ? t('hero.analyzing') : t('hero.submit')}</span>
                </button>
              ))}
          </div>

          {renderFieldCombobox('primary', url)}

          {mode === 'compare' && (
            <>
              <div
                className={`juru-dock-3d flex h-14 items-center gap-2 rounded-[14px] p-1.5 ${
                  effectiveField === 'compare' ? 'ring-1 ring-[var(--accent-compare)]/55' : ''
                }`}
              >
                <Globe
                  className="ml-2.5 h-4 w-4 shrink-0 text-[var(--accent-compare)]"
                  aria-hidden="true"
                />
                <label htmlFor="audit-compare-input" className="sr-only">
                  {t('hero.comparePlaceholder')}
                </label>
                <input
                  id="audit-compare-input"
                  type={isCourtMode ? 'text' : 'url'}
                  inputMode={isCourtMode ? 'search' : 'url'}
                  role={isCourtMode || (comboOpen && effectiveField === 'compare') ? 'combobox' : undefined}
                  aria-expanded={
                    isCourtMode || (comboOpen && effectiveField === 'compare')
                      ? comboOpen && effectiveField === 'compare'
                      : undefined
                  }
                  aria-controls={comboOpen && effectiveField === 'compare' ? 'court-directory-listbox' : undefined}
                  aria-activedescendant={
                    comboOpen && effectiveField === 'compare' && filteredCourts[activeIndex]
                      ? `court-option-${activeIndex}`
                      : undefined
                  }
                  autoComplete="off"
                  value={compareUrl}
                  onFocus={() => handleFieldFocus('compare', compareUrl)}
                  onChange={(e) => handleFieldChange('compare', e.target.value)}
                  onKeyDown={(e) => handleInputKeyDown(e, 'compare')}
                  disabled={isAuditing}
                  placeholder={isCourtMode ? t('hero.compareCourtPlaceholder') : t('hero.comparePlaceholder')}
                  className="h-full min-w-0 flex-1 bg-transparent px-1 text-[15px] text-[var(--text)] placeholder:text-[var(--text-3)] focus:outline-none disabled:cursor-not-allowed disabled:opacity-60"
                />

                {renderDirectoryButton('compare')}

                {isAuditing && onCancel ? (
                  <button
                    type="button"
                    onClick={onCancel}
                    className="inline-flex h-11 shrink-0 items-center gap-2 rounded-[10px] border border-[var(--border-strong)] bg-[var(--surface-2)] px-4 text-[13.5px] font-semibold text-[var(--text)] transition-opacity hover:opacity-85 cursor-pointer whitespace-nowrap"
                  >
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    <span>{t('hero.cancel')}</span>
                  </button>
                ) : (
                  <button
                    type="submit"
                    disabled={isAuditing}
                    className="juru-btn-primary inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-[10px] px-5 text-[13.5px] font-semibold disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer whitespace-nowrap"
                  >
                    <span>{isAuditing ? t('hero.analyzing') : t('hero.compareSubmit')}</span>
                  </button>
                )}
              </div>

              {renderFieldCombobox('compare', compareUrl)}
            </>
          )}
        </div>

        {/* Standard Selector Toolbar (Combined Mobile+Desktop Automatic) */}
        <div className="flex flex-wrap items-center justify-center gap-2">
          <span className="inline-flex items-center text-xs font-medium text-[var(--text-2)]">
            {t('standard.label')}
          </span>
          <div
            role="radiogroup"
            aria-label={t('standard.label')}
            className="inline-flex flex-wrap items-center gap-1 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface-2)] p-1"
          >
            {primaryModes.map((std, idx) => (
              <div key={std.id} className="inline-flex items-center">
                <button
                  type="button"
                  role="radio"
                  aria-checked={std.checked}
                  tabIndex={std.checked ? 0 : -1}
                  disabled={isAuditing}
                  onClick={() => {
                    if (std.id === 'umum') onCategoryChange('umum');
                    else onCategoryChange(isCourtMode ? category : 'peradilan_agama');
                  }}
                  onKeyDown={(event) => {
                    if (!['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
                    event.preventDefault();
                    const nextIdx = (idx + 1) % primaryModes.length;
                    if (primaryModes[nextIdx].id === 'umum') onCategoryChange('umum');
                    else onCategoryChange(isCourtMode ? category : 'peradilan_agama');
                    event.currentTarget
                      .closest('[role="radiogroup"]')
                      ?.querySelectorAll<HTMLButtonElement>('[role="radio"]')
                      [nextIdx]?.focus();
                  }}
                  className={`inline-flex h-8 items-center gap-1.5 rounded-[7px] px-2.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    std.checked
                      ? 'bg-[var(--surface-active)] text-[var(--text)] shadow-xs'
                      : 'text-[var(--text-2)] hover:text-[var(--text)]'
                  } disabled:cursor-not-allowed disabled:opacity-60`}
                >
                  <span>{std.name}</span>
                  <span
                    className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                      std.checked
                        ? 'bg-[var(--surface-2)] text-[var(--text-2)]'
                        : 'bg-[var(--surface)]/70 text-[var(--text-3)]'
                    }`}
                  >
                    {std.badge}
                  </span>
                </button>
                <InfoTip label={std.name} align="center">
                  {std.info}
                </InfoTip>
              </div>
            ))}
          </div>
        </div>

        {/* Sub-standard selector when Peradilan mode is active */}
        {isCourtMode && (
          <div className="flex flex-wrap items-center justify-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface-2)]/50 px-3 py-2">
            <button
              type="button"
              disabled={isAuditing}
              aria-pressed={category === 'peradilan_agama'}
              onClick={() => onCategoryChange('peradilan_agama')}
              className={`inline-flex h-7 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium transition-colors cursor-pointer ${
                category === 'peradilan_agama'
                  ? 'bg-[var(--surface-active)] text-[var(--text)] shadow-xs'
                  : 'text-[var(--text-2)] hover:text-[var(--text)]'
              }`}
            >
              <span>{t('standard.pa.subLabel')}</span>
            </button>
            <div className="inline-flex items-center">
              <button
                type="button"
                disabled={isAuditing}
                aria-pressed={category === 'peradilan_umum'}
                onClick={() => onCategoryChange('peradilan_umum')}
                className={`inline-flex h-7 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium transition-colors cursor-pointer ${
                  category === 'peradilan_umum'
                    ? 'bg-[var(--surface-active)] text-[var(--text)] shadow-xs'
                    : 'text-[var(--text-2)] hover:text-[var(--text)]'
                }`}
              >
                <span>{t('standard.pu.name')}</span>
                <span className="rounded bg-[var(--surface-2)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--text-3)]">
                  {t('standard.pu.badge')}
                </span>
              </button>
              <InfoTip label={t('standard.pu.name')} align="center">
                {t('standard.pu.info')}
              </InfoTip>
            </div>
          </div>
        )}

        {/* Quick-try sample chips */}
        {!isAuditing && (
          <div className="flex flex-wrap items-center justify-center gap-1.5 pt-0.5 text-xs">
            <span className="inline-flex items-center gap-1 text-[11px] text-[var(--text-3)]">
              <Sparkles className="h-3 w-3" aria-hidden="true" />
              <span>{t('hero.quickTry')}</span>
            </span>
            {mode === 'compare' && (
              <span
                data-compare-target={effectiveField}
                className={`inline-flex items-center rounded-md border px-1.5 py-0.5 text-[10.5px] font-semibold ${
                  effectiveField === 'compare'
                    ? 'border-[var(--accent-compare)]/35 bg-[var(--accent-compare)]/15 text-[var(--accent-compare)]'
                    : 'border-[var(--accent)]/30 bg-[var(--accent)]/12 text-[var(--accent)]'
                }`}
              >
                {effectiveField === 'compare' ? t('hero.compareTarget2') : t('hero.compareTarget1')}
              </span>
            )}
            {quickSamples.map((sample) => (
              <button
                key={sample.url}
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => handleShortcutFill(sample.url, category)}
                className="inline-flex h-7 items-center rounded-full border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[11px] font-medium text-[var(--text-2)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text)] cursor-pointer"
              >
                {sample.label}
              </button>
            ))}
            {topRankedDomain && !quickSamples.some((s) => s.url.includes(topRankedDomain)) && (
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => handleShortcutFill(`https://${topRankedDomain}`, category)}
                className="inline-flex h-7 items-center rounded-full border border-[var(--good)]/40 bg-[var(--good-soft)] px-2.5 text-[11px] font-medium text-[var(--good)] transition-opacity hover:opacity-85 cursor-pointer"
              >
                {t('hero.topRankedChip', { domain: topRankedDomain })}
              </button>
            )}
          </div>
        )}

        {/* Session Watchlist Strip (Recent checks in localStorage) */}
        {recentChecks.length > 0 && (
          <div className="flex flex-wrap items-center justify-center gap-1.5 pt-1 text-xs">
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--text-3)]">
              <History className="h-3 w-3" aria-hidden="true" />
              <span>{t('watchlist.title')}:</span>
            </span>
            {recentChecks.map((item) => (
              <div
                key={`${item.category}:${item.domain}`}
                className="inline-flex items-center rounded-full border border-[var(--border)] bg-[var(--surface-2)]/70 pl-2.5 pr-1 py-0.5 text-[11px]"
              >
                <button
                  type="button"
                  disabled={isAuditing}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => handleShortcutFill(item.url, item.category)}
                  className="inline-flex items-center gap-1.5 font-mono text-[var(--text-2)] hover:text-[var(--text)] cursor-pointer"
                >
                  <span className="max-w-[140px] truncate">{item.domain}</span>
                  {item.score !== null && (
                    <span className="font-semibold tabular-nums text-[var(--text)]">
                      {fmtNumber(item.score, 1)}
                      {item.grade ? ` ${item.grade}` : ''}
                    </span>
                  )}
                </button>
                {onQuickCompare && (
                  <button
                    type="button"
                    disabled={isAuditing}
                    onClick={() => onQuickCompare(item.url, item.category)}
                    title={t('watchlist.compareQuick')}
                    aria-label={`${t('watchlist.compareQuick')} ${item.domain}`}
                    className="ml-1 inline-flex h-5 w-5 items-center justify-center rounded-full text-[var(--text-3)] hover:bg-[var(--surface)] hover:text-[var(--text)] cursor-pointer"
                  >
                    <ArrowLeftRight className="h-2.5 w-2.5" aria-hidden="true" />
                  </button>
                )}
              </div>
            ))}
            {onClearRecentChecks && (
              <button
                type="button"
                onClick={onClearRecentChecks}
                aria-label={t('watchlist.clear')}
                title={t('watchlist.clear')}
                className="inline-flex h-6 w-6 items-center justify-center rounded-full text-[var(--text-3)] hover:bg-[var(--surface-2)] hover:text-[var(--text)] cursor-pointer"
              >
                <Trash2 className="h-3 w-3" aria-hidden="true" />
              </button>
            )}
          </div>
        )}

        {errorMessage && (
          <div
            id="audit-url-error"
            role="alert"
            className="flex items-center gap-2 rounded-[var(--radius-control)] border border-[var(--poor)]/30 bg-[var(--poor-soft)] px-3.5 py-2.5 text-xs font-medium text-[var(--poor)]"
          >
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{errorMessage}</span>
          </div>
        )}
      </form>
    </section>
  );
}
