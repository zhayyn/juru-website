import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  ExternalLink,
  Info,
  ShieldAlert,
  ShieldCheck,
  ShieldOff,
} from 'lucide-react';
import { useI18n, type TranslationKey } from '../i18n';
import type {
  PassiveSecurityAudit,
  SecurityAuditFinding,
  SecurityPriorityBucket,
  SecurityRiskLevel,
  SecuritySeverity,
} from '../types/audit';
import { buildHelpUrl } from './HelpAction';

interface SecurityAuditCardProps {
  domain: string;
  audit: PassiveSecurityAudit;
}

type FilterBucket = 'all' | SecurityPriorityBucket;

function riskBadgeStyle(risk: SecurityRiskLevel): { bg: string; color: string; border: string } {
  if (risk === 'critical' || risk === 'high') {
    return {
      bg: 'var(--poor-soft)',
      color: 'var(--poor)',
      border: 'color-mix(in srgb, var(--poor) 38%, transparent)',
    };
  }
  if (risk === 'attention') {
    return {
      bg: 'var(--avg-soft)',
      color: 'var(--avg)',
      border: 'color-mix(in srgb, var(--avg) 35%, transparent)',
    };
  }
  return {
    bg: 'var(--good-soft)',
    color: 'var(--good)',
    border: 'color-mix(in srgb, var(--good) 35%, transparent)',
  };
}

function severityPillClass(severity: SecuritySeverity): string {
  if (severity === 'Kritis') {
    return 'border-[var(--poor)]/50 bg-[var(--poor)] text-white';
  }
  if (severity === 'Tinggi') {
    return 'border-[var(--poor)]/35 bg-[var(--poor-soft)] text-[var(--poor)]';
  }
  if (severity === 'Sedang') {
    return 'border-[var(--avg)]/35 bg-[var(--avg-soft)] text-[var(--avg)]';
  }
  if (severity === 'Rendah') {
    return 'border-[var(--border-strong)] bg-[var(--surface-2)] text-[var(--text-2)]';
  }
  return 'border-[var(--border)] bg-[var(--surface)] text-[var(--text-3)]';
}

