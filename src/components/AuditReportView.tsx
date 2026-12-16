import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  ArrowUp,
  Award,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Copy,
  ExternalLink,
  Flame,
  Gauge,
  Minus,
  Monitor,
  Printer,
  RefreshCw,
  Share2,
  Shield,
  ShieldCheck,
  SlidersHorizontal,
  Smartphone,
  XCircle,
} from 'lucide-react';
import { useI18n, type TranslationKey } from '../i18n';
import { estimateCarbonGrams, gradeLetter, isCourtCategory, roundScore, scoreTone } from '../scoring/juruScore';
import type {
  AuditCategory,
  AuditReport,
  CheckStatus,
  DailyQuotaStatus,
  PillarId,
  PublicAppConfig,
} from '../types/audit';
import { decodeHtmlEntities } from '../utils/auditLogic';
import { buildImprovementPlan } from '../utils/recommendations';
import { AdSlot } from './AdSlot';
import { HelpAction } from './HelpAction';
import { InfoTip } from './InfoTip';
import type { MonthlyBenchmark } from './MonthlyRanking';
import { ScoreRadar } from './ScoreRadar';
import { ScoreRing } from './ScoreRing';
import { SecurityAuditCard } from './SecurityAuditCard';
import { Tilt3DCard } from './Tilt3DCard';

interface AuditReportViewProps {
  report: AuditReport;
  quota?: DailyQuotaStatus | null;
  monthlyBenchmark?: MonthlyBenchmark | null;
  onReanalyze?: (url: string, category: AuditCategory, forceRefresh?: boolean) => void;
  onCompareWith?: (report: AuditReport) => void;
  onCompareWithDomain?: (report: AuditReport, targetDomain: string) => void;
  onTestAnother?: () => void;
  adsenseConfig?: PublicAppConfig['adsense'];
  publicReportsEnabled?: boolean;
}

function getDomainMonogram(domain: string): string {
  const clean = domain.replace(/^www\./, '').toLowerCase();
  if (clean.startsWith('pta-')) return 'PTA';
  if (clean.startsWith('pt-')) return 'PT';
  if (clean.startsWith('pa-')) return 'PA';
  if (clean.startsWith('pn-')) return 'PN';
  if (clean.startsWith('ms-')) return 'MS';
  const letters = clean.replace(/[^a-z0-9]/g, '').toUpperCase();
  return letters.slice(0, 2) || 'JW';
}

function formatResetCountdown(resetAtIso: string, locale: 'id' | 'en'): string {
  const diffMs = Math.max(0, Date.parse(resetAtIso) - Date.now());
  const totalMins = Math.ceil(diffMs / 60_000);
  const hours = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  return locale === 'en' ? `${hours}h ${mins}m` : `${hours}j ${mins}m`;
}

export function safeHttpHref(value: string | undefined): string | undefined {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password
      ? url.href
      : undefined;
  } catch {
    return undefined;
  }
}

function toneColor(score: number | null): string {
  const tone = scoreTone(score);
  if (tone === 'good') return 'var(--good)';
  if (tone === 'average') return 'var(--avg)';
  if (tone === 'poor') return 'var(--poor)';
  return 'var(--text-3)';
}

function vitalStatusDot(
  value: number | null,
  goodMax: number,
  avgMax: number,
): 'good' | 'average' | 'poor' | 'none' {
  if (value === null || !Number.isFinite(value)) return 'none';
  if (value <= goodMax) return 'good';
  if (value <= avgMax) return 'average';
  return 'poor';
}

function CheckStatusIcon({ status }: { status: CheckStatus }) {
  if (status === 'pass') {
    return <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--good)]" aria-hidden="true" />;
  }
  if (status === 'warn') {
    return <AlertTriangle className="h-4 w-4 shrink-0 text-[var(--avg)]" aria-hidden="true" />;
  }
  if (status === 'fail') {
    return <XCircle className="h-4 w-4 shrink-0 text-[var(--poor)]" aria-hidden="true" />;
  }
  return <Minus className="h-4 w-4 shrink-0 text-[var(--text-3)]" aria-hidden="true" />;
}

