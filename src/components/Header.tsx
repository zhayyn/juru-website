import { Moon, Sun } from 'lucide-react';
import { useI18n } from '../i18n';

interface HeaderProps {
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onOpenMethodology: () => void;
}

export function Header({
  theme,
  onToggleTheme,
  onOpenMethodology,
}: HeaderProps) {
  const { locale, setLocale, t } = useI18n();

  return (
    <header className="print:hidden sticky top-0 z-40 h-16 border-b border-[var(--border)] bg-[var(--surface-glass)] backdrop-blur-xl shadow-[0_1px_0_var(--border),0_10px_28px_-20px_rgb(15_23_42/0.22)]">
      <div className="juru-container flex h-full items-center justify-between gap-4">
        <a
          href="#top"
          className="flex min-w-0 items-center gap-2.5 text-[var(--text)] no-underline"
        >
          <img
            src="/favicon.svg"
            alt=""
            width={24}
            height={24}
            className="h-6 w-6 shrink-0 rounded-md"
            aria-hidden="true"
          />
          <span className="truncate text-[15px] font-semibold tracking-tight whitespace-nowrap">
            {t('brand.name')}
          </span>
          <span className="hidden text-xs text-[var(--text-3)] sm:inline whitespace-nowrap">
            · {t('brand.tagline')}
          </span>
        </a>

        <nav
          aria-label="Navigasi utama"
          className="hidden md:flex items-center gap-6 text-[13.5px] font-medium text-[var(--text-2)]"
        >
          <a
            href="#analyze"
            className="py-1 transition-colors hover:text-[var(--accent)]"
          >
            {t('nav.analyze')}
          </a>
          <a
            href="#rankings"
            className="py-1 transition-colors hover:text-[var(--accent)]"
          >
            {t('nav.rankings')}
          </a>
          <button
            type="button"
            onClick={onOpenMethodology}
            className="cursor-pointer py-1 transition-colors hover:text-[var(--accent)]"
          >
            {t('nav.methodology')}
          </button>
        </nav>

        <div className="flex items-center gap-2 shrink-0">
          <div
            role="group"
            aria-label={t('common.langToggle')}
            className="inline-flex h-9 items-center rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface-2)] p-0.5"
          >
            {(['id', 'en'] as const).map((code) => {
              const active = locale === code;
              return (
                <button
                  key={code}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setLocale(code)}
                  className={`h-7 rounded-[7px] px-2.5 text-xs font-semibold uppercase transition-colors cursor-pointer ${
                    active
                      ? 'bg-[var(--surface-active)] text-[var(--text)] shadow-xs'
                      : 'text-[var(--text-2)] hover:text-[var(--text)]'
                  }`}
                >
                  {code.toUpperCase()}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={
              theme === 'dark' ? t('common.themeLight') : t('common.themeDark')
            }
            className="inline-flex h-9 w-9 items-center justify-center rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] text-[var(--text-2)] transition-colors hover:bg-[var(--surface-2)] hover:text-[var(--text)] cursor-pointer"
          >
            {theme === 'dark' ? (
              <Sun className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Moon className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>
    </header>
  );
}
