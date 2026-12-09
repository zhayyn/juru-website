import { useCallback, useEffect, useRef, useState } from 'react';
import { AdSlot } from './components/AdSlot';
import { AuditForm, type RecentAuditChip } from './components/AuditForm';
import { AUDIT_STEP_ORDER, AuditProgress, type StepState } from './components/AuditProgress';
import { AuditReportView } from './components/AuditReportView';
import { AuditResultPopup } from './components/AuditResultPopup';
import { CompareView } from './components/CompareView';
import { ConsentBanner } from './components/ConsentBanner';
import { Header } from './components/Header';
import { InfoTip } from './components/InfoTip';
import { LegalDialog, type LegalTab } from './components/LegalDialog';
import { MethodologyDialog } from './components/MethodologyDialog';
import { MonthlyRanking, type MonthlyBenchmark } from './components/MonthlyRanking';
import { SpatialBackdrop } from './components/SpatialBackdrop';
import { COURT_DIRECTORY } from './data/courts';
import { LocaleProvider, useI18n, type TranslationKey } from './i18n';
import { AuditRequestError, runAuditStream } from './lib/auditStream';
import { DEFAULT_PUBLIC_CONFIG, fetchPublicConfig } from './lib/publicConfig';
import { COURT_SERVICE_PATTERNS, gradeLetter, isCourtCategory } from './scoring/juruScore';
import type {
  AuditCategory,
  AuditErrorCode,
  AuditReport,
  AuditStepId,
  AuditStrategy,
  CourtDirectoryEntry,
  DailyQuotaStatus,
  PublicAppConfig,
  RankingPosition,
} from './types/audit';
import { normalizeUrl } from './utils/auditLogic';

const THEME_STORAGE_KEY = 'webaudit_theme';
const RECENT_CHECKS_KEY = 'juru_recent_checks_v1';
const UUID_V4_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function loadRecentChecks(): RecentAuditChip[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(RECENT_CHECKS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.slice(0, 8).filter(
      (item): item is RecentAuditChip =>
        Boolean(item && typeof item.domain === 'string' && typeof item.url === 'string'),
    );
  } catch {
    return [];
  }
}

function createInitialSteps(): Record<AuditStepId, StepState> {
  return Object.fromEntries(
    AUDIT_STEP_ORDER.map((id) => [id, { status: 'pending' as const }]),
  ) as Record<AuditStepId, StepState>;
}