export function AuditReportView({
  report,
  quota,
  monthlyBenchmark,
  onReanalyze,
  onCompareWith,
  onCompareWithDomain,
  onTestAnother,
  adsenseConfig,
  publicReportsEnabled = false,
}: AuditReportViewProps) {
  const { locale, t, fmtNumber, fmtDate, fmtMonth } = useI18n();
  const [showAllActions, setShowAllActions] = useState(false);
  const [copiedShare, setCopiedShare] = useState(false);
  const [showBadgeSnippet, setShowBadgeSnippet] = useState(false);
  const [copiedBadge, setCopiedBadge] = useState(false);
  const [stickyVisible, setStickyVisible] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [simSelected, setSimSelected] = useState<string[]>([]);
  const heroCardRef = useRef<HTMLDivElement>(null);

  const tabPillars = useMemo(() => {
    if (!report.scorecard) return [];
    const order: PillarId[] = ['publicService', 'security', 'seo', 'accessibility', 'bestPractices'];
    return order
      .map((id) => report.scorecard!.pillars.find((p) => p.id === id))
      .filter((p): p is NonNullable<typeof p> => Boolean(p && p.checks.length > 0));
  }, [report.scorecard]);

  const [activeTab, setActiveTab] = useState<PillarId>(() => tabPillars[0]?.id ?? 'security');

  useEffect(() => {
    setActiveTab(tabPillars[0]?.id ?? 'security');
    setShowAllActions(false);
    setShowAdvanced(false);
    setCopiedShare(false);
    setShowBadgeSnippet(false);
    setCopiedBadge(false);
    setSimSelected([]);
  }, [report.id, tabPillars]);

  useEffect(() => {
    const el = heroCardRef.current;
    if (!el || typeof window === 'undefined') return;
    const check = () => {
      const rect = el.getBoundingClientRect();
      setStickyVisible(rect.bottom <= 72);
    };
    check();
    window.addEventListener('scroll', check, { passive: true });
    window.addEventListener('resize', check, { passive: true });
    return () => {
      window.removeEventListener('scroll', check);
      window.removeEventListener('resize', check);
    };
  }, [report.id]);

  const improvementPlan = useMemo(
    () => buildImprovementPlan(report, locale),
    [report, locale],
  );
  const visibleActions = showAllActions ? improvementPlan : improvementPlan.slice(0, 5);

  const simulatableChecks = useMemo(() => {
    if (!report.scorecard) return [];
    const items: Array<{ key: string; pillarId: PillarId; checkId: string; gainTotal: number }> = [];
    for (const pillar of report.scorecard.pillars) {
      if (pillar.id !== 'security' && pillar.id !== 'publicService') continue;
      for (const check of pillar.checks) {
        if (
          check.maxPoints > 0 &&
          check.points !== null &&
          check.points < check.maxPoints &&
          (check.status === 'fail' || check.status === 'warn')
        ) {
          const gainTotal = roundScore((check.maxPoints - check.points) * pillar.weight);
          if (gainTotal > 0) {
            items.push({
              key: `${pillar.id}:${check.id}`,
              pillarId: pillar.id,
              checkId: check.id,
              gainTotal,
            });
          }
        }
      }
    }
    return items.sort((a, b) => b.gainTotal - a.gainTotal);
  }, [report.scorecard]);

  const simulatedDelta = useMemo(() => {
    return roundScore(
      simulatableChecks
        .filter((item) => simSelected.includes(item.key))
        .reduce((sum, item) => sum + item.gainTotal, 0),
    );
  }, [simulatableChecks, simSelected]);

  const projectedTotal =
    report.totalScore !== null && simulatedDelta > 0
      ? Math.min(100, roundScore(report.totalScore + simulatedDelta))
      : null;
  const projectedGrade = gradeLetter(projectedTotal);

  const safeTargetHref = safeHttpHref(report.url);
  const standardLabel =
    report.category === 'peradilan_agama'
      ? t('standard.pa.name')
      : report.category === 'peradilan_umum'
        ? `${t('standard.pu.name')} (${t('standard.pu.badge')})`
        : t('standard.umum.name');
  const deviceLabel =
    report.strategy === 'COMBINED'
      ? t('device.combinedLabel')
      : report.strategy === 'MOBILE'
        ? t('device.mobile')
        : t('device.desktop');
  const renderTimeMs =
    report.renderTimeMs ??
    report.pageSpeed.lcpMs ??
    report.pageSpeed.fcpMs ??
    report.technicalSignals.responseTimeMs;
  const renderTimeSeconds =
    renderTimeMs !== null && Number.isFinite(renderTimeMs)
      ? `${fmtNumber(renderTimeMs / 1000, 2)} ${locale === 'en' ? 's' : 'dtk'}`
      : '—';
  const waf = report.technicalSignals.wafProtection;
  const securityPillarScore =
    report.scorecard?.pillars.find((p) => p.id === 'security')?.score ?? null;
  const sourceLabel =
    report.pageSpeed.source === 'lighthouse_local'
      ? t('report.sourceLocal', {
          version: report.pageSpeed.lighthouseVersion || '—',
          time: fmtDate(report.pageSpeed.measuredAt || report.auditedAt),
        })
      : report.pageSpeed.source === 'pagespeed'
        ? t('report.sourcePagespeed')
        : t('report.sourceProbe');

  const isPartialProbe =
    report.pageSpeed.source === 'server_probe' &&
    report.pageSpeed.performanceScore === null &&
    report.pageSpeed.accessibilityScore === null &&
    report.pageSpeed.bestPracticesScore === null &&
    report.pageSpeed.seoScore === null;

  const vitals = [
    {
      id: 'lcp',
      label: 'LCP',
      value: report.pageSpeed.lcp || '—',
      ms: report.pageSpeed.lcpMs,
      maxScale: 5000,
      dot: vitalStatusDot(report.pageSpeed.lcpMs, 2500, 4000),
      info: t('check.lcp.info'),
    },
    {
      id: 'cls',
      label: 'CLS',
      value: report.pageSpeed.cls || '—',
      ms: null,
      maxScale: 0.5,
      dot: vitalStatusDot(report.pageSpeed.clsNum, 0.1, 0.25),
      info: t('check.cls.info'),
    },
    {
      id: 'tbt',
      label: 'TBT',
      value: report.pageSpeed.tbt || '—',
      ms: report.pageSpeed.tbtMs,
      maxScale: 1000,
      dot: vitalStatusDot(report.pageSpeed.tbtMs, 200, 600),
      info: t('check.tbt.info'),
    },
    {
      id: 'fcp',
      label: 'FCP',
      value: report.pageSpeed.fcp || '—',
      ms: report.pageSpeed.fcpMs,
      maxScale: 4000,
      dot: vitalStatusDot(report.pageSpeed.fcpMs, 1800, 3000),
      info: t('check.fcp.info'),
    },
  ];

  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const shareUrl = `${origin}/?report=${encodeURIComponent(report.id)}`;
  const badgeImgUrl = `${origin}/api/badge.svg?domain=${encodeURIComponent(report.domain)}&category=${encodeURIComponent(report.category)}`;
  const badgeHtmlSnippet = `<img src="${badgeImgUrl}" alt="Juru Score ${report.domain}" />`;

  const copyText = async (text: string, which: 'share' | 'badge') => {
    try {
      await navigator.clipboard.writeText(text);
      if (which === 'share') {
        setCopiedShare(true);
        setTimeout(() => setCopiedShare(false), 2000);
      } else {
        setCopiedBadge(true);
        setTimeout(() => setCopiedBadge(false), 2000);
      }
    } catch {
      // Clipboard unavailable
    }
  };

  const activePillar = tabPillars.find((p) => p.id === activeTab) ?? tabPillars[0];
  const deep = report.deepDiagnostics;
  const fieldMetrics = report.pageSpeed.fieldMetrics;
  const payloadBytes = report.pageSpeed.totalByteWeight ?? null;
  const carbonGrams = estimateCarbonGrams(payloadBytes);
  const permPolicyPresent = Boolean(report.technicalSignals.headerValues?.permissionsPolicy);

  const waterfallItems = [
    { label: 'Server Probe', ms: report.technicalSignals.responseTimeMs, color: 'var(--good-2)' },
    { label: 'FCP', ms: report.pageSpeed.fcpMs, color: 'var(--accent-2)' },
    { label: 'LCP', ms: report.pageSpeed.lcpMs, color: 'var(--good)' },
    { label: 'TBT', ms: report.pageSpeed.tbtMs, color: 'var(--poor)' },
  ];
  const maxWaterfallMs = Math.max(
    1000,
    ...waterfallItems.map((item) => (item.ms !== null && Number.isFinite(item.ms) ? item.ms : 0)),
  );

  const benchmarkAvgDelta =
    report.totalScore !== null &&
    monthlyBenchmark &&
    (monthlyBenchmark.category === 'all' || monthlyBenchmark.category === report.category) &&
    monthlyBenchmark.avg !== null
      ? roundScore(report.totalScore - monthlyBenchmark.avg)
      : null;

  const benchmarkGapToTop =
    report.totalScore !== null &&
    monthlyBenchmark &&
    (monthlyBenchmark.category === 'all' || monthlyBenchmark.category === report.category) &&
    monthlyBenchmark.top !== null &&
    monthlyBenchmark.topDomain
      ? roundScore(monthlyBenchmark.top - report.totalScore)
      : null;

  const canChallengeTop = Boolean(
    monthlyBenchmark &&
      (monthlyBenchmark.category === 'all' || monthlyBenchmark.category === report.category) &&
      monthlyBenchmark.topDomain &&
      monthlyBenchmark.topDomain !== report.domain &&
      onCompareWithDomain,
  );

  const monogram = getDomainMonogram(report.domain);
  const heroTone = scoreTone(report.totalScore);
  const heroGrade = gradeLetter(report.totalScore);

  return (
    <section
      aria-labelledby="audit-report-title"
      className="space-y-6"
    >
      {/* Floating Sticky Score Summary Strip when scrolled past Hero Card */}
      {stickyVisible && (
        <div className="print:hidden sticky-score-bar" role="region" aria-label={report.domain}>
          <div className="juru-container flex h-12 items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[var(--border-strong)] bg-[var(--surface-2)] font-mono text-[10px] font-semibold text-[var(--text)]">
                {monogram}
              </span>
              <span className="truncate font-mono text-xs font-semibold text-[var(--text)]">
                {report.domain}
              </span>
              <span
                className="shrink-0 rounded-full px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums"
                style={{
                  backgroundColor:
                    heroTone === 'good'
                      ? 'var(--good-soft)'
                      : heroTone === 'average'
                        ? 'var(--avg-soft)'
                        : heroTone === 'poor'
                          ? 'var(--poor-soft)'
                          : 'var(--surface-2)',
                  color: toneColor(report.totalScore),
                }}
              >
                {report.totalScore === null
                  ? '—'
                  : `${fmtNumber(report.totalScore, 1)}${heroGrade ? ` ${heroGrade}` : ''}`}
              </span>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={() => window.print()}
                aria-label={t('report.downloadPdf')}
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[11px] font-semibold text-[var(--text)] hover:bg-[var(--surface-2)] cursor-pointer"
              >
                <Printer className="h-3 w-3" aria-hidden="true" />
                <span className="hidden sm:inline">PDF</span>
              </button>
              {onCompareWith && (
                <button
                  type="button"
                  onClick={() => onCompareWith(report)}
                  className="inline-flex h-8 items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[11px] font-semibold text-[var(--text)] hover:bg-[var(--surface-2)] cursor-pointer"
                >
                  <ArrowLeftRight className="h-3 w-3" aria-hidden="true" />
                  <span className="hidden sm:inline">{t('report.compareBtn')}</span>
                </button>
              )}
              {onTestAnother && (
                <button
                  type="button"
                  onClick={onTestAnother}
                  className="inline-flex h-8 items-center gap-1 rounded-lg bg-[var(--primary)] px-2.5 text-[11px] font-semibold text-[var(--on-primary)] hover:opacity-90 cursor-pointer whitespace-nowrap"
                >
                  <ArrowUp className="h-3 w-3" aria-hidden="true" />
                  <span>{t('report.stickyNewAudit')}</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      <div className="report-reveal space-y-6">
      {/* (a) Summary Card */}
      <Tilt3DCard ref={heroCardRef} id="audit-report-card" intensity={2.2} className="print-avoid-break p-6 sm:p-8 scroll-mt-20">
        <div className="flex flex-col gap-8 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0 flex-1 space-y-3">
            <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--text-2)]">
              <span>{standardLabel}</span>
              <span aria-hidden="true">·</span>
              <span>{deviceLabel}</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">{fmtDate(report.auditedAt)}</span>
            </div>

            <div className="flex items-start gap-3.5">
              <div
                className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--border-strong)] bg-[var(--surface-2)] font-mono text-xs font-semibold text-[var(--text)]"
                aria-hidden="true"
              >
                <span>{monogram}</span>
                {report.technicalSignals.httpsValid && (
                  <span
                    className="absolute -bottom-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full bg-[var(--good)] text-white shadow-xs"
                    title="HTTPS Verified"
                  >
                    <ShieldCheck className="h-2.5 w-2.5" strokeWidth={2.5} />
                  </span>
                )}
              </div>

              <div className="min-w-0 flex-1">
                <h2
                  id="audit-report-title"
                  className="text-2xl font-semibold tracking-tight text-[var(--text)] sm:text-[28px] break-words"
                >
                  {decodeHtmlEntities(report.siteName)}
                </h2>

                <div className="mt-1 flex flex-wrap items-center gap-2.5">
                  {safeTargetHref ? (
                    <a
                      href={safeTargetHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 font-mono text-xs text-[var(--text-2)] hover:text-[var(--text)] hover:underline"
                    >
                      <span>{report.domain}</span>
                      <ExternalLink className="h-3 w-3" aria-hidden="true" />
                    </a>
                  ) : (
                    <span className="font-mono text-xs text-[var(--text-2)]">
                      {report.domain}
                    </span>
                  )}

                  <span className="inline-flex items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--text-2)]">
                    <span>
                      {report.rankingEligible
                        ? t('report.rankedChip', { month: fmtMonth(report.auditedAt.slice(0, 7)) })
                        : t('report.notRankedChip')}
                    </span>
                    {report.rankingReason && (
                      <InfoTip label={t('report.notRankedChip')}>
                        {report.rankingReason}
                      </InfoTip>
                    )}
                  </span>

                  {quota && (
                    <span
                      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
                        quota.limitReached
                          ? 'border-[var(--avg)]/30 bg-[var(--avg-soft)] text-[var(--avg)]'
                          : 'border-[var(--border)] bg-[var(--surface)] text-[var(--text-2)]'
                      }`}
                    >
                      <Clock className="h-3 w-3" aria-hidden="true" />
                      <span>
                        {quota.limitReached
                          ? `${t('quota.limitReachedBadge', { limit: quota.limit })} · ${t('quota.resetIn', { time: formatResetCountdown(quota.resetAt, locale) })}`
                          : t('quota.usedBadge', {
                              used: quota.used,
                              limit: quota.limit,
                              remaining: quota.remaining,
                            })}
                      </span>
                      <InfoTip label="Quota">
                        {t('quota.info', { limit: quota.limit, tz: quota.timeZone })}
                      </InfoTip>
                    </span>
                  )}

                  {report.pageSpeed.fetchWarning && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-[var(--avg-soft)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--avg)]">
                      <span>{t('report.warningChip')}</span>
                      <InfoTip label={t('report.warningChip')}>
                        {report.pageSpeed.fetchWarning}
                      </InfoTip>
                    </span>
                  )}

                  {waf?.detected && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-[var(--good)]/35 bg-[var(--good-soft)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--good)]">
                      <Shield className="h-3 w-3" aria-hidden="true" />
                      <span>{t('report.wafProtectedBadge', { pts: waf.bonusPoints })}</span>
                      <InfoTip label={waf.provider || 'WAF'}>
                        {t('report.wafProtectedInfo', { provider: waf.provider || 'WAF' })}
                      </InfoTip>
                    </span>
                  )}

                  {report.aiStatus && report.aiStatus !== 'Tidak digunakan' && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--text-2)]">
                      <span>{t('report.aiChip')}</span>
                      <InfoTip label={t('report.aiChip')}>{report.aiStatus}</InfoTip>
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Executive Snapshot Metrics: Combined Devices · Render Speed · Security */}
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3 pt-1">
              <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-2)]/55 px-3.5 py-2.5">
                <div className="flex items-center gap-1.5 text-[11px] font-medium text-[var(--text-2)]">
                  <Smartphone className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
                  <span>{t('device.combinedLabel')}</span>
                </div>
                <div className="mt-1 font-mono text-sm font-semibold tabular-nums text-[var(--text)]">
                  {report.deviceScores ? (
                    <span>
                      {t('device.mobileShort')}{' '}
                      {report.deviceScores.mobile.overall === null
                        ? '—'
                        : fmtNumber(report.deviceScores.mobile.overall, 1)}{' '}
                      · {t('device.desktopShort')}{' '}
                      {report.deviceScores.desktop.overall === null
                        ? '—'
                        : fmtNumber(report.deviceScores.desktop.overall, 1)}
                    </span>
                  ) : (
                    <span>
                      {deviceLabel}:{' '}
                      {report.totalScore === null ? '—' : fmtNumber(report.totalScore, 1)}
                    </span>
                  )}
                </div>
              </div>

              <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-2)]/55 px-3.5 py-2.5">
                <div className="flex items-center gap-1 text-[11px] font-medium text-[var(--text-2)]">
                  <Gauge className="h-3.5 w-3.5 text-[var(--accent-2)]" aria-hidden="true" />
                  <span>{t('report.renderTime')}</span>
                  <InfoTip label={t('report.renderTime')}>{t('report.renderTimeInfo')}</InfoTip>
                </div>
                <div className="mt-1 font-mono text-sm font-semibold tabular-nums text-[var(--text)]">
                  {renderTimeSeconds}
                </div>
              </div>

              <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-2)]/55 px-3.5 py-2.5">
                <div className="flex items-center gap-1.5 text-[11px] font-medium text-[var(--text-2)]">
                  <ShieldCheck className="h-3.5 w-3.5 text-[var(--good)]" aria-hidden="true" />
                  <span>{t('pillar.security.name')}</span>
                </div>
                <div className="mt-1 font-mono text-sm font-semibold tabular-nums text-[var(--text)]">
                  {securityPillarScore === null ? '—' : `${fmtNumber(securityPillarScore, 1)}/100`}
                  {waf?.detected ? ` · +${waf.bonusPoints} WAF` : ''}
                </div>
                {report.securityAudit && (
                  <div
                    className={`mt-0.5 text-[11px] font-medium ${
                      report.securityAudit.malwareStatus === 'suspicious' ||
                      report.securityAudit.counts.critical > 0 ||
                      report.securityAudit.counts.high > 0
                        ? 'text-[var(--poor)]'
                        : report.securityAudit.counts.medium > 0 || report.securityAudit.wafRestricted
                          ? 'text-[var(--avg)]'
                          : 'text-[var(--good)]'
                    }`}
                  >
                    {report.securityAudit.malwareStatus === 'suspicious'
                      ? t('secAudit.heroMalwareAlert')
                      : report.securityAudit.counts.critical > 0
                        ? t('secAudit.heroCriticalCount', {
                            count: report.securityAudit.counts.critical,
                          })
                        : report.securityAudit.counts.high > 0
                          ? t('secAudit.heroHighCount', {
                              count: report.securityAudit.counts.high,
                            })
                          : report.securityAudit.counts.medium > 0
                            ? t('secAudit.heroAttentionCount', {
                                count: report.securityAudit.counts.medium,
                              })
                            : report.securityAudit.wafRestricted
                              ? t('secAudit.heroNotInspected')
                              : t('secAudit.heroClean')}
                  </div>
                )}
              </div>
            </div>

            {report.scorecard?.normalizedByWaf && (
              <p className="text-[11.5px] text-[var(--text-2)]">{t('report.wafNormalizedNote')}</p>
            )}

            {/* Competitive Benchmark Context */}
            {(benchmarkAvgDelta !== null || canChallengeTop) && (
              <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
                {benchmarkAvgDelta !== null && (
                  <span
                    className={`inline-flex items-center rounded-full px-2.5 py-0.5 font-medium ${
                      benchmarkAvgDelta >= 0
                        ? 'bg-[var(--good-soft)] text-[var(--good)]'
                        : 'bg-[var(--surface-2)] text-[var(--text-2)]'
                    }`}
                  >
                    {benchmarkAvgDelta >= 0
                      ? t('report.benchmarkAhead', { delta: fmtNumber(benchmarkAvgDelta, 1) })
                      : t('report.benchmarkBehind', { delta: fmtNumber(Math.abs(benchmarkAvgDelta), 1) })}
                  </span>
                )}
                {benchmarkGapToTop !== null &&
                  (monthlyBenchmark?.topDomain === report.domain ? (
                    <span className="inline-flex items-center rounded-full border border-[var(--good)]/40 bg-[var(--good-soft)] px-2.5 py-0.5 font-semibold text-[var(--good)]">
                      {t('report.benchmarkIsTop')}
                    </span>
                  ) : (
                    benchmarkGapToTop > 0 && (
                      <span className="inline-flex items-center rounded-full border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-0.5 text-[var(--text-2)]">
                        {t('report.benchmarkGapTop', { gap: fmtNumber(benchmarkGapToTop, 1) })}
                      </span>
                    )
                  ))}
                {canChallengeTop && monthlyBenchmark?.topDomain && (
                  <button
                    type="button"
                    onClick={() => onCompareWithDomain!(report, monthlyBenchmark.topDomain!)}
                    className="inline-flex h-7 items-center gap-1.5 rounded-full border border-[var(--text)]/25 bg-[var(--surface)] px-3 text-[11px] font-semibold text-[var(--text)] transition-colors hover:bg-[var(--surface-2)] cursor-pointer"
                  >
                    <ArrowLeftRight className="h-3 w-3" aria-hidden="true" />
                    <span>{t('report.challengeTop', { domain: monthlyBenchmark.topDomain })}</span>
                  </button>
                )}
              </div>
            )}

            <div className="print:hidden flex flex-wrap items-center gap-2 pt-2">
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex h-9 items-center gap-1.5 rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)] px-3.5 text-xs font-semibold text-[var(--text)] transition-colors hover:bg-[var(--surface-2)] cursor-pointer"
              >
                <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t('report.downloadPdf')}</span>
              </button>

              {onReanalyze && (
                <button
                  type="button"
                  onClick={() => onReanalyze(report.url, report.category, true)}
                  className="inline-flex h-9 items-center gap-1.5 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface-2)] px-3.5 text-xs font-semibold text-[var(--text)] transition-colors hover:border-[var(--border-strong)] cursor-pointer"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{t('report.reanalyze')}</span>
                </button>
              )}

              {onCompareWith && (
                <button
                  type="button"
                  onClick={() => onCompareWith(report)}
                  className="inline-flex h-9 items-center gap-1.5 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface-2)] px-3.5 text-xs font-semibold text-[var(--text)] transition-colors hover:border-[var(--border-strong)] cursor-pointer"
                >
                  <ArrowLeftRight className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{t('report.compareBtn')}</span>
                </button>
              )}

              {publicReportsEnabled && report.storage?.status === 'saved' && (
                <button
                  type="button"
                  onClick={() => void copyText(shareUrl, 'share')}
                  className="inline-flex h-9 items-center gap-1.5 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-3.5 text-xs font-semibold text-[var(--text)] transition-colors hover:bg-[var(--surface-2)] cursor-pointer"
                >
                  {copiedShare ? (
                    <Check className="h-3.5 w-3.5 text-[var(--good)]" aria-hidden="true" />
                  ) : (
                    <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>{copiedShare ? t('report.copied') : t('report.shareLink')}</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setShowBadgeSnippet((v) => !v)}
                aria-expanded={showBadgeSnippet}
                className="inline-flex h-9 items-center gap-1.5 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-3.5 text-xs font-semibold text-[var(--text)] transition-colors hover:bg-[var(--surface-2)] cursor-pointer"
              >
                <Award className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t('report.badgeLabel')}</span>
              </button>
            </div>

            {showBadgeSnippet && (
              <div className="print:hidden mt-2 rounded-xl border border-[var(--border)] bg-[var(--surface-2)]/70 p-3 text-xs space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center font-medium text-[var(--text)]">
                    <span>{t('report.badgeLabel')}</span>
                    <InfoTip label={t('report.badgeLabel')}>
                      {t('report.badgeInfo')}
                    </InfoTip>
                  </span>
                  <img
                    src={`/api/badge.svg?domain=${encodeURIComponent(report.domain)}&category=${encodeURIComponent(report.category)}`}
                    alt={`Juru Score ${report.domain}`}
                    height={20}
                  />
                </div>
                <div className="flex items-center gap-2">
                  <code className="min-w-0 flex-1 truncate rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 font-mono text-[11px] text-[var(--text-2)]">
                    {badgeHtmlSnippet}
                  </code>
                  <button
                    type="button"
                    onClick={() => void copyText(badgeHtmlSnippet, 'badge')}
                    className="inline-flex h-8 shrink-0 items-center gap-1 rounded-md border border-[var(--border-strong)] bg-[var(--surface)] px-2.5 text-[11px] font-semibold text-[var(--text)] hover:bg-[var(--surface-2)] cursor-pointer"
                  >
                    {copiedBadge ? (
                      <Check className="h-3 w-3 text-[var(--good)]" aria-hidden="true" />
                    ) : (
                      <Copy className="h-3 w-3" aria-hidden="true" />
                    )}
                    <span>{copiedBadge ? t('report.copied') : 'Copy'}</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="flex flex-col items-center gap-4 lg:flex-row lg:items-center lg:gap-5">
            <div className="flex flex-col items-center gap-2">
              <div className="flex items-center gap-1 text-xs font-medium text-[var(--text-2)]">
                <span>{t('report.scoreLabel')}</span>
                <InfoTip label={t('report.scoreLabel')} align="right">
                  {t('report.scoreFormulaInfo', {
                    version: report.methodology || 'juru-score-v2',
                  })}{' '}
                  {report.scorecard
                    ? report.scorecard.pillars
                        .map(
                          (p) =>
                            `${t(`pillar.${p.id}.name` as TranslationKey)} ${Math.round(p.weight * 100)}%`,
                        )
                        .join(' · ')
                    : ''}
                </InfoTip>
              </div>
              <ScoreRing score={report.totalScore} />
            </div>

            {report.scorecard && report.scorecard.pillars.length >= 3 && (
              <div className="flex w-full max-w-[272px] flex-col items-center rounded-2xl border border-[var(--border)] bg-[var(--surface-2)]/35 px-3 py-2.5 sm:w-[272px]">
                <div className="flex items-center gap-1 text-[11px] font-semibold text-[var(--text-2)]">
                  <span>{t('report.radarHeading')}</span>
                  <InfoTip label={t('report.radarHeading')} align="right">
                    {t('report.radarInfo')}
                  </InfoTip>
                </div>
                <div className="w-full">
                  <ScoreRadar pillars={report.scorecard.pillars} />
                </div>
              </div>
            )}
          </div>
        </div>
      </Tilt3DCard>

      {isPartialProbe && (
        <div className="print:hidden flex flex-col gap-3 rounded-[var(--radius-card)] border border-[var(--avg)]/35 bg-[var(--avg-soft)]/50 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-0.5">
            <div className="text-xs font-semibold text-[var(--text)]">
              {t('report.partialBannerTitle')}
            </div>
            <div className="text-xs text-[var(--text-2)]">
              {t('report.partialBannerDesc')}
            </div>
          </div>
          {onReanalyze && (
            <button
              type="button"
              onClick={() => onReanalyze(report.url, report.category, true)}
              className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)] px-3.5 text-xs font-semibold text-[var(--text)] hover:bg-[var(--surface-2)] cursor-pointer whitespace-nowrap"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t('report.retryLighthouse')}</span>
            </button>
          )}
        </div>
      )}

      {/* Passive Security & Malware-Indicator Audit */}
      {report.securityAudit && (
        <SecurityAuditCard domain={report.domain} audit={report.securityAudit} />
      )}

      {/* 3D Obsidian–Crimson Ember Toggle for Technical / Advanced Breakdown */}
      <div className="print:hidden">
        <button
          type="button"
          aria-expanded={showAdvanced}
          onClick={() => setShowAdvanced((v) => !v)}
          className="juru-ember-cta focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400/70 focus-visible:ring-offset-2"
        >
          <span className="juru-ember-glow" aria-hidden="true" />
          <span className="juru-ember-sparks" aria-hidden="true">
            <i />
            <i />
            <i />
            <i />
            <i />
            <i />
          </span>
          <div className="relative z-10 flex min-w-0 items-center gap-3.5">
            <span className="juru-ember-emblem" aria-hidden="true">
              <Flame className="h-4 w-4" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <div className="text-sm font-semibold tracking-tight text-white">
                {showAdvanced ? t('report.advancedHide') : t('report.advancedShow')}
              </div>
              <div className="mt-0.5 text-xs text-rose-100/75">
                {t('report.advancedSummary')}
              </div>
            </div>
          </div>
          <span className="juru-ember-chevron" aria-hidden="true">
            <ChevronDown
              className={`h-4 w-4 transition-transform duration-200 ${showAdvanced ? 'rotate-180' : ''}`}
              aria-hidden="true"
            />
          </span>
        </button>
      </div>

      {/* Collapsible Advanced Section (Always rendered cleanly for print PDF) */}
      <div className={showAdvanced ? 'space-y-6' : 'hidden print:block space-y-6'}>

      {/* (b) Pillar Grid with staggered fill choreography */}
      {report.scorecard && (
        <div className="print-avoid-break space-y-3">
          <h3 className="text-sm font-semibold text-[var(--text)]">
            {t('report.pillarsHeading')}
          </h3>
          <div className="grid grid-cols-2 gap-3.5 md:grid-cols-3">
            {report.scorecard.pillars.map((pillar, idx) => {
              const name = t(`pillar.${pillar.id}.name` as TranslationKey);
              const info = t(`pillar.${pillar.id}.info` as TranslationKey);
              const color = toneColor(pillar.score);

              return (
                <Tilt3DCard key={pillar.id} intensity={3.2} className="p-4 sm:p-5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center text-xs font-medium text-[var(--text-2)]">
                      <span>{name}</span>
                      <InfoTip label={name}>{info}</InfoTip>
                    </span>
                    <span className="font-mono text-[11px] tabular-nums text-[var(--text-3)]">
                      {Math.round(pillar.weight * 100)}%
                    </span>
                  </div>

                  <div
                    className="mt-2 font-mono text-[28px] leading-tight font-semibold tracking-tight tabular-nums"
                    style={{ color }}
                  >
                    {pillar.score === null ? '—' : fmtNumber(pillar.score, 1)}
                  </div>

                  <div className="mt-3 h-1 w-full overflow-hidden rounded-full bg-[var(--surface-2)]">
                    <div
                      key={`${report.id}-${pillar.id}`}
                      className="stagger-bar h-full rounded-full"
                      style={
                        {
                          width:
                            pillar.score === null
                              ? '0%'
                              : `${Math.max(0, Math.min(100, pillar.score))}%`,
                          backgroundColor: color,
                          '--stagger-delay': `${idx * 65}ms`,
                        } as React.CSSProperties
                      }
                    />
                  </div>
                </Tilt3DCard>
              );
            })}
          </div>
        </div>
      )}

      {/* (b2) Mobile vs Desktop Comparison + Timing Waterfall */}
      {report.scorecard && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {report.deviceScores ? (
            <Tilt3DCard intensity={2.4} className="print-avoid-break p-5 sm:p-6 flex flex-col justify-between">
              <div>
                <h3 className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--text)]">
                  <span>{t('report.deviceComparisonHeading')}</span>
                </h3>
                <div className="mt-4 grid grid-cols-2 gap-3">
                  {(
                    [
                      { key: 'mobile', label: t('device.mobileShort'), Icon: Smartphone, snap: report.deviceScores.mobile },
                      { key: 'desktop', label: t('device.desktopShort'), Icon: Monitor, snap: report.deviceScores.desktop },
                    ] as const
                  ).map(({ key, label, Icon, snap }) => (
                    <div
                      key={key}
                      className="rounded-xl border border-[var(--border)] bg-[var(--surface-2)]/50 p-3.5 space-y-2"
                    >
                      <div className="flex items-center justify-between text-xs font-semibold text-[var(--text)]">
                        <span className="inline-flex items-center gap-1.5">
                          <Icon className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
                          <span>{label}</span>
                        </span>
                        <span className="font-mono text-sm tabular-nums text-[var(--good)]">
                          {snap.overall === null ? '—' : fmtNumber(snap.overall, 1)}
                        </span>
                      </div>
                      <div className="space-y-1 text-[11px] font-mono tabular-nums text-[var(--text-2)]">
                        <div className="flex justify-between">
                          <span>Perf</span>
                          <span>{snap.performance ?? '—'}</span>
                        </div>
                        <div className="flex justify-between">
                          <span>A11y</span>
                          <span>{snap.accessibility ?? '—'}</span>
                        </div>
                        <div className="flex justify-between">
                          <span>Best</span>
                          <span>{snap.bestPractices ?? '—'}</span>
                        </div>
                        <div className="flex justify-between">
                          <span>SEO</span>
                          <span>{snap.seo ?? '—'}</span>
                        </div>
                        <div className="flex justify-between border-t border-[var(--border)] pt-1 text-[var(--text)]">
                          <span>{t('report.renderTime')}</span>
                          <span>
                            {snap.renderTimeMs !== null
                              ? `${fmtNumber(snap.renderTimeMs / 1000, 2)} ${locale === 'en' ? 's' : 'dtk'}`
                              : '—'}
                          </span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
              <div className="mt-4 border-t border-[var(--border)] pt-3 font-mono text-[11px] text-[var(--text-3)]">
                {sourceLabel}
              </div>
            </Tilt3DCard>
          ) : (
            <Tilt3DCard intensity={2.4} className="print-avoid-break p-5 sm:p-6">
              <h3 className="inline-flex items-center text-sm font-semibold text-[var(--text)]">
                <span>{t('report.radarHeading')}</span>
                <InfoTip label={t('report.radarHeading')}>{t('report.radarInfo')}</InfoTip>
              </h3>
              <div className="mt-3">
                <ScoreRadar pillars={report.scorecard.pillars} />
              </div>
            </Tilt3DCard>
          )}

          <Tilt3DCard intensity={2.4} className="print-avoid-break p-5 sm:p-6 flex flex-col justify-between">
            <div>
              <h3 className="inline-flex items-center text-sm font-semibold text-[var(--text)]">
                <span>{t('report.waterfallHeading')}</span>
                <InfoTip label={t('report.waterfallHeading')}>
                  {t('report.waterfallInfo')}
                </InfoTip>
              </h3>
              <div className="mt-5 space-y-4">
                {waterfallItems.map((item, idx) => {
                  const pct =
                    item.ms !== null && Number.isFinite(item.ms)
                      ? Math.max(4, Math.min(100, (item.ms / maxWaterfallMs) * 100))
                      : 0;
                  return (
                    <div key={item.label} className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-[var(--text-2)]">{item.label}</span>
                        <span className="font-mono font-semibold tabular-nums text-[var(--text)]">
                          {item.ms !== null && Number.isFinite(item.ms)
                            ? `${Math.round(item.ms)} ms`
                            : '—'}
                        </span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--surface-2)]">
                        <div
                          key={`${report.id}-${item.label}`}
                          className="stagger-bar h-full rounded-full"
                          style={
                            {
                              width: `${pct}%`,
                              backgroundColor: item.color,
                              '--stagger-delay': `${idx * 70}ms`,
                            } as React.CSSProperties
                          }
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
            <div className="mt-5 border-t border-[var(--border)] pt-3 font-mono text-[11px] text-[var(--text-3)]">
              {sourceLabel}
            </div>
          </Tilt3DCard>
        </div>
      )}

      {/* (c) Core Lab Vitals */}
      {!isPartialProbe && (
        <div className="juru-card print-avoid-break p-5 sm:p-6">
          <div className="flex items-center justify-between gap-2">
            <h3 className="inline-flex items-center text-sm font-semibold text-[var(--text)]">
              <span>{t('report.vitalsHeading')}</span>
              <InfoTip label={t('report.vitalsHeading')}>
                {t('report.vitalsInfo', { source: sourceLabel })}
              </InfoTip>
            </h3>
            <span className="font-mono text-[11px] text-[var(--text-3)]">
              {sourceLabel}
            </span>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {vitals.map((v) => (
              <div
                key={v.id}
                className="rounded-[10px] border border-[var(--border)] bg-[var(--surface-2)]/60 px-3.5 py-3"
              >
                <div className="flex items-center gap-1.5 text-xs text-[var(--text-2)]">
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{
                      backgroundColor:
                        v.dot === 'good'
                          ? 'var(--good)'
                          : v.dot === 'average'
                            ? 'var(--avg)'
                            : v.dot === 'poor'
                              ? 'var(--poor)'
                              : 'var(--text-3)',
                    }}
                    aria-hidden="true"
                  />
                  <span>{v.label}</span>
                  <InfoTip label={v.label}>{v.info}</InfoTip>
                </div>
                <div className="mt-1.5 font-mono text-base font-semibold tabular-nums text-[var(--text)]">
                  {v.value}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* (c2) Deep Infrastructure & Technical SEO Diagnostics */}
      {deep && (
        <div className="juru-card print-avoid-break p-5 sm:p-6 space-y-4">
          <h3 className="inline-flex items-center text-sm font-semibold text-[var(--text)]">
            <span>{t('report.deepHeading')}</span>
            <InfoTip label={t('report.deepHeading')}>{t('report.deepInfo')}</InfoTip>
          </h3>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-[10px] border border-[var(--border)] bg-[var(--surface-2)]/40 p-3">
              <div className="text-[11px] text-[var(--text-2)]">{t('report.deep.tls')}</div>
              <div className="mt-1 font-mono text-xs font-semibold text-[var(--text)]">
                {deep.tls
                  ? `${deep.tls.protocol || 'TLS'} · ${deep.tls.daysRemaining !== null ? t('report.deep.tlsDays', { days: deep.tls.daysRemaining }) : '—'}`
                  : '—'}
              </div>
            </div>

            <div className="rounded-[10px] border border-[var(--border)] bg-[var(--surface-2)]/40 p-3">
              <div className="text-[11px] text-[var(--text-2)]">{t('report.deep.redirect')}</div>
              <div className="mt-1 font-mono text-xs font-semibold text-[var(--text)]">
                {deep.httpRedirectsToHttps === null
                  ? '—'
                  : deep.httpRedirectsToHttps
                    ? t('status.pass')
                    : t('status.fail')}
              </div>
            </div>

            <div className="rounded-[10px] border border-[var(--border)] bg-[var(--surface-2)]/40 p-3">
              <div className="text-[11px] text-[var(--text-2)]">{t('report.deep.robots')}</div>
              <div className="mt-1 font-mono text-xs font-semibold text-[var(--text)]">
                {deep.robots.present
                  ? deep.robots.allowsAll === false
                    ? 'Disallow /'
                    : '200 OK'
                  : t('status.fail')}
              </div>
            </div>

            <div className="rounded-[10px] border border-[var(--border)] bg-[var(--surface-2)]/40 p-3">
              <div className="text-[11px] text-[var(--text-2)]">{t('report.deep.sitemap')}</div>
              <div className="mt-1 font-mono text-xs font-semibold text-[var(--text)]">
                {deep.sitemap.present
                  ? `${deep.sitemap.urlCount ?? 0} URL`
                  : t('status.fail')}
              </div>
            </div>

            {deep.dom && (
              <>
                <div className="rounded-[10px] border border-[var(--border)] bg-[var(--surface-2)]/40 p-3">
                  <div className="text-[11px] text-[var(--text-2)]">{t('report.deep.canonical')}</div>
                  <div className="mt-1 truncate font-mono text-xs font-semibold text-[var(--text)]">
                    {deep.dom.canonicalUrl ? t('report.present') : t('report.missing')}
                  </div>
                </div>

                <div className="rounded-[10px] border border-[var(--border)] bg-[var(--surface-2)]/40 p-3">
                  <div className="text-[11px] text-[var(--text-2)]">{t('report.deep.h1')} / {t('report.deep.alt')}</div>
                  <div className="mt-1 font-mono text-xs font-semibold tabular-nums text-[var(--text)]">
                    H1: {deep.dom.h1Count} · Alt-: {deep.dom.imagesMissingAlt}/{deep.dom.imagesTotal}
                  </div>
                </div>

                <div className="rounded-[10px] border border-[var(--border)] bg-[var(--surface-2)]/40 p-3">
                  <div className="text-[11px] text-[var(--text-2)]">{t('report.deep.og')} / {t('report.deep.schema')}</div>
                  <div className="mt-1 truncate font-mono text-xs font-semibold text-[var(--text)]">
                    OG {[deep.dom.openGraph.title, deep.dom.openGraph.description, deep.dom.openGraph.image].filter(Boolean).length}/3 ·{' '}
                    {deep.dom.structuredDataTypes.length ? deep.dom.structuredDataTypes[0] : 'No LD'}
                  </div>
                </div>

                <div className="rounded-[10px] border border-[var(--border)] bg-[var(--surface-2)]/40 p-3">
                  <div className="text-[11px] text-[var(--text-2)]">{t('report.deep.assets')}</div>
                  <div className="mt-1 truncate font-mono text-xs font-semibold tabular-nums text-[var(--text)]">
                    {t('report.deep.assetsVal', {
                      kb: (deep.dom.htmlBytes / 1024).toFixed(1),
                      scripts: deep.dom.externalScripts,
                      css: deep.dom.stylesheets,
                    })}
                  </div>
                </div>
              </>
            )}

            <div className="rounded-[10px] border border-[var(--border)] bg-[var(--surface-2)]/40 p-3">
              <div className="text-[11px] text-[var(--text-2)]">{t('report.deep.transport')}</div>
              <div className="mt-1 truncate font-mono text-xs font-semibold text-[var(--text)]">
                {deep.transport
                  ? `${deep.transport.httpVersion || 'HTTP'} · ${deep.transport.compression || 'none'}`
                  : '—'}
              </div>
            </div>

            <div className="rounded-[10px] border border-[var(--border)] bg-[var(--surface-2)]/40 p-3">
              <div className="text-[11px] text-[var(--text-2)]">{t('report.deep.cookies')}</div>
              <div className="mt-1 truncate font-mono text-xs font-semibold text-[var(--text)]">
                {deep.cookieHygiene
                  ? deep.cookieHygiene.count === 0
                    ? t('report.deep.stateless')
                    : deep.cookieHygiene.allHardened
                      ? t('report.deep.hardened')
                      : t('report.deep.needsFlags')
                  : '—'}
                {` · PP: ${permPolicyPresent ? 'OK' : '—'}`}
              </div>
            </div>

            <div className="rounded-[10px] border border-[var(--border)] bg-[var(--surface-2)]/40 p-3">
              <div className="text-[11px] text-[var(--text-2)]">{t('report.deep.llmsTxt')}</div>
              <div className="mt-1 truncate font-mono text-xs font-semibold text-[var(--text)]">
                {deep.llmsTxt
                  ? deep.llmsTxt.present
                    ? `200 OK · ${fmtNumber((deep.llmsTxt.bytes ?? 0) / 1024, 1)} KB`
                    : t('report.missing')
                  : '—'}
              </div>
            </div>

            <div className="rounded-[10px] border border-[var(--border)] bg-[var(--surface-2)]/40 p-3">
              <div className="text-[11px] text-[var(--text-2)]">{t('report.deep.inp')}</div>
              <div className="mt-1 truncate font-mono text-xs font-semibold tabular-nums text-[var(--text)]">
                {fieldMetrics?.inpMs != null
                  ? `${fieldMetrics.inpMs} ms${fieldMetrics.inpCategory ? ` · ${fieldMetrics.inpCategory}` : ''}`
                  : t('report.deep.notAvailable')}
              </div>
            </div>

            <div className="rounded-[10px] border border-[var(--border)] bg-[var(--surface-2)]/40 p-3">
              <div className="text-[11px] text-[var(--text-2)]">{t('report.deep.payloadCarbon')}</div>
              <div className="mt-1 truncate font-mono text-xs font-semibold tabular-nums text-[var(--text)]">
                {payloadBytes !== null
                  ? `${Math.round(payloadBytes / 1024)} KB${carbonGrams !== null ? ` · ~${fmtNumber(carbonGrams, 2)} g CO2` : ''}`
                  : deep.dom
                    ? `${Math.round(deep.dom.htmlBytes / 1024)} KB HTML`
                    : '—'}
              </div>
            </div>

            {deep.dom && (
              <div className="rounded-[10px] border border-[var(--border)] bg-[var(--surface-2)]/40 p-3">
                <div className="text-[11px] text-[var(--text-2)]">{t('report.deep.modernImages')}</div>
                <div className="mt-1 truncate font-mono text-xs font-semibold tabular-nums text-[var(--text)]">
                  WebP/AVIF: {deep.dom.modernImageCount ?? 0} · Legacy: {deep.dom.legacyImageCount ?? 0}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {adsenseConfig && <AdSlot config={adsenseConfig} placement="report" />}

      {/* (d) Detailed Checks (Tabbed) */}
      {activePillar && tabPillars.length > 0 && (
        <div className="juru-card overflow-hidden">
          <div className="flex flex-col gap-3 border-b border-[var(--border)] px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
            <h3 className="text-sm font-semibold text-[var(--text)]">
              {t('report.checksHeading')}
            </h3>

            <div
              role="tablist"
              aria-label={t('report.checksHeading')}
              className="print:hidden flex flex-wrap items-center gap-1 rounded-[var(--radius-control)] bg-[var(--surface-2)] p-1"
            >
              {tabPillars.map((pillar) => {
                const selected = pillar.id === activePillar.id;
                return (
                  <button
                    key={pillar.id}
                    id={`tab-${pillar.id}`}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    aria-controls={`panel-${pillar.id}`}
                    onClick={() => setActiveTab(pillar.id)}
                    className={`rounded-[7px] px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      selected
                        ? 'bg-[var(--surface-active)] text-[var(--text)] shadow-xs'
                        : 'text-[var(--text-2)] hover:text-[var(--text)]'
                    }`}
                  >
                    {t(`pillar.${pillar.id}.name` as TranslationKey)}
                  </button>
                );
              })}
            </div>
          </div>

          {tabPillars.map((pillar) => (
            <ul
              key={pillar.id}
              id={`panel-${pillar.id}`}
              role="tabpanel"
              aria-labelledby={`tab-${pillar.id}`}
              hidden={pillar.id !== activePillar.id}
              className="divide-y divide-[var(--border)]"
            >
              {pillar.checks.map((check) => {
                const checkName = t(`check.${check.id}.name` as TranslationKey);
                const checkInfo = t(`check.${check.id}.info` as TranslationKey);
                const safeEvidence = safeHttpHref(check.evidenceUrl);
                const shortValuePill =
                  typeof check.value === 'string' &&
                  check.value.length > 0 &&
                  check.value.length <= 32 &&
                  !check.value.includes('<') &&
                  !check.value.includes('>')
                    ? check.value
                    : null;

                return (
                  <li
                    key={check.id}
                    className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-[13.5px]"
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-2.5">
                      <CheckStatusIcon status={check.status} />
                      <span className="truncate font-medium text-[var(--text)]">
                        {checkName}
                      </span>
                      <InfoTip label={checkName}>
                        <div className="space-y-1.5">
                          <p className="m-0">{checkInfo}</p>
                          {check.value !== undefined && check.value !== null && (
                            <p className="m-0 font-mono text-[11px] text-[var(--text)]">
                              {typeof check.value === 'boolean'
                                ? check.value
                                  ? t('report.present')
                                  : t('report.missing')
                                : String(check.value)}
                            </p>
                          )}
                          {safeEvidence && (
                            <p className="m-0">
                              <a
                                href={safeEvidence}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 underline text-[var(--text)]"
                              >
                                <span>{t('report.evidenceLink')}</span>
                                <ExternalLink className="h-3 w-3" aria-hidden="true" />
                              </a>
                            </p>
                          )}
                        </div>
                      </InfoTip>
                    </div>

                    <div className="flex shrink-0 items-center gap-2 font-mono text-xs font-medium tabular-nums text-[var(--text-2)]">
                      {shortValuePill && (
                        <span className="hidden sm:inline-flex rounded-md border border-[var(--border)] bg-[var(--surface-2)]/70 px-2 py-0.5 text-[11px] font-normal text-[var(--text-2)]">
                          {shortValuePill}
                        </span>
                      )}
                      {safeEvidence && (
                        <a
                          href={safeEvidence}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`${checkName} — ${t('report.evidenceLink')}`}
                          title={safeEvidence}
                          className="inline-flex h-6 w-6 items-center justify-center rounded-md border border-[var(--border)] bg-[var(--surface)] text-[var(--text-2)] hover:text-[var(--text)] hover:border-[var(--border-strong)]"
                        >
                          <ExternalLink className="h-3 w-3" aria-hidden="true" />
                        </a>
                      )}
                      <span>
                        {check.maxPoints > 0 && check.points !== null
                          ? `${check.points}/${check.maxPoints}`
                          : t(`status.${check.status}`)}
                      </span>
                    </div>
                  </li>
                );
              })}
            </ul>
          ))}
        </div>
      )}

      {/* (e) Improvement Priorities + What-If Score Simulator */}
      {(improvementPlan.length > 0 || simulatableChecks.length > 0) && (
        <div id="audit-actions" className="space-y-4">
          {simulatableChecks.length > 0 && (
            <div className="print:hidden juru-card p-4 sm:p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text)]">
                  <SlidersHorizontal className="h-3.5 w-3.5 text-[var(--text-2)]" aria-hidden="true" />
                  <span>{t('simulator.heading')}</span>
                  <InfoTip label={t('simulator.heading')}>{t('simulator.info')}</InfoTip>
                </div>

                {simSelected.length > 0 && (
                  <div className="flex items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--good-soft)] px-2.5 py-0.5 font-mono text-xs font-semibold tabular-nums text-[var(--good)]">
                      <span>{t('simulator.projected')}:</span>
                      {projectedTotal !== null ? (
                        <span>
                          {fmtNumber(projectedTotal, 1)}
                          {projectedGrade ? ` ${projectedGrade}` : ''} (+{fmtNumber(simulatedDelta, 1)})
                        </span>
                      ) : (
                        <span>+{fmtNumber(simulatedDelta, 1)}</span>
                      )}
                    </span>
                    <button
                      type="button"
                      onClick={() => setSimSelected([])}
                      className="text-[11px] font-medium text-[var(--text-2)] hover:text-[var(--text)] underline underline-offset-2 cursor-pointer"
                    >
                      {t('simulator.reset')}
                    </button>
                  </div>
                )}
              </div>

              <p className="text-[11.5px] text-[var(--text-2)]">{t('simulator.emptyHint')}</p>

              <div className="flex flex-wrap gap-1.5">
                {simulatableChecks.slice(0, 8).map((item) => {
                  const active = simSelected.includes(item.key);
                  return (
                    <button
                      key={item.key}
                      type="button"
                      aria-pressed={active}
                      onClick={() =>
                        setSimSelected((prev) =>
                          prev.includes(item.key)
                            ? prev.filter((k) => k !== item.key)
                            : [...prev, item.key],
                        )
                      }
                      className={`inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-[11px] font-medium transition-colors cursor-pointer ${
                        active
                          ? 'border-[var(--good)] bg-[var(--good-soft)] text-[var(--good)]'
                          : 'border-[var(--border)] bg-[var(--surface-2)]/70 text-[var(--text-2)] hover:text-[var(--text)] hover:border-[var(--border-strong)]'
                      }`}
                    >
                      <span>{t(`check.${item.checkId}.name` as TranslationKey)}</span>
                      <span className="font-mono font-semibold tabular-nums">
                        +{fmtNumber(item.gainTotal, 1)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {improvementPlan.length > 0 && (
            <>
              <div className="flex items-center justify-between gap-3">
                <h3 className="inline-flex items-center text-sm font-semibold text-[var(--text)]">
                  <span>{t('report.actionsHeading')}</span>
                  <InfoTip label={t('report.actionsHeading')}>
                    {t('report.actionsInfo')}
                  </InfoTip>
                </h3>
                {improvementPlan.length > 5 && (
                  <button
                    type="button"
                    onClick={() => setShowAllActions((v) => !v)}
                    className="print:hidden text-xs font-medium text-[var(--text-2)] hover:text-[var(--text)] underline underline-offset-4 cursor-pointer"
                  >
                    {showAllActions
                      ? t('report.showTopActions')
                      : t('report.showAllActions', { count: improvementPlan.length })}
                  </button>
                )}
              </div>

              <ul className="priority-list">
                {visibleActions.map((item) => (
                  <li key={item.id}>
                    <HelpAction
                      domain={report.domain}
                      area={item.area}
                      severity={item.severity}
                      source={item.source}
                      issue={item.issue}
                      recommendation={item.recommendation}
                      verification={item.verification}
                    />
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
      </div>
      </div>
    </section>
  );
}
