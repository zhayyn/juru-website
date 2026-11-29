import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { en } from './en';
import { id } from './id';

export type Locale = 'id' | 'en';
export type TranslationKey = keyof typeof id;

const LOCALE_STORAGE_KEY = 'juru_locale';
const DICTIONARIES: Record<Locale, Record<TranslationKey, string>> = { id, en };

function interpolate(template: string, params?: Record<string, string | number>): string {
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (_, key: string) =>
    key in params ? String(params[key]) : `{${key}}`,
  );
}

export function createTranslator(locale: Locale) {
  const dict = DICTIONARIES[locale] ?? id;
  return (key: TranslationKey, params?: Record<string, string | number>) =>
    interpolate(dict[key] ?? id[key], params);
}

export function formatNumberLocale(value: number, locale: Locale, decimals = 1): string {
  return new Intl.NumberFormat(locale === 'en' ? 'en-US' : 'id-ID', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(value);
}

export function formatDateLocale(iso: string, locale: Locale): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return '—';
  return new Intl.DateTimeFormat(locale === 'en' ? 'en-US' : 'id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(parsed);
}

export function formatMonthLocale(yyyyMm: string, locale: Locale): string {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(yyyyMm)) return yyyyMm;
  const [y, m] = yyyyMm.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, 1));
  return new Intl.DateTimeFormat(locale === 'en' ? 'en-US' : 'id-ID', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

export interface LocaleContextValue {
  locale: Locale;
  setLocale: (locale: Locale) => void;
  t: (key: TranslationKey, params?: Record<string, string | number>) => string;
  fmtNumber: (value: number, decimals?: number) => string;
  fmtDate: (iso: string) => string;
  fmtMonth: (yyyyMm: string) => string;
}

const defaultLocaleValue: LocaleContextValue = {
  locale: 'id',
  setLocale: () => {},
  t: createTranslator('id'),
  fmtNumber: (value, decimals = 1) => formatNumberLocale(value, 'id', decimals),
  fmtDate: (iso) => formatDateLocale(iso, 'id'),
  fmtMonth: (yyyyMm) => formatMonthLocale(yyyyMm, 'id'),
};

const LocaleContext = createContext<LocaleContextValue>(defaultLocaleValue);

export function LocaleProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(() => {
    if (typeof window === 'undefined') return 'id';
    const saved = window.localStorage.getItem(LOCALE_STORAGE_KEY);
    return saved === 'en' ? 'en' : 'id';
  });

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = locale;
    }
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(LOCALE_STORAGE_KEY, locale);
    }
  }, [locale]);

  const setLocale = useCallback((next: Locale) => {
    setLocaleState(next);
  }, []);

  const value = useMemo<LocaleContextValue>(() => ({
    locale,
    setLocale,
    t: createTranslator(locale),
    fmtNumber: (val, decimals = 1) => formatNumberLocale(val, locale, decimals),
    fmtDate: (iso) => formatDateLocale(iso, locale),
    fmtMonth: (yyyyMm) => formatMonthLocale(yyyyMm, locale),
  }), [locale, setLocale]);

  return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>;
}

export function useI18n(): LocaleContextValue {
  return useContext(LocaleContext);
}
