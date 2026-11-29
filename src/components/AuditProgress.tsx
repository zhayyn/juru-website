import { useEffect, useState } from 'react';
import { AlertTriangle, Check, ChevronDown, Minus } from 'lucide-react';
import { useI18n } from '../i18n';
import { COURT_SERVICE_PATTERNS, isCourtCategory } from '../scoring/juruScore';
import type { AuditCategory, AuditStepId, DailyQuotaStatus } from '../types/audit';
import { InfoTip } from './InfoTip';

export type StepPhaseStatus = 'pending' | 'running' | 'done' | 'skipped' | 'failed';

export interface StepState {
  status: StepPhaseStatus;
  data?: Record<string, unknown>;
  startedAt?: number;
  endedAt?: number;
}

export const AUDIT_STEP_ORDER: AuditStepId[] = [
  'resolve',
  'fetch',
  'security',
  'content',
  'lighthouse',
  'score',
  'save',
];

interface AuditProgressProps {
  category: AuditCategory;
  steps: Record<AuditStepId, StepState>;
  isRunning: boolean;
  isComplete: boolean;
  cached?: boolean;
  quota?: DailyQuotaStatus | null;
}

function formatStepResult(
  step: AuditStepId,
  state: StepState,
  category: AuditCategory,
  t: ReturnType<typeof useI18n>['t'],
): string {
  if (state.status === 'failed') {
    return t('steps.status.failed');
  }
  if (state.status === 'skipped') {
    return t('steps.status.skipped');
  }
  const d = state.data;
  if (!d) return '';
  switch (step) {
    case 'resolve':
      return typeof d.host === 'string' ? d.host : '';
    case 'fetch': {
      const parts: string[] = [];
      if (d.status != null) parts.push(String(d.status));
      if (typeof d.ms === 'number') parts.push(`${Math.round(d.ms)} ms`);
      return parts.join(' · ');
    }
    case 'security':
      return typeof d.score === 'number' ? `${d.score}/100` : '';
    case 'content':
      if (isCourtCategory(category)) {
        if (d.verifiable === false) return t('steps.unverifiable');
        if (typeof d.found === 'number') {
          const total = typeof d.total === 'number' ? d.total : COURT_SERVICE_PATTERNS.length;
          return `${d.found}/${total}`;
        }
        return '';
      }
      return [d.title ? 'Title' : null, d.description ? 'Meta' : null, d.lang ? 'Lang' : null, d.viewport ? 'Viewport' : null]
        .filter(Boolean)
        .join(' · ');
    case 'lighthouse': {
      const p = d.performance ?? '—';
      const a = d.accessibility ?? '—';
      const bp = d.bestPractices ?? '—';
      const seo = d.seo ?? '—';
      return `P ${p} · A ${a} · BP ${bp} · SEO ${seo}`;
    }
    case 'score':
      if (typeof d.total === 'number') {
        return d.grade ? `${d.total.toFixed(1)} · ${String(d.grade)}` : d.total.toFixed(1);
      }
      return t('grade.incomplete');
    case 'save':
      return d.ranked ? 'Ranked' : '';
    default:
      return '';
  }
}

