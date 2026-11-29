import { useEffect, useId, useState } from 'react';
import { useI18n } from '../i18n';
import { gradeLetter, scoreTone } from '../scoring/juruScore';

interface ScoreRingProps {
  score: number | null;
}

const SIZE = 168;
const STROKE = 8;
const RADIUS = (SIZE - STROKE) / 2;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

export function ScoreRing({ score }: ScoreRingProps) {
  const { t, fmtNumber } = useI18n();
  const gradId = useId();
  const [animatedValue, setAnimatedValue] = useState<number>(() => score ?? 0);

  useEffect(() => {
    if (score === null) {
      setAnimatedValue(0);
      return;
    }
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced || typeof window === 'undefined') {
      setAnimatedValue(score);
      return;
    }

    let rafId = 0;
    const duration = 900;
    const start = performance.now();
    setAnimatedValue(0);

    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      setAnimatedValue(score * eased);
      if (progress < 1) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        setAnimatedValue(score);
      }
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [score]);

  const tone = scoreTone(score);
  const strokeColor =
    tone === 'good'
      ? 'var(--good)'
      : tone === 'average'
        ? 'var(--avg)'
        : tone === 'poor'
          ? 'var(--poor)'
          : 'var(--border-strong)';

  const grade = gradeLetter(score);
  const dashOffset =
    score === null
      ? CIRCUMFERENCE
      : CIRCUMFERENCE - (Math.max(0, Math.min(100, animatedValue)) / 100) * CIRCUMFERENCE;

  const gradGoodId = `${gradId}-good`;
  const gradAvgId = `${gradId}-avg`;
  const gradPoorId = `${gradId}-poor`;
  const strokeGradient =
    tone === 'good'
      ? `url(#${gradGoodId})`
      : tone === 'average'
        ? `url(#${gradAvgId})`
        : tone === 'poor'
          ? `url(#${gradPoorId})`
          : strokeColor;
  const ringGlow =
    tone === 'good'
      ? 'drop-shadow(0 0 8px color-mix(in srgb, var(--good) 45%, transparent))'
      : tone === 'average'
        ? 'drop-shadow(0 0 7px color-mix(in srgb, var(--avg) 40%, transparent))'
        : tone === 'poor'
          ? 'drop-shadow(0 0 7px color-mix(in srgb, var(--poor) 40%, transparent))'
          : 'none';

  return (
    <div className="juru-dial-3d relative inline-flex h-[176px] w-[176px] shrink-0 items-center justify-center">
      {score !== null && score >= 90 && (
        <span className="score-halo-excellent" aria-hidden="true" />
      )}
      <svg
        width={SIZE}
        height={SIZE}
        viewBox={`0 0 ${SIZE} ${SIZE}`}
        className="relative -rotate-90"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={gradGoodId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="var(--good)" />
            <stop offset="100%" stopColor="var(--good-2)" />
          </linearGradient>
          <linearGradient id={gradAvgId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="var(--avg)" />
            <stop offset="100%" stopColor="var(--avg-2)" />
          </linearGradient>
          <linearGradient id={gradPoorId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="var(--poor)" />
            <stop offset="100%" stopColor="var(--poor-2)" />
          </linearGradient>
        </defs>
        <circle
          cx={SIZE / 2}
          cy={SIZE / 2}
          r={RADIUS}
          fill="none"
          stroke="var(--surface-2)"
          strokeWidth={STROKE}
        />
        {score !== null && (
          <circle
            cx={SIZE / 2}
            cy={SIZE / 2}
            r={RADIUS}
            fill="none"
            stroke={strokeGradient}
            strokeWidth={STROKE}
            strokeLinecap="round"
            strokeDasharray={CIRCUMFERENCE}
            strokeDashoffset={dashOffset}
            style={{ filter: ringGlow }}
          />
        )}
      </svg>

      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span
          className="font-mono text-[38px] leading-none font-semibold tracking-[-0.04em] tabular-nums"
          style={{ color: score === null ? 'var(--text-3)' : 'var(--text)' }}
        >
          {score === null ? '—' : fmtNumber(animatedValue, 1)}
        </span>
        <span className="mt-1 font-mono text-[11px] text-[var(--text-3)] tabular-nums">
          / 100
        </span>
        <span
          className="mt-2 rounded-full px-2.5 py-0.5 text-[11px] font-semibold"
          style={{
            backgroundColor:
              tone === 'good'
                ? 'var(--good-soft)'
                : tone === 'average'
                  ? 'var(--avg-soft)'
                  : tone === 'poor'
                    ? 'var(--poor-soft)'
                    : 'var(--surface-2)',
            color:
              tone === 'good'
                ? 'var(--good)'
                : tone === 'average'
                  ? 'var(--avg)'
                  : tone === 'poor'
                    ? 'var(--poor)'
                    : 'var(--text-2)',
          }}
        >
          {grade ? `${grade} · ${t(`grade.${grade}`)}` : t('grade.incomplete')}
        </span>
      </div>
    </div>
  );
}