function AppContent() {
  const { t } = useI18n();
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    if (typeof window === 'undefined') return 'light';
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'dark' || saved === 'light') return saved;
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  });

  const [publicConfig, setPublicConfig] = useState<PublicAppConfig>(DEFAULT_PUBLIC_CONFIG);
  const [courts, setCourts] = useState<CourtDirectoryEntry[]>(COURT_DIRECTORY);
  const [recentChecks, setRecentChecks] = useState<RecentAuditChip[]>(loadRecentChecks);
  const [unifiedBenchmark, setUnifiedBenchmark] = useState<MonthlyBenchmark | null>(null);

  const [mode, setMode] = useState<'single' | 'compare'>('single');
  const [urlInput, setUrlInput] = useState('');
  const [compareUrlInput, setCompareUrlInput] = useState('');
  const [category, setCategory] = useState<AuditCategory>('umum');
  const strategy: AuditStrategy = 'COMBINED';
  const [phase, setPhase] = useState<'idle' | 'running' | 'complete'>('idle');
  const [steps, setSteps] = useState<Record<AuditStepId, StepState>>(createInitialSteps);
  const [liveProgress, setLiveProgress] = useState(0);
  const [isCached, setIsCached] = useState(false);
  const [lastQuota, setLastQuota] = useState<DailyQuotaStatus | null>(null);
  const [currentReport, setCurrentReport] = useState<AuditReport | null>(null);
  const [comparePair, setComparePair] = useState<[AuditReport, AuditReport] | null>(null);
  const [resultPopup, setResultPopup] = useState<{
    report: AuditReport;
    rankingPosition: RankingPosition | null;
  } | null>(null);
  const [errorCode, setErrorCode] = useState<AuditErrorCode | 'network' | null>(null);
  const [errorOverride, setErrorOverride] = useState<string | null>(null);
  const [rankingRefreshKey, setRankingRefreshKey] = useState(0);
  const [isMethodologyOpen, setIsMethodologyOpen] = useState(false);
  const [legalTab, setLegalTab] = useState<LegalTab>('about');
  const [isLegalOpen, setIsLegalOpen] = useState(false);
  const [isConsentOpen, setIsConsentOpen] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const reportRef = useRef<HTMLDivElement | null>(null);
  const replayTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', theme === 'dark');
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);
  }, [theme]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (document.querySelector('dialog[open]')) return;
      e.preventDefault();
      const input = document.getElementById('audit-url-input') as HTMLInputElement | null;
      input?.focus();
      input?.select();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void fetchPublicConfig(controller.signal).then((cfg) => setPublicConfig(cfg));

    fetch('/api/courts', { signal: controller.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((payload: { entries?: CourtDirectoryEntry[] } | null) => {
        if (payload?.entries && Array.isArray(payload.entries) && payload.entries.length > 0) {
          setCourts(payload.entries);
        }
      })
      .catch(() => {});

    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const reportId = params.get('report')?.trim();
      if (reportId && UUID_V4_RE.test(reportId)) {
        fetch(`/api/reports/${encodeURIComponent(reportId)}`, { signal: controller.signal })
          .then((r) => (r.ok ? r.json() : null))
          .then((loaded: AuditReport | null) => {
            if (loaded && loaded.id) {
              setCurrentReport(loaded);
              setUrlInput(loaded.url);
              setCategory(loaded.category);
            }
          })
          .catch(() => {});
      }
      const pageParam = params.get('page');
      if (pageParam === 'about' || pageParam === 'privacy' || pageParam === 'terms' || pageParam === 'contact') {
        setLegalTab(pageParam);
        setIsLegalOpen(true);
      }
    }

    return () => {
      controller.abort();
      abortRef.current?.abort();
      if (replayTimerRef.current) clearTimeout(replayTimerRef.current);
    };
  }, []);

  const recordRecentCheck = (report: AuditReport) => {
    const chip: RecentAuditChip = {
      domain: report.domain,
      url: report.url,
      category: report.category,
      score: report.totalScore,
      grade: report.scorecard?.grade ?? gradeLetter(report.totalScore),
      auditedAt: report.auditedAt,
    };
    setRecentChecks((prev) => {
      const next = [
        chip,
        ...prev.filter((item) => !(item.domain === chip.domain && item.category === chip.category)),
      ].slice(0, 8);
      if (typeof window !== 'undefined') {
        try {
          window.localStorage.setItem(RECENT_CHECKS_KEY, JSON.stringify(next));
        } catch {
          // ignore quota error
        }
      }
      return next;
    });
  };

  const clearRecentChecks = () => {
    setRecentChecks([]);
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.removeItem(RECENT_CHECKS_KEY);
      } catch {
        // ignore storage error
      }
    }
  };

  const buildStepData = (report: AuditReport): Record<AuditStepId, Record<string, unknown>> => ({
    resolve: { host: report.domain },
    fetch: { status: report.technicalSignals.statusCode, ms: report.technicalSignals.responseTimeMs },
    security: {
      score: report.scorecard?.pillars.find((p) => p.id === 'security')?.score ?? null,
    },
    content: isCourtCategory(report.category)
      ? {
          found:
            report.scorecard?.pillars
              .find((p) => p.id === 'publicService')
              ?.checks.filter((c) => c.status === 'pass').length ?? 0,
          total: COURT_SERVICE_PATTERNS.length,
          verifiable:
            report.scorecard?.pillars.find((p) => p.id === 'publicService')?.score !== null,
        }
      : {
          title: Boolean(report.technicalSignals.title),
          description: Boolean(report.technicalSignals.metaDescription),
          lang: Boolean(report.technicalSignals.modernWeb?.hasLangAttribute),
          viewport: Boolean(report.technicalSignals.hasViewportMeta),
        },
    lighthouse: {
      performance: report.pageSpeed.performanceScore,
      accessibility: report.pageSpeed.accessibilityScore,
      bestPractices: report.pageSpeed.bestPracticesScore,
      seo: report.pageSpeed.seoScore,
    },
    score: {
      total: report.totalScore,
      grade: report.scorecard?.grade ?? null,
    },
    save: { ranked: Boolean(report.rankingEligible) },
  });

  const buildDoneSteps = (report: AuditReport): Record<AuditStepId, StepState> => {
    const stepData = buildStepData(report);
    const now = Date.now();
    return Object.fromEntries(
      AUDIT_STEP_ORDER.map((id) => [
        id,
        {
          status: (id === 'lighthouse' && report.pageSpeed.source === 'server_probe'
            ? 'failed'
            : 'done') as StepState['status'],
          data: stepData[id],
          endedAt: now,
        },
      ]),
    ) as Record<AuditStepId, StepState>;
  };

  const resolveRankingPosition = (
    report: AuditReport,
    serverPos?: RankingPosition | null,
  ): RankingPosition | null => {
    if (serverPos) return serverPos;
    const bench = unifiedBenchmark;
    if (report.rankingEligible && bench?.ranks && bench.ranks[report.domain]) {
      return {
        rank: bench.ranks[report.domain],
        total: bench.sites,
        month: bench.month,
      };
    }
    return null;
  };

  const replayCachedSteps = (
    report: AuditReport,
    quota?: DailyQuotaStatus,
    rankingPosition?: RankingPosition | null,
  ) => {
    let idx = 0;
    const stepData = buildStepData(report);
    const replayPcts = [14, 28, 42, 56, 78, 92, 100];

    const advance = () => {
      if (idx >= AUDIT_STEP_ORDER.length) {
        setLiveProgress(100);
        setPhase('complete');
        setLastQuota(quota ?? null);
        setCurrentReport(report);
        setComparePair(null);
        setResultPopup({
          report,
          rankingPosition: resolveRankingPosition(report, rankingPosition),
        });
        recordRecentCheck(report);
        if (report.rankingEligible) {
          setRankingRefreshKey((k) => k + 1);
        }
        setTimeout(() => {
          reportRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 650);
        return;
      }
      const id = AUDIT_STEP_ORDER[idx];
      const pct = replayPcts[idx] ?? 95;
      idx += 1;
      setLiveProgress(pct);
      setSteps((prev) => ({
        ...prev,
        [id]: { status: 'done', progress: pct, data: stepData[id], endedAt: Date.now() },
      }));
      replayTimerRef.current = setTimeout(advance, 120);
    };
    advance();
  };

  const executeSingleStream = async (
    normalizedUrl: string,
    targetCategory: AuditCategory,
    controller: AbortController,
    trackSteps: boolean,
    forceRefresh?: boolean,
  ): Promise<{
    report: AuditReport;
    cached: boolean;
    hadStepEvents: boolean;
    quota?: DailyQuotaStatus;
    rankingPosition?: RankingPosition | null;
  }> => {
    let resultReport: AuditReport | null = null;
    let wasCached = false;
    let hadStepEvents = false;
    let resultQuota: DailyQuotaStatus | undefined;
    let resultRanking: RankingPosition | null | undefined;

    await runAuditStream({
      url: normalizedUrl,
      category: targetCategory,
      strategy,
      forceRefresh,
      signal: controller.signal,
      onEvent: (event) => {
        if (event.type === 'step') {
          hadStepEvents = true;
          if (trackSteps && typeof event.progress === 'number') {
            setLiveProgress((prev) => Math.max(prev, event.progress!));
          }
          if (trackSteps) {
            const now = Date.now();
            setSteps((prev) => ({
              ...prev,
              [event.step]: {
                status: event.status,
                progress: event.progress ?? prev[event.step]?.progress,
                data: event.data ?? prev[event.step]?.data,
                startedAt: event.status === 'running' ? now : prev[event.step]?.startedAt,
                endedAt: event.status !== 'running' ? now : undefined,
              },
            }));
          }
        } else if (event.type === 'report') {
          resultReport = event.report;
          wasCached = Boolean(event.cached);
          resultQuota = event.quota;
          resultRanking = event.rankingPosition;
        } else if (event.type === 'error') {
          throw new AuditRequestError(event.error, event.code);
        }
      },
    });

    if (!resultReport) {
      throw new AuditRequestError('Laporan tidak lengkap.', 'server_error');
    }
    return {
      report: resultReport,
      cached: wasCached,
      hadStepEvents,
      quota: resultQuota,
      rankingPosition: resultRanking,
    };
  };

  const runAudit = async (
    overrideUrl?: string,
    overrideCategory?: AuditCategory,
    overrideCompareUrl?: string,
    forceRefresh?: boolean,
  ) => {
    const targetInput = overrideUrl ?? urlInput;
    const targetCategory = overrideCategory ?? category;

    setErrorCode(null);
    setErrorOverride(null);

    let normalizedA: string;
    try {
      normalizedA = normalizeUrl(targetInput);
    } catch (err) {
      setErrorCode('invalid_input');
      setErrorOverride(err instanceof Error ? err.message : null);
      return;
    }

    let normalizedB: string | null = null;
    const compareTarget = overrideCompareUrl ?? (mode === 'compare' && !overrideUrl ? compareUrlInput : null);
    if (compareTarget !== null) {
      try {
        normalizedB = normalizeUrl(compareTarget);
      } catch (err) {
        setErrorCode('invalid_input');
        setErrorOverride(err instanceof Error ? err.message : null);
        return;
      }
    }

    abortRef.current?.abort();
    if (replayTimerRef.current) clearTimeout(replayTimerRef.current);
    const controller = new AbortController();
    abortRef.current = controller;

    setPhase('running');
    setLiveProgress(5);
    setIsCached(false);
    setLastQuota(null);
    setResultPopup(null);
    setSteps(createInitialSteps());

    try {
      if (normalizedB) {
        const resA = await executeSingleStream(normalizedA, targetCategory, controller, true, forceRefresh);
        if (controller.signal.aborted) return;
        setSteps(createInitialSteps());
        const resB = await executeSingleStream(normalizedB, targetCategory, controller, true, forceRefresh);
        if (controller.signal.aborted) return;

        if (resB.cached || !resB.hadStepEvents) {
          setSteps(buildDoneSteps(resB.report));
        }
        setIsCached(Boolean(resA.cached && resB.cached));
        setLastQuota(resB.quota ?? resA.quota ?? null);
        setPhase('complete');
        setComparePair([resA.report, resB.report]);
        setCurrentReport(null);
        recordRecentCheck(resA.report);
        recordRecentCheck(resB.report);
        if (resA.report.rankingEligible || resB.report.rankingEligible) {
          setRankingRefreshKey((k) => k + 1);
        }
        setTimeout(() => {
          reportRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 650);
        return;
      }

      const { report, cached, hadStepEvents, quota, rankingPosition } = await executeSingleStream(
        normalizedA,
        targetCategory,
        controller,
        true,
        forceRefresh,
      );
      if (controller.signal.aborted) return;
      if (cached) {
        setIsCached(true);
        replayCachedSteps(report, quota, rankingPosition);
      } else {
        if (!hadStepEvents) {
          setSteps(buildDoneSteps(report));
        }
        setLastQuota(quota ?? null);
        setPhase('complete');
        setCurrentReport(report);
        setComparePair(null);
        setResultPopup({
          report,
          rankingPosition: resolveRankingPosition(report, rankingPosition),
        });
        recordRecentCheck(report);
        if (report.rankingEligible) {
          setRankingRefreshKey((k) => k + 1);
        }
        setTimeout(() => {
          reportRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 650);
      }
    } catch (err) {
      if (controller.signal.aborted) {
        setPhase('idle');
        return;
      }
      if (err instanceof AuditRequestError) {
        setErrorCode(err.code);
      } else {
        setErrorCode('network');
      }
      setPhase('idle');
    }
  };

  const handleCancel = () => {
    abortRef.current?.abort();
    if (replayTimerRef.current) clearTimeout(replayTimerRef.current);
    setPhase('idle');
  };

  const handleReanalyze = (targetUrl: string, targetCategory: AuditCategory, forceRefresh = true) => {
    setMode('single');
    setUrlInput(targetUrl);
    setCategory(targetCategory);
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
    void runAudit(targetUrl, targetCategory, undefined, forceRefresh);
  };

  const handleCompareWith = (report: AuditReport) => {
    setMode('compare');
    setUrlInput(report.url);
    setCategory(report.category);
    setCompareUrlInput('');
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      requestAnimationFrame(() => {
        document.getElementById('audit-compare-input')?.focus();
      });
    }
  };

  const handleCompareWithDomain = (report: AuditReport, targetDomain: string) => {
    const targetUrl = `https://${targetDomain}`;
    setMode('compare');
    setUrlInput(report.url);
    setCompareUrlInput(targetUrl);
    setCategory(report.category);
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
    void runAudit(report.url, report.category, targetUrl);
  };

  const handleQuickCompare = (targetUrl: string, targetCategory: AuditCategory) => {
    if (currentReport) {
      const cat = currentReport.category;
      setMode('compare');
      setUrlInput(currentReport.url);
      setCompareUrlInput(targetUrl);
      setCategory(cat);
      void runAudit(currentReport.url, cat, targetUrl);
      return;
    }
    setMode('compare');
    setCompareUrlInput(targetUrl);
    setCategory(targetCategory);
    if (typeof window !== 'undefined') {
      requestAnimationFrame(() => {
        const nextId = urlInput.trim() ? 'audit-compare-input' : 'audit-url-input';
        document.getElementById(nextId)?.focus();
      });
    }
  };

  const handleTestAnother = () => {
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      const input = document.getElementById('audit-url-input') as HTMLInputElement | null;
      input?.focus();
      input?.select();
    }
  };

  const handleBenchmarkChange = useCallback((bm: MonthlyBenchmark) => {
    setUnifiedBenchmark(bm);
  }, []);

  const inferCategoryFromDomain = (domain: string): AuditCategory => {
    const clean = domain.toLowerCase();
    const match = courts.find((c) => c.domain.toLowerCase() === clean);
    if (match) return match.category;
    if (/^(?:pa|pta|ms)-.*\.go\.id$/.test(clean)) return 'peradilan_agama';
    if (/^(?:pn|pt)-.*\.go\.id$/.test(clean)) return 'peradilan_umum';
    return 'umum';
  };

  const handleAuditFromRanking = (domain: string, rowCategory?: AuditCategory) => {
    const targetUrl = `https://${domain}`;
    const targetCategory = rowCategory ?? inferCategoryFromDomain(domain);
    setMode('single');
    setUrlInput(targetUrl);
    setCategory(targetCategory);
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
    void runAudit(targetUrl, targetCategory);
  };

  const openLegal = (tab: LegalTab) => {
    setLegalTab(tab);
    setIsLegalOpen(true);
  };

  const resolvedError = errorOverride
    ? errorOverride
    : errorCode
      ? t(`errors.${errorCode}` as TranslationKey)
      : null;

  const activeBenchmark = unifiedBenchmark;

  return (
    <div id="top" className="relative min-h-screen overflow-x-clip text-[var(--text)]">
      <SpatialBackdrop theme={theme} isAuditing={phase === 'running'} />
      <Header
        theme={theme}
        onToggleTheme={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
        onOpenMethodology={() => setIsMethodologyOpen(true)}
      />

      <main className="relative z-10 juru-container py-10 sm:py-16 space-y-16 sm:space-y-24">
        <div>
          <AuditForm
            mode={mode}
            onModeChange={setMode}
            url={urlInput}
            onUrlChange={setUrlInput}
            compareUrl={compareUrlInput}
            onCompareUrlChange={setCompareUrlInput}
            category={category}
            onCategoryChange={setCategory}
            isAuditing={phase === 'running'}
            errorMessage={resolvedError}
            onSubmit={(oUrl, oCat) => void runAudit(oUrl, oCat)}
            onCancel={handleCancel}
            courts={courts}
            recentChecks={recentChecks}
            onClearRecentChecks={clearRecentChecks}
            onQuickCompare={handleQuickCompare}
            topRankedDomain={unifiedBenchmark?.topDomain ?? null}
          />

          {phase !== 'idle' && (
            <AuditProgress
              category={category}
              steps={steps}
              isRunning={phase === 'running'}
              isComplete={phase === 'complete'}
              progress={liveProgress}
              cached={isCached}
              quota={lastQuota}
            />
          )}
        </div>

        <AdSlot config={publicConfig.adsense} placement="top" />

        {comparePair ? (
          <div ref={reportRef}>
            <CompareView
              reportA={comparePair[0]}
              reportB={comparePair[1]}
              onClose={() => {
                setCurrentReport(comparePair[0]);
                setComparePair(null);
              }}
            />
          </div>
        ) : (
          currentReport && (
            <div ref={reportRef} className="scroll-mt-20">
              <AuditReportView
                report={currentReport}
                quota={lastQuota}
                monthlyBenchmark={activeBenchmark}
                onReanalyze={handleReanalyze}
                onCompareWith={handleCompareWith}
                onCompareWithDomain={handleCompareWithDomain}
                onTestAnother={handleTestAnother}
                adsenseConfig={publicConfig.adsense}
                publicReportsEnabled={publicConfig.publicReportsEnabled}
              />
            </div>
          )
        )}

        {(currentReport || comparePair) && (
          <AdSlot config={publicConfig.adsense} placement="ranking" />
        )}

        <MonthlyRanking
          refreshKey={rankingRefreshKey}
          onBenchmarkChange={handleBenchmarkChange}
          onAuditDomain={handleAuditFromRanking}
        />

        <AdSlot config={publicConfig.adsense} placement="footer" format="auto" />
      </main>

      <footer className="print:hidden relative z-10 border-t border-[var(--border)] bg-[var(--bg)]/85 py-8 text-xs text-[var(--text-3)]">
        <div className="juru-container flex flex-wrap items-center justify-between gap-4">
          <span>{t('footer.copy')}</span>
          <div className="flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={() => openLegal('about')}
              className="text-[var(--text-2)] hover:text-[var(--text)] cursor-pointer"
            >
              {t('footer.about')}
            </button>
            <button
              type="button"
              onClick={() => openLegal('privacy')}
              className="text-[var(--text-2)] hover:text-[var(--text)] cursor-pointer"
            >
              {t('footer.privacy')}
            </button>
            <button
              type="button"
              onClick={() => openLegal('terms')}
              className="text-[var(--text-2)] hover:text-[var(--text)] cursor-pointer"
            >
              {t('footer.terms')}
            </button>
            <button
              type="button"
              onClick={() => openLegal('contact')}
              className="text-[var(--text-2)] hover:text-[var(--text)] cursor-pointer"
            >
              {t('footer.contact')}
            </button>
            <button
              type="button"
              onClick={() => setIsConsentOpen(true)}
              className="text-[var(--text-2)] hover:text-[var(--text)] cursor-pointer"
            >
              {t('footer.cookies')}
            </button>
            <button
              type="button"
              onClick={() => setIsMethodologyOpen(true)}
              className="text-[var(--text-2)] hover:text-[var(--text)] cursor-pointer"
            >
              {t('nav.methodology')}
            </button>
            <span className="inline-flex items-center text-[var(--text-2)]">
              <span>{t('footer.disclaimerLabel')}</span>
              <InfoTip label={t('footer.disclaimerLabel')} align="right">
                {t('footer.disclaimerInfo')}
              </InfoTip>
            </span>
          </div>
        </div>
      </footer>

      <MethodologyDialog
        open={isMethodologyOpen}
        onClose={() => setIsMethodologyOpen(false)}
      />

      <LegalDialog
        open={isLegalOpen}
        activeTab={legalTab}
        onTabChange={setLegalTab}
        onClose={() => setIsLegalOpen(false)}
        contactEmail={publicConfig.contactEmail}
      />

      <ConsentBanner
        forceOpen={isConsentOpen}
        onResolved={() => setIsConsentOpen(false)}
        onOpenPrivacy={() => {
          setIsConsentOpen(false);
          openLegal('privacy');
        }}
      />

      <AuditResultPopup
        open={Boolean(resultPopup)}
        report={resultPopup?.report ?? null}
        rankingPosition={resultPopup?.rankingPosition ?? null}
        onClose={() => setResultPopup(null)}
      />
    </div>
  );
}

export default function App() {
  return (
    <LocaleProvider>
      <AppContent />
    </LocaleProvider>
  );
}