export function AuditProgress({
  category,
  steps,
  isRunning,
  isComplete,
  cached = false,
  quota,
}: AuditProgressProps) {
  const { t } = useI18n();
  const [collapsed, setCollapsed] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  const hasRunning = AUDIT_STEP_ORDER.some((id) => steps[id]?.status === 'running');

  useEffect(() => {
    if (!hasRunning) return;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 120);
    return () => clearInterval(id);
  }, [hasRunning]);

  useEffect(() => {
    if (isRunning) setCollapsed(false);
  }, [isRunning]);

  const completedCount = AUDIT_STEP_ORDER.filter((id) => {
    const s = steps[id]?.status;
    return s === 'done' || s === 'failed' || s === 'skipped';
  }).length;
  const progressPct = isComplete
    ? 100
    : Math.max(4, Math.round(((completedCount + (hasRunning ? 0.5 : 0)) / AUDIT_STEP_ORDER.length) * 100));

  const telemetryTick = Math.floor(now / 2600) % 3;
  const getTelemetrySubtitle = (stepId: AuditStepId): string | null => {
    if (steps[stepId]?.status !== 'running') return null;
    if (stepId === 'content' && isCourtCategory(category)) {
      const keys = ['steps.telemetry.content1', 'steps.telemetry.content2', 'steps.telemetry.content3'] as const;
      return t(keys[telemetryTick]);
    }
    if (stepId === 'lighthouse') {
      const keys = ['steps.telemetry.lh1', 'steps.telemetry.lh2', 'steps.telemetry.lh3'] as const;
      return t(keys[telemetryTick]);
    }
    return null;
  };

  return (
    <section
      aria-label={t('steps.title')}
      aria-live="polite"
      className="print:hidden juru-card mx-auto mt-6 max-w-[720px] overflow-hidden"
    >
      <div className="audit-top-progress" aria-hidden="true">
        <div className="audit-top-progress-bar" style={{ width: `${progressPct}%` }} />
      </div>

      <div className="flex items-center justify-between gap-3 border-b border-[var(--border)] px-5 py-3.5">
        <div className="flex items-center gap-1.5">
          <span className="text-[13px] font-semibold text-[var(--text)]">
            {t('steps.title')}
          </span>
          {cached && (
            <InfoTip label="Cache">{t('steps.cachedInfo')}</InfoTip>
          )}
        </div>

        {isComplete && !isRunning && (
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-expanded={!collapsed}
            className="inline-flex items-center gap-1 text-xs font-medium text-[var(--text-2)] hover:text-[var(--text)] cursor-pointer"
          >
            <span>{collapsed ? t('common.all') : t('common.close')}</span>
            <ChevronDown
              className={`h-3.5 w-3.5 transition-transform ${collapsed ? '' : 'rotate-180'}`}
              aria-hidden="true"
            />
          </button>
        )}
      </div>

      {!collapsed && (
        <div className="p-5">
          {isComplete && !isRunning && (
            <div className="mb-5 flex flex-col items-center justify-center py-2 text-center">
              <div className="relative inline-flex items-center justify-center">
                {Array.from({ length: 8 }).map((_, idx) => (
                  <span
                    key={idx}
                    className="completion-ray"
                    style={{ '--ray-angle': `${idx * 45}deg` } as React.CSSProperties}
                    aria-hidden="true"
                  />
                ))}
                <span className="completion-badge" aria-hidden="true">
                  <Check className="h-7 w-7" strokeWidth={2.5} />
                </span>
              </div>
              <span className="mt-3 text-sm font-semibold text-[var(--text)]">
                {t('steps.doneBadge')}
              </span>
              {quota?.servedFromLastResult && (
                <span className="mt-1.5 inline-flex items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--text-2)]">
                  <span>{t('quota.limitReachedBadge', { limit: quota.limit })}</span>
                  <InfoTip label="Quota">
                    {t('quota.info', { limit: quota.limit, tz: quota.timeZone })}
                  </InfoTip>
                </span>
              )}
            </div>
          )}

          <ol className="space-y-2.5">
            {AUDIT_STEP_ORDER.map((stepId) => {
              const state = steps[stepId] ?? { status: 'pending' };
              const label =
                stepId === 'content'
                  ? isCourtCategory(category)
                    ? t('steps.content.court.label')
                    : t('steps.content.umum.label')
                  : t(`steps.${stepId}.label` as Parameters<typeof t>[0]);
              const info = t(`steps.${stepId}.info` as Parameters<typeof t>[0]);
              const resultText = formatStepResult(stepId, state, category, t);
              const telemetrySubtitle = getTelemetrySubtitle(stepId);
              const elapsedSec =
                state.status === 'running' && state.startedAt
                  ? ((Math.max(0, now - state.startedAt)) / 1000).toFixed(1)
                  : null;

              return (
                <li
                  key={stepId}
                  data-step={stepId}
                  data-status={state.status}
                  className="flex items-center justify-between gap-3 rounded-lg px-2 py-1.5 text-[13px]"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex min-w-0 items-center gap-3">
                      {state.status === 'done' ? (
                        <span className="step-done-badge shrink-0" aria-hidden="true">
                          <Check className="h-3 w-3" strokeWidth={3} />
                        </span>
                      ) : state.status === 'running' ? (
                        <span className="step-spinner shrink-0" aria-hidden="true" />
                      ) : state.status === 'failed' ? (
                        <span
                          className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--avg-soft)] text-[var(--avg)]"
                          aria-hidden="true"
                        >
                          <AlertTriangle className="h-3 w-3" />
                        </span>
                      ) : state.status === 'skipped' ? (
                        <span
                          className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--surface-2)] text-[var(--text-3)]"
                          aria-hidden="true"
                        >
                          <Minus className="h-3 w-3" />
                        </span>
                      ) : (
                        <span
                          className="inline-block h-5 w-5 shrink-0 rounded-full border border-[var(--border-strong)]"
                          aria-hidden="true"
                        />
                      )}

                      <span
                        className={`truncate font-medium ${
                          state.status === 'running'
                            ? 'step-shimmer'
                            : state.status === 'pending'
                              ? 'text-[var(--text-3)]'
                              : 'text-[var(--text)]'
                        }`}
                      >
                        {label}
                      </span>
                      <InfoTip label={label}>{info}</InfoTip>
                    </div>
                    {telemetrySubtitle && (
                      <div className="pl-8 pt-0.5 text-[11px] text-[var(--text-3)]">
                        {telemetrySubtitle}
                      </div>
                    )}
                  </div>

                  <div className="shrink-0 font-mono text-xs tabular-nums text-[var(--text-2)]">
                    {elapsedSec !== null
                      ? t('steps.elapsed', { sec: elapsedSec })
                      : resultText}
                  </div>
                </li>
              );
            })}
          </ol>
        </div>
      )}
    </section>
  );
}