export function SecurityAuditCard({ domain, audit }: SecurityAuditCardProps) {
  const { locale, t } = useI18n();
  const enMode = locale === 'en';
  const [filter, setFilter] = useState<FilterBucket>('all');
  const [showAll, setShowAll] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>(() => {
    const initial: Record<string, boolean> = {};
    for (const f of audit.findings) {
      if (f.severity === 'Kritis' || f.severity === 'Tinggi') {
        initial[f.id] = true;
      }
    }
    return initial;
  });

  useEffect(() => {
    const initial: Record<string, boolean> = {};
    for (const f of audit.findings) {
      if (f.severity === 'Kritis' || f.severity === 'Tinggi') {
        initial[f.id] = true;
      }
    }
    setExpandedIds(initial);
    setFilter('all');
    setShowAll(false);
    setCopiedId(null);
  }, [audit]);

  const bucketCounts = useMemo(() => {
    const counts: Record<SecurityPriorityBucket, number> = {
      immediate: 0,
      short_term: 0,
      hardening: 0,
    };
    for (const f of audit.findings) {
      counts[f.priorityBucket] += 1;
    }
    return counts;
  }, [audit.findings]);

  const filteredFindings = useMemo(() => {
    if (filter === 'all') return audit.findings;
    return audit.findings.filter((f) => f.priorityBucket === filter);
  }, [audit.findings, filter]);

  const defaultVisibleCount = useMemo(() => {
    const urgentCount = filteredFindings.filter(
      (f) => f.severity === 'Kritis' || f.severity === 'Tinggi',
    ).length;
    return Math.max(4, urgentCount);
  }, [filteredFindings]);

  const visibleFindings = showAll
    ? filteredFindings
    : filteredFindings.slice(0, defaultVisibleCount);
  const hasMoreFindings = filteredFindings.length > defaultVisibleCount;

  const toggleFinding = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleCopySnippet = async (id: string, snippet: string) => {
    try {
      await navigator.clipboard.writeText(snippet);
      setCopiedId(id);
      setTimeout(() => setCopiedId((curr) => (curr === id ? null : curr)), 2000);
    } catch {
      // Clipboard unavailable
    }
  };

  const riskColors = riskBadgeStyle(audit.riskLevel);
  const nextStepsText = enMode ? audit.nextStepsSummaryEn : audit.nextStepsSummary;
  const disclaimerText = enMode ? audit.disclaimerEn : audit.disclaimer;

  const severityCounters: Array<{ key: SecuritySeverity; count: number }> = [
    { key: 'Kritis', count: audit.counts.critical },
    { key: 'Tinggi', count: audit.counts.high },
    { key: 'Sedang', count: audit.counts.medium },
    { key: 'Rendah', count: audit.counts.low },
    { key: 'Info', count: audit.counts.info },
  ];

  const renderFindingBody = (f: SecurityAuditFinding) => {
    const title = enMode ? f.titleEn : f.title;
    const evidence = enMode ? f.evidenceEn : f.evidence;
    const impact = enMode ? f.impactEn : f.impact;
    const remediation = enMode ? f.remediationEn : f.remediation;
    const verification = enMode ? f.verificationEn : f.verification;
    const isExpanded = Boolean(expandedIds[f.id]);

    return (
      <li
        key={f.id}
        data-finding-id={f.id}
        data-severity={f.severity}
        className={`rounded-xl border transition-colors ${
          f.severity === 'Kritis'
            ? 'border-[var(--poor)]/45 bg-[var(--poor-soft)]/30'
            : f.severity === 'Tinggi'
              ? 'border-[var(--poor)]/28 bg-[var(--surface-2)]/55'
              : 'border-[var(--border)] bg-[var(--surface-2)]/40'
        }`}
      >
        <button
          type="button"
          aria-expanded={isExpanded}
          onClick={() => toggleFinding(f.id)}
          className="flex w-full items-start justify-between gap-3 px-4 py-3 text-left cursor-pointer"
        >
          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <span
                className={`inline-flex items-center rounded-full border px-2 py-0.5 font-semibold ${severityPillClass(f.severity)}`}
              >
                {t(`secAudit.severity.${f.severity}` as TranslationKey)}
              </span>
              <span className="inline-flex items-center rounded-full border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 font-medium text-[var(--text-2)]">
                {t(`secAudit.bucket.${f.priorityBucket}` as TranslationKey)}
              </span>
              <span className="inline-flex items-center rounded-full border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 text-[var(--text-2)]">
                {t(`secAudit.cat.${f.category}` as TranslationKey)}
              </span>
              <span className="font-mono text-[10.5px] text-[var(--text-3)]">
                {f.standardRef}
              </span>
            </div>
            <div className="text-[13.5px] font-semibold leading-snug text-[var(--text)]">
              {title}
            </div>
          </div>

          <ChevronDown
            className={`mt-1 h-4 w-4 shrink-0 text-[var(--text-2)] transition-transform duration-150 ${
              isExpanded ? 'rotate-180' : ''
            }`}
            aria-hidden="true"
          />
        </button>

        <div
          className={
            isExpanded
              ? 'border-t border-[var(--border)] px-4 py-3 space-y-2.5 text-xs'
              : 'hidden print:block border-t border-[var(--border)] px-4 py-3 space-y-2.5 text-xs'
          }
        >
          <div>
            <div className="font-semibold text-[var(--text)]">
              {t('secAudit.field.evidence')}
            </div>
            <p className="mt-0.5 font-mono text-[11.5px] leading-relaxed text-[var(--text-2)] break-words">
              {evidence}
            </p>
          </div>

          <div>
            <div className="font-semibold text-[var(--text)]">{t('secAudit.field.impact')}</div>
            <p className="mt-0.5 leading-relaxed text-[var(--text-2)]">{impact}</p>
          </div>

          <div>
            <div className="font-semibold text-[var(--text)]">
              {t('secAudit.field.remediation')}
            </div>
            <p className="mt-0.5 leading-relaxed text-[var(--text-2)]">{remediation}</p>
          </div>

          {f.configSnippet && (
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-[var(--text)]">
                  {t('secAudit.field.snippet')}
                </span>
                <button
                  type="button"
                  onClick={() => void handleCopySnippet(f.id, f.configSnippet!)}
                  className="print:hidden inline-flex h-6 items-center gap-1 rounded-md border border-[var(--border-strong)] bg-[var(--surface)] px-2 text-[11px] font-medium text-[var(--text)] hover:bg-[var(--surface-2)] cursor-pointer"
                >
                  {copiedId === f.id ? (
                    <Check className="h-3 w-3 text-[var(--good)]" aria-hidden="true" />
                  ) : (
                    <Copy className="h-3 w-3" aria-hidden="true" />
                  )}
                  <span>
                    {copiedId === f.id ? t('secAudit.copiedSnippet') : t('secAudit.copySnippet')}
                  </span>
                </button>
              </div>
              <pre className="mt-1.5 overflow-x-auto rounded-lg border border-[var(--border)] bg-[var(--surface)] p-2.5 font-mono text-[11px] leading-relaxed text-[var(--text)]">
                <code>{f.configSnippet}</code>
              </pre>
            </div>
          )}

          <div>
            <div className="font-semibold text-[var(--text)]">
              {t('secAudit.field.verification')}
            </div>
            <p className="mt-0.5 leading-relaxed text-[var(--text-2)]">{verification}</p>
          </div>

          <div className="print:hidden pt-0.5">
            <a
              href={buildHelpUrl(domain, title)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-[11.5px] font-medium text-[var(--accent)] hover:underline"
            >
              <span>{t('secAudit.consultFinding')}</span>
              <ExternalLink className="h-3 w-3" aria-hidden="true" />
            </a>
          </div>
        </div>
      </li>
    );
  };

  return (
    <section
      aria-labelledby="passive-security-audit-title"
      className="juru-card print-avoid-break p-5 sm:p-6 space-y-4"
    >
      {/* Header + Status Badges */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            {audit.malwareStatus === 'suspicious' || audit.riskLevel === 'critical' ? (
              <ShieldAlert className="h-4.5 w-4.5 text-[var(--poor)]" aria-hidden="true" />
            ) : audit.riskLevel === 'high' ? (
              <AlertTriangle className="h-4.5 w-4.5 text-[var(--poor)]" aria-hidden="true" />
            ) : audit.wafRestricted ? (
              <ShieldOff className="h-4.5 w-4.5 text-[var(--avg)]" aria-hidden="true" />
            ) : (
              <ShieldCheck className="h-4.5 w-4.5 text-[var(--good)]" aria-hidden="true" />
            )}
            <h3
              id="passive-security-audit-title"
              className="text-sm font-semibold text-[var(--text)]"
            >
              {t('secAudit.title')}
            </h3>
            <span className="inline-flex items-center rounded-full border border-[var(--border)] bg-[var(--surface-2)] px-2 py-0.5 text-[10.5px] font-medium text-[var(--text-2)]">
              {t('secAudit.badgePassive')}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            <span
              className="inline-flex items-center rounded-full border px-2.5 py-0.5 font-semibold"
              style={{
                backgroundColor: riskColors.bg,
                color: riskColors.color,
                borderColor: riskColors.border,
              }}
            >
              {t(`secAudit.risk.${audit.riskLevel}` as TranslationKey)}
            </span>

            <span
              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-medium ${
                audit.malwareStatus === 'suspicious'
                  ? 'border-[var(--poor)]/40 bg-[var(--poor-soft)] text-[var(--poor)]'
                  : audit.malwareStatus === 'not_inspected'
                    ? 'border-[var(--avg)]/35 bg-[var(--avg-soft)] text-[var(--avg)]'
                    : 'border-[var(--good)]/35 bg-[var(--good-soft)] text-[var(--good)]'
              }`}
            >
              {audit.malwareStatus === 'suspicious' ? (
                <ShieldAlert className="h-3 w-3" aria-hidden="true" />
              ) : audit.malwareStatus === 'not_inspected' ? (
                <Info className="h-3 w-3" aria-hidden="true" />
              ) : (
                <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
              )}
              <span>{t(`secAudit.malware.${audit.malwareStatus}` as TranslationKey)}</span>
            </span>

            {audit.detectedStack.length > 0 && (
              <span className="inline-flex flex-wrap items-center gap-1 text-[var(--text-2)]">
                <span>{t('secAudit.stackLabel')}</span>
                {audit.detectedStack.map((item) => (
                  <code
                    key={item}
                    className="rounded-md border border-[var(--border)] bg-[var(--surface-2)] px-1.5 py-0.5 font-mono text-[10.5px] text-[var(--text)]"
                  >
                    {item}
                  </code>
                ))}
              </span>
            )}
          </div>
        </div>

        {/* Severity Triage Counters */}
        <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono tabular-nums">
          {severityCounters.map(({ key, count }) => (
            <span
              key={key}
              className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 ${
                count > 0
                  ? severityPillClass(key)
                  : 'border-[var(--border)] bg-[var(--surface-2)]/50 text-[var(--text-3)]'
              }`}
            >
              <span>{t(`secAudit.severity.${key}` as TranslationKey)}</span>
              <span className="font-semibold">{count}</span>
            </span>
          ))}
        </div>
      </div>

      {/* Next Steps Guidance Box */}
      <div
        className={`rounded-xl border px-3.5 py-2.5 text-xs leading-relaxed ${
          audit.riskLevel === 'critical' || audit.riskLevel === 'high'
            ? 'border-[var(--poor)]/35 bg-[var(--poor-soft)]/35 text-[var(--text)]'
            : audit.riskLevel === 'attention'
              ? 'border-[var(--avg)]/30 bg-[var(--avg-soft)]/35 text-[var(--text)]'
              : 'border-[var(--good)]/25 bg-[var(--good-soft)]/30 text-[var(--text)]'
        }`}
      >
        <span className="font-semibold">{t('secAudit.nextStepsLabel')}: </span>
        <span>{nextStepsText}</span>
      </div>

      {/* Priority Filters */}
      {audit.findings.length > 3 && (
        <div
          role="group"
          aria-label={t('secAudit.nextStepsLabel')}
          className="print:hidden flex flex-wrap items-center gap-1.5"
        >
          {(
            [
              { id: 'all' as const, count: audit.findings.length },
              { id: 'immediate' as const, count: bucketCounts.immediate },
              { id: 'short_term' as const, count: bucketCounts.short_term },
              { id: 'hardening' as const, count: bucketCounts.hardening },
            ]
          )
            .filter((tab) => tab.id === 'all' || tab.count > 0)
            .map((tab) => {
              const active = filter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    setFilter(tab.id);
                    setShowAll(false);
                  }}
                  className={`inline-flex h-7 items-center rounded-full border px-2.5 text-[11px] font-medium transition-colors cursor-pointer ${
                    active
                      ? 'border-[var(--text)]/40 bg-[var(--surface-active)] text-[var(--text)] shadow-xs'
                      : 'border-[var(--border)] bg-[var(--surface-2)]/70 text-[var(--text-2)] hover:text-[var(--text)]'
                  }`}
                >
                  {t(`secAudit.filter.${tab.id}` as TranslationKey, { count: tab.count })}
                </button>
              );
            })}
        </div>
      )}

      {/* Findings List or Clean State */}
      {audit.findings.length === 0 ? (
        <div className="rounded-xl border border-[var(--good)]/25 bg-[var(--good-soft)]/25 p-4 text-xs">
          <div className="font-semibold text-[var(--text)]">{t('secAudit.emptyCleanTitle')}</div>
          <p className="mt-1 text-[var(--text-2)]">
            {audit.wafRestricted ? t('secAudit.emptyWafDesc') : t('secAudit.emptyCleanDesc')}
          </p>
        </div>
      ) : visibleFindings.length === 0 ? (
        <p className="text-xs text-[var(--text-2)]">{t('secAudit.emptyFilterDesc')}</p>
      ) : (
        <div className="space-y-2.5">
          <ul className="space-y-2.5">
            {visibleFindings.map((finding) => renderFindingBody(finding))}
          </ul>

          {hasMoreFindings && (
            <button
              type="button"
              onClick={() => setShowAll((prev) => !prev)}
              className="print:hidden text-xs font-medium text-[var(--text-2)] hover:text-[var(--text)] underline underline-offset-4 cursor-pointer"
            >
              {showAll
                ? t('secAudit.showTop')
                : t('secAudit.showAll', { count: filteredFindings.length })}
            </button>
          )}
        </div>
      )}

      {/* Passive Scope Disclaimer */}
      <p className="border-t border-[var(--border)] pt-2.5 text-[11px] leading-relaxed text-[var(--text-3)]">
        {disclaimerText}
      </p>
    </section>
  );
}
