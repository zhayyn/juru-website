import { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Download, Search } from 'lucide-react';
import type { MonthlyRankingEntry, RankingFilterCategory } from '../../server/monthlyRanking';
import { useI18n, type TranslationKey } from '../i18n';
import { isCourtCategory } from '../scoring/juruScore';
import type { AuditCategory } from '../types/audit';
import { buildMonthlyCsvExport, decodeHtmlEntities } from '../utils/auditLogic';
import { InfoTip } from './InfoTip';
import { Tilt3DCard } from './Tilt3DCard';

export interface MonthlyRankingPayload {
  enabled: boolean;
  month: string;
  category: RankingFilterCategory;
  months: string[];
  entries: MonthlyRankingEntry[];
  total: number;
}

export interface MonthlyBenchmark {
  category: RankingFilterCategory;
  month: string;
  sites: number;
  avg: number | null;
  top: number | null;
  topDomain: string | null;
  topSiteName: string | null;
  ranks?: Record<string, number>;
}

type RankingFilterPill = 'all' | 'umum' | 'peradilan';

interface MonthlyRankingProps {
  refreshKey?: number;
  initialData?: MonthlyRankingPayload;
  onBenchmarkChange?: (benchmark: MonthlyBenchmark) => void;
  onAuditDomain?: (domain: string, category?: AuditCategory) => void;
}

function currentApproxMonth(): string {
  return new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 7);
}

function rankTextColor(rank: number): string {
  if (rank === 1) return 'var(--good)';
  if (rank === 2) return 'var(--accent-2)';
  if (rank === 3) return 'var(--avg)';
  return 'var(--text-2)';
}

