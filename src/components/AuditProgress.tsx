import { useEffect, useId, useState } from 'react';
import { AlertTriangle, Check, ChevronDown, Minus } from 'lucide-react';
import { useI18n } from '../i18n';
import { COURT_SERVICE_PATTERNS, isCourtCategory } from '../scoring/juruScore';
import type { AuditCategory, AuditStepId, DailyQuotaStatus } from '../types/audit';
import { InfoTip } from './InfoTip';

export type StepPhaseStatus = 'pending' | 'running' | 'done' | 'skipped' | 'failed';

export interface StepState {
  status: StepPhaseStatus;
  progress?: number;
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

const STEP_MILESTONE_PCT: Record<AuditStepId, number> = {
  resolve: 12,
  fetch: 28,
  security: 40,
  content: 56,
  lighthouse: 90,
  score: 96,
  save: 100,
};

interface AuditProgressProps {
  category: AuditCategory;
  steps: Record<AuditStepId, StepState>;
  isRunning: boolean;
  isComplete: boolean;
  progress?: number;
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
      if (typeof d.waf === 'string' && d.waf) parts.push(d.waf);
      return parts.join(' · ');
    }
    case 'security':
      return typeof d.score === 'number' ? `${d.score}/100` : '';
    case 'content':
      if (isCourtCategory(category)) {
        if (d.wafBlocked) return 'WAF Shield';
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
  progress,
  cached = false,
  quota,
}: AuditProgressProps) {
  const { t } = useI18n();
  const gaugeGradId = useId();
  const [collapsed, setCollapsed] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [creepOffset, setCreepOffset] = useState(0);

  const runningStep = AUDIT_STEP_ORDER.find((id) => steps[id]?.status === 'running');
  const hasRunning = Boolean(runningStep);

  useEffect(() => {
    if (!hasRunning) {
      setCreepOffset(0);
      return;
    }
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 120);
    return () => clearInterval(id);
  }, [hasRunning]);

  useEffect(() => {
    if (isRunning) setCollapsed(false);
  }, [isRunning]);

  const completedMilestonePct = AUDIT_STEP_ORDER.reduce((max, id) => {
    const s = steps[id]?.status;
    if (s === 'done' || s === 'failed' || s === 'skipped') {
      return Math.max(max, steps[id]?.progress ?? STEP_MILESTONE_PCT[id]);
    }
    if (s === 'running' && typeof steps[id]?.progress === 'number') {
      return Math.max(max, steps[id].progress!);
    }
    return max;
  }, 0);

  const authoritativePct = isComplete
    ? 100
    : typeof progress === 'number' && progress > 0
      ? Math.max(progress, completedMilestonePct)
      : completedMilestonePct;

  useEffect(() => {
    setCreepOffset(0);
  }, [authoritativePct]);

  useEffect(() => {
    if (!isRunning || isComplete) return;
    const cap = runningStep === 'lighthouse' ? Math.max(0, 88 - authoritativePct) : 6;
    if (cap <= 0) return;
    const timer = setInterval(() => {
      setCreepOffset((prev) => Math.min(cap, prev + 0.6));
    }, 350);
    return () => clearInterval(timer);
  }, [isRunning, isComplete, runningStep, authoritativePct]);

  const displayPct = isComplete
    ? 100
    : Math.max(5, Math.min(99, Math.round(authoritativePct + creepOffset)));

  const telemetryTick = Math.floor(now / 2400) % 3;
  const getTelemetrySubtitle = (stepId: AuditStepId): string | null => {
    if (steps[stepId]?.status !== 'running') return null;
    if (stepId === 'content' && isCourtCategory(category)) {
      const keys = ['steps.telemetry.content1', 'steps.telemetry.content2', 'steps.telemetry.content3'] as const;
      return t(keys[telemetryTick]);
    }
    if (stepId === 'lighthouse') {
      const completedDev = steps[stepId]?.data?.completedDevices;
      if (completedDev === 1) {
        return `${t('device.combinedLabel')} (1/2)…`;
      }
      const keys = ['steps.telemetry.lh1', 'steps.telemetry.lh2', 'steps.telemetry.lh3'] as const;
      return t(keys[telemetryTick]);
    }
    return null;
  };

  const activeHeadline = runningStep
    ? runningStep === 'content'
      ? isCourtCategory(category)
        ? t('steps.content.court.label')
        : t('steps.content.umum.label')
      : t(`steps.${runningStep}.label` as Parameters<typeof t>[0])
    : isComplete
      ? t('steps.doneBadge')
      : t('steps.title');

  const gaugeRadius = 40;
  const gaugeCirc = 2 * Math.PI * gaugeRadius;
  const gaugeDashOffset = gaugeCirc - (displayPct / 100) * gaugeCirc;

  return (
    <section
      aria-label={t('steps.title')}
      aria-live="polite"
      className="print:hidden juru-card mx-auto mt-6 max-w-[720px] overflow-hidden"
    >
      <div className="audit-top-progress" aria-hidden="true">
        <div className="audit-top-progress-bar" style={{ width: `${displayPct}%` }} />
      </div>

      <div className="flex items-center justify-between gap-3 border-b border-[var(--border)] px-5 py-3.5">
        <div className="flex items-center gap-2">
          <span className="text-[13px] font-semibold text-[var(--text)]">
            {t('steps.title')}
          </span>
          <span className="rounded-full bg-[var(--good-soft)] px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-[var(--good)]">
            {displayPct}%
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
          {isRunning && !isComplete && (
            <div className="mb-5 flex flex-col items-center justify-center py-2 text-center">
              <div
                className="juru-dial-3d relative inline-flex h-[112px] w-[112px] items-center justify-center"
                role="progressbar"
                aria-label={t('report.liveProgressLabel')}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={displayPct}
              >
                <svg
                  width={106}
                  height={106}
                  viewBox="0 0 106 106"
                  className="-rotate-90"
                  aria-hidden="true"
                >
                  <defs>
                    <linearGradient id={gaugeGradId} x1="0%" y1="0%" x2="100%" y2="100%">
                      <stop offset="0%" stopColor="var(--accent-2)" />
                      <stop offset="55%" stopColor="var(--good)" />
                      <stop offset="100%" stopColor="var(--good-2)" />
                    </linearGradient>
                  </defs>
                  {/* Outer rotating orbital track */}
                  <circle
                    cx={53}
                    cy={53}
                    r={48}
                    fill="none"
                    stroke="var(--accent)"
                    strokeWidth={1.25}
                    strokeOpacity={0.35}
                    strokeDasharray="10 8 3 8"
                    className="orbital-ring-cw"
                  />
                  {/* Inner counter-rotating orbital arc */}
                  <circle
                    cx={53}
                    cy={53}
                    r={33}
                    fill="none"
                    stroke="var(--accent-2)"
                    strokeWidth={1}
                    strokeOpacity={0.28}
                    strokeDasharray="6 10"
                    className="orbital-ring-ccw"
                  />
                  {/* Track circle */}
                  <circle
                    cx={53}
                    cy={53}
                    r={gaugeRadius}
                    fill="none"
                    stroke="var(--surface-2)"
                    strokeWidth={6}
                  />
                  {/* Real progress arc */}
                  <circle
                    cx={53}
                    cy={53}
                    r={gaugeRadius}
                    fill="none"
                    stroke={`url(#${gaugeGradId})`}
                    strokeWidth={6}
                    strokeLinecap="round"
                    strokeDasharray={gaugeCirc}
                    strokeDashoffset={gaugeDashOffset}
                    style={{
                      transition: 'stroke-dashoffset 280ms cubic-bezier(0.22, 1, 0.36, 1)',
                      filter: 'drop-shadow(0 0 6px color-mix(in srgb, var(--good) 45%, transparent))',
                    }}
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                  <span className="font-mono text-2xl font-semibold tracking-tight tabular-nums text-[var(--text)]">
                    {displayPct}%
                  </span>
                </div>
              </div>
              <span className="mt-2.5 text-xs font-semibold text-[var(--text)]">
                {activeHeadline}
              </span>
              {runningStep && getTelemetrySubtitle(runningStep) && (
                <span className="mt-0.5 text-[11px] text-[var(--text-3)]">
                  {getTelemetrySubtitle(runningStep)}
                </span>
              )}
            </div>
          )}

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