export function MonthlyRanking({
  refreshKey = 0,
  initialData,
  onBenchmarkChange,
  onAuditDomain,
}: MonthlyRankingProps) {
  const { t, fmtNumber, fmtMonth } = useI18n();
  const [selectedMonth, setSelectedMonth] = useState<string | null>(initialData?.month ?? null);
  const [selectedCategory, setSelectedCategory] = useState<RankingFilterPill>(() =>
    initialData?.category === 'umum' || initialData?.category === 'peradilan'
      ? initialData.category
      : 'all',
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [data, setData] = useState<MonthlyRankingPayload | null>(initialData ?? null);
  const [isLoading, setIsLoading] = useState(!initialData);

  const activeMonth = selectedMonth ?? data?.month ?? currentApproxMonth();

  useEffect(() => {
    if (
      initialData &&
      refreshKey === 0 &&
      (selectedMonth === null || selectedMonth === initialData.month) &&
      selectedCategory === initialData.category
    ) {
      return;
    }
    let active = true;
    const controller = new AbortController();
    setIsLoading(true);
    const params = new URLSearchParams({ category: selectedCategory });
    if (selectedMonth) params.set('month', selectedMonth);

    fetch(`/api/rankings?${params.toString()}`, {
      signal: controller.signal,
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((json: MonthlyRankingPayload | null) => {
        if (!active || !json) return;
        setData(json);
      })
      .catch(() => {
        // preserve existing view silently
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [selectedMonth, selectedCategory, refreshKey, initialData]);

  const months = useMemo(() => {
    const list = data?.months?.length ? data.months : [activeMonth];
    return Array.from(new Set(list)).sort((a, b) => b.localeCompare(a));
  }, [data?.months, activeMonth]);

  const monthIdx = months.indexOf(activeMonth);
  const canPrev = monthIdx >= 0 && monthIdx < months.length - 1;
  const canNext = monthIdx > 0;

  const filteredEntries = useMemo(() => {
    const entries = (data?.entries ?? []).filter((item) => Number.isFinite(item.score));
    const q = searchQuery.trim().toLowerCase();
    if (!q) return entries;
    return entries.filter(
      (item) =>
        item.siteName.toLowerCase().includes(q) ||
        item.domain.toLowerCase().includes(q) ||
        item.grade.toLowerCase().includes(q),
    );
  }, [data?.entries, searchQuery]);

  const kpiStats = useMemo(() => {
    const valid = (data?.entries ?? []).filter((item) => Number.isFinite(item.score));
    if (valid.length === 0) {
      return {
        sites: 0,
        avg: null as number | null,
        top: null as number | null,
        topDomain: null as string | null,
        topSiteName: null as string | null,
      };
    }
    const sum = valid.reduce((acc, item) => acc + item.score, 0);
    const leader = valid.reduce((best, item) => (item.score > best.score ? item : best), valid[0]);
    const ranks = Object.fromEntries(valid.map((item) => [item.domain, item.rank]));
    return {
      sites: data?.total ?? valid.length,
      avg: Math.round((sum / valid.length) * 10) / 10,
      top: Math.round(leader.score * 10) / 10,
      topDomain: leader.domain,
      topSiteName: leader.siteName,
      ranks,
    };
  }, [data?.entries, data?.total]);

  useEffect(() => {
    if ((data?.category ?? selectedCategory) !== 'all') return;
    onBenchmarkChange?.({
      category: 'all',
      month: activeMonth,
      sites: kpiStats.sites,
      avg: kpiStats.avg,
      top: kpiStats.top,
      topDomain: kpiStats.topDomain,
      topSiteName: kpiStats.topSiteName,
      ...(kpiStats.ranks ? { ranks: kpiStats.ranks } : {}),
    });
  }, [activeMonth, kpiStats, onBenchmarkChange, data?.category, selectedCategory]);

  const handleExportCsv = () => {
    const csv = buildMonthlyCsvExport(
      filteredEntries,
      activeMonth,
      selectedCategory === 'peradilan' ? 'peradilan_agama' : 'umum',
    );
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download =
      selectedCategory === 'all'
        ? `juru-peringkat-${activeMonth}.csv`
        : `juru-peringkat-${activeMonth}-${selectedCategory}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <section
      id="rankings"
      aria-labelledby="rankings-heading"
      className="print:hidden space-y-5"
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <h2
              id="rankings-heading"
              className="text-xl font-semibold tracking-tight text-[var(--text)] sm:text-2xl"
            >
              {t('ranking.title')}
            </h2>
            <InfoTip label={t('ranking.title')}>
              {data?.enabled === false ? t('ranking.disabledInfo') : t('ranking.info')}
            </InfoTip>
          </div>

          <div
            role="group"
            aria-label={t('ranking.filterLabel')}
            className="inline-flex flex-wrap items-center gap-1 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface-2)] p-1"
          >
            {(['all', 'umum', 'peradilan'] as const).map((pill) => {
              const active = selectedCategory === pill;
              return (
                <button
                  key={pill}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setSelectedCategory(pill)}
                  className={`inline-flex h-7 items-center rounded-[7px] px-2.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-[var(--surface-active)] text-[var(--text)] shadow-xs'
                      : 'text-[var(--text-2)] hover:text-[var(--text)]'
                  }`}
                >
                  {t(`ranking.filter.${pill}` as TranslationKey)}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-full sm:w-[220px]">
            <label htmlFor="ranking-search" className="sr-only">
              {t('ranking.searchPlaceholder')}
            </label>
            <Search
              className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[var(--text-3)]"
              aria-hidden="true"
            />
            <input
              id="ranking-search"
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t('ranking.searchPlaceholder')}
              className="h-9 w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] pl-9 pr-3 text-xs text-[var(--text)] placeholder:text-[var(--text-3)] focus:border-[var(--accent)] focus:outline-none"
            />
          </div>

          {/* Month stepper */}
          <div className="inline-flex h-9 items-center rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-1">
            <button
              type="button"
              disabled={!canPrev}
              aria-label={t('ranking.prevMonth')}
              onClick={() => canPrev && setSelectedMonth(months[monthIdx + 1])}
              className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[var(--text-2)] hover:bg-[var(--surface-2)] hover:text-[var(--text)] disabled:opacity-35 disabled:pointer-events-none cursor-pointer"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </button>
            <span className="min-w-[126px] px-2 text-center text-xs font-medium text-[var(--text)] tabular-nums">
              {fmtMonth(activeMonth)}
            </span>
            <button
              type="button"
              disabled={!canNext}
              aria-label={t('ranking.nextMonth')}
              onClick={() => canNext && setSelectedMonth(months[monthIdx - 1])}
              className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[var(--text-2)] hover:bg-[var(--surface-2)] hover:text-[var(--text)] disabled:opacity-35 disabled:pointer-events-none cursor-pointer"
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filteredEntries.length === 0}
            className="inline-flex h-9 items-center gap-1.5 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-semibold text-[var(--text)] transition-colors hover:bg-[var(--surface-2)] disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t('ranking.exportCsv')}</span>
          </button>
        </div>
      </div>

      {/* Live Monthly KPI Strip */}
      <div className="grid grid-cols-3 gap-3">
        <Tilt3DCard intensity={3} className="px-4 py-3">
          <div className="text-[11px] text-[var(--text-2)]">{t('ranking.kpi.sites')}</div>
          <div className="mt-1 font-mono text-lg font-semibold tabular-nums text-[var(--text)]">
            {kpiStats.sites}
          </div>
        </Tilt3DCard>
        <Tilt3DCard intensity={3} className="px-4 py-3">
          <div className="text-[11px] text-[var(--text-2)]">{t('ranking.kpi.avg')}</div>
          <div className="mt-1 font-mono text-lg font-semibold tabular-nums text-[var(--text)]">
            {kpiStats.avg === null ? '—' : fmtNumber(kpiStats.avg, 1)}
          </div>
        </Tilt3DCard>
        <Tilt3DCard intensity={3} className="px-4 py-3">
          <div className="text-[11px] text-[var(--text-2)]">{t('ranking.kpi.top')}</div>
          <div className="mt-1 font-mono text-lg font-semibold tabular-nums text-[var(--text)]">
            {kpiStats.top === null ? '—' : fmtNumber(kpiStats.top, 1)}
          </div>
        </Tilt3DCard>
      </div>

      {/* Unified Leaderboard Table */}
      <div className="juru-card overflow-x-auto">
        <table className="w-full min-w-[680px] border-collapse text-left text-[13px]">
          <thead className="border-b border-[var(--border)] bg-[var(--surface-2)]/60 text-xs font-medium text-[var(--text-2)]">
            <tr>
              <th scope="col" className="px-4 py-3 w-16">
                {t('ranking.col.rank')}
              </th>
              <th scope="col" className="px-4 py-3">
                {t('ranking.col.site')}
              </th>
              <th scope="col" className="px-4 py-3">
                {t('ranking.col.score')}
              </th>
              <th scope="col" className="px-4 py-3">
                {t('ranking.col.grade')}
              </th>
              <th scope="col" className="px-4 py-3 text-right">
                {t('ranking.col.delta')}
              </th>
              <th scope="col" className="px-4 py-3 text-right">
                {t('ranking.col.days')}
              </th>
              {onAuditDomain && (
                <th scope="col" className="px-4 py-3 text-right">
                  {t('ranking.col.actions')}
                </th>
              )}
            </tr>
          </thead>

          <tbody className="divide-y divide-[var(--border)]">
            {isLoading ? (
              Array.from({ length: 4 }).map((_, idx) => (
                <tr key={`skeleton-${idx}`} className="animate-pulse">
                  <td colSpan={onAuditDomain ? 7 : 6} className="px-4 py-4">
                    <div className="h-4 w-full rounded bg-[var(--surface-2)]" />
                  </td>
                </tr>
              ))
            ) : filteredEntries.length === 0 ? (
              <tr>
                <td colSpan={onAuditDomain ? 7 : 6} className="px-6 py-12 text-center">
                  <p className="text-sm font-medium text-[var(--text)]">
                    {t('ranking.emptyTitle')}
                  </p>
                  <a
                    href="#analyze"
                    className="mt-3 inline-flex h-9 items-center rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)] px-4 text-xs font-semibold text-[var(--text)] no-underline hover:bg-[var(--surface-2)]"
                  >
                    {t('ranking.emptyCta')}
                  </a>
                </td>
              </tr>
            ) : (
              filteredEntries.map((item) => (
                <tr
                  key={item.domain}
                  className="transition-colors hover:bg-[var(--surface-2)]/40"
                >
                  <td className="px-4 py-3.5 whitespace-nowrap">
                    <span
                      className="font-mono text-sm font-semibold tabular-nums"
                      style={{ color: rankTextColor(item.rank) }}
                    >
                      #{item.rank}
                    </span>
                  </td>

                  <td className="px-4 py-3.5">
                    <div className="font-medium text-[var(--text)]">
                      {decodeHtmlEntities(item.siteName)}
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                      <span className="font-mono text-xs text-[var(--text-3)]">
                        {item.domain}
                      </span>
                      {item.category && (
                        <span
                          title={
                            item.category === 'peradilan_umum'
                              ? t('standard.pu.name')
                              : item.category === 'peradilan_agama'
                                ? t('standard.pa.name')
                                : t('standard.umum.name')
                          }
                          className={
                            isCourtCategory(item.category)
                              ? 'inline-flex items-center rounded border border-[var(--accent)]/25 bg-[var(--accent)]/10 px-1.5 py-0.5 text-[10px] font-medium text-[var(--accent)]'
                              : 'inline-flex items-center rounded border border-[var(--border)] bg-[var(--surface-2)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--text-2)]'
                          }
                        >
                          {isCourtCategory(item.category)
                            ? t('ranking.badge.peradilan')
                            : t('ranking.badge.umum')}
                        </span>
                      )}
                    </div>
                  </td>

                  <td className="px-4 py-3.5 whitespace-nowrap">
                    <div className="flex items-center gap-2.5">
                      <span className="font-mono text-sm font-semibold tabular-nums text-[var(--text)]">
                        {fmtNumber(item.score, 1)}
                      </span>
                      <div className="h-1.5 w-[60px] overflow-hidden rounded-full bg-[var(--surface-2)]">
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${Math.max(0, Math.min(100, item.score))}%`,
                            backgroundColor:
                              item.score >= 90
                                ? 'var(--good)'
                                : item.score >= 50
                                  ? 'var(--avg)'
                                  : 'var(--poor)',
                          }}
                        />
                      </div>
                    </div>
                  </td>

                  <td className="px-4 py-3.5 whitespace-nowrap">
                    <span className="rounded-full bg-[var(--surface-2)] px-2.5 py-0.5 text-xs font-medium text-[var(--text)]">
                      {item.grade} · {t(`grade.${item.grade}` as TranslationKey)}
                    </span>
                  </td>

                  <td className="px-4 py-3.5 text-right whitespace-nowrap font-mono text-xs tabular-nums">
                    {item.delta === null ? (
                      <span className="text-[var(--text-3)]">{t('ranking.newEntry')}</span>
                    ) : item.delta > 0.05 ? (
                      <span className="font-semibold text-[var(--good)]">
                        ▲ +{fmtNumber(item.delta, 1)}
                      </span>
                    ) : item.delta < -0.05 ? (
                      <span className="font-semibold text-[var(--poor)]">
                        ▼ {fmtNumber(item.delta, 1)}
                      </span>
                    ) : (
                      <span className="text-[var(--text-3)]">0.0</span>
                    )}
                  </td>

                  <td className="px-4 py-3.5 text-right whitespace-nowrap font-mono text-xs tabular-nums text-[var(--text-2)]">
                    {t('ranking.daysCount', { days: item.days })}
                  </td>

                  {onAuditDomain && (
                    <td className="px-4 py-3.5 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onAuditDomain(item.domain, item.category)}
                        className="inline-flex h-7 items-center rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[11px] font-semibold text-[var(--text)] hover:bg-[var(--surface-2)] cursor-pointer"
                      >
                        {t('ranking.compareBtn')}
                      </button>
                    </td>
                  )}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
