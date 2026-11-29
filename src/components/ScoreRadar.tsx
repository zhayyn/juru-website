import { useId, useState } from 'react';
import { useI18n, type TranslationKey } from '../i18n';
import type { ScorePillar } from '../types/audit';

interface ScoreRadarProps {
  pillars: ScorePillar[];
  comparePillars?: ScorePillar[];
  primaryLabel?: string;
  compareLabel?: string;
}

const CX = 150;
const CY = 135;
const R = 86;

function polar(angleRad: number, ratio: number): [number, number] {
  const x = CX + R * ratio * Math.cos(angleRad);
  const y = CY + R * ratio * Math.sin(angleRad);
  return [Number(x.toFixed(1)), Number(y.toFixed(1))];
}

function polygonPoints(values: Array<number | null>, count: number): string {
  return Array.from({ length: count })
    .map((_, idx) => {
      const angle = -Math.PI / 2 + (idx * 2 * Math.PI) / count;
      const ratio = values[idx] === null ? 0 : Math.max(0, Math.min(100, values[idx]!)) / 100;
      const [x, y] = polar(angle, ratio);
      return `${x},${y}`;
    })
    .join(' ');
}

export function ScoreRadar({
  pillars,
  comparePillars,
  primaryLabel,
  compareLabel,
}: ScoreRadarProps) {
  const { t, fmtNumber } = useI18n();
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const gradId = useId();
  const priFillId = `${gradId}-pri`;
  const cmpFillId = `${gradId}-cmp`;

  if (pillars.length < 3) return null;

  const count = pillars.length;
  const primaryValues = pillars.map((p) => p.score);
  const compareValues = comparePillars
    ? pillars.map((p) => comparePillars.find((cp) => cp.id === p.id)?.score ?? null)
    : null;

  const gridLevels = [0.25, 0.5, 0.75, 1];

  return (
    <div className="flex flex-col items-center">
      <svg
        viewBox="-42 -4 384 282"
        className="w-full max-w-[320px] select-none"
        role="img"
        aria-label={t('report.radarHeading')}
      >
        <defs>
          <linearGradient id={priFillId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="var(--good)" stopOpacity="0.26" />
            <stop offset="100%" stopColor="var(--accent-2)" stopOpacity="0.06" />
          </linearGradient>
          <linearGradient id={cmpFillId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="var(--accent-compare)" stopOpacity="0.22" />
            <stop offset="100%" stopColor="var(--avg-2)" stopOpacity="0.05" />
          </linearGradient>
        </defs>
        {/* Grid rings */}
        {gridLevels.map((lvl) => (
          <polygon
            key={lvl}
            points={Array.from({ length: count })
              .map((_, i) => {
                const a = -Math.PI / 2 + (i * 2 * Math.PI) / count;
                return polar(a, lvl).join(',');
              })
              .join(' ')}
            fill="none"
            stroke="var(--border)"
            strokeWidth={lvl === 1 ? 1.2 : 0.8}
          />
        ))}

        {/* Axis lines & labels */}
        {pillars.map((pillar, idx) => {
          const angle = -Math.PI / 2 + (idx * 2 * Math.PI) / count;
          const [ex, ey] = polar(angle, 1);
          const [lx, ly] = polar(angle, 1.24);
          const anchor =
            Math.abs(Math.cos(angle)) < 0.2 ? 'middle' : Math.cos(angle) > 0 ? 'start' : 'end';
          const shortName = t(`pillar.${pillar.id}.name` as TranslationKey);
          const parts = shortName.length > 13 ? shortName.split(' ') : [shortName];
          const mid = Math.ceil(parts.length / 2);
          const line1 = parts.length > 1 ? parts.slice(0, mid).join(' ') : shortName;
          const line2 = parts.length > 1 ? parts.slice(mid).join(' ') : '';

          return (
            <g key={pillar.id}>
              <line x1={CX} y1={CY} x2={ex} y2={ey} stroke="var(--border)" strokeWidth="0.8" />
              <text
                x={lx}
                y={ly}
                textAnchor={anchor}
                dominantBaseline="central"
                fontSize="10.5"
                fontWeight={hoveredIdx === idx ? '600' : '500'}
                fill={hoveredIdx === idx ? 'var(--text)' : 'var(--text-2)'}
              >
                {line2 ? (
                  <>
                    <tspan x={lx} dy="-0.55em">{line1}</tspan>
                    <tspan x={lx} dy="1.15em">{line2}</tspan>
                  </>
                ) : (
                  shortName
                )}
              </text>
            </g>
          );
        })}

        {/* Compare polygon */}
        {compareValues && (
          <polygon
            key={`cmp-${compareValues.join('-')}`}
            points={polygonPoints(compareValues, count)}
            fill={`url(#${cmpFillId})`}
            stroke="var(--accent-compare)"
            strokeWidth="1.8"
            strokeDasharray="4 3"
            className="radar-bloom"
          />
        )}

        {/* Primary polygon */}
        <polygon
          key={`pri-${primaryValues.join('-')}`}
          points={polygonPoints(primaryValues, count)}
          fill={`url(#${priFillId})`}
          stroke="var(--good)"
          strokeWidth="2"
          className="radar-bloom"
          style={{ filter: 'drop-shadow(0 4px 10px color-mix(in srgb, var(--good) 24%, transparent))' }}
        />

        {/* Interactive vertices */}
        {pillars.map((pillar, idx) => {
          const angle = -Math.PI / 2 + (idx * 2 * Math.PI) / count;
          const val = pillar.score;
          const ratio = val === null ? 0 : Math.max(0, Math.min(100, val)) / 100;
          const [vx, vy] = polar(angle, ratio);
          return (
            <circle
              key={`dot-${pillar.id}`}
              cx={vx}
              cy={vy}
              r={hoveredIdx === idx ? 5.5 : 3.5}
              fill={val === null ? 'var(--text-3)' : 'var(--good)'}
              stroke="var(--surface)"
              strokeWidth="1.5"
              style={{ transition: 'r 150ms ease' }}
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
            />
          );
        })}
      </svg>

      {(primaryLabel || compareLabel || hoveredIdx !== null) && (
        <div className="mt-1 flex flex-wrap items-center justify-center gap-3 text-[11px] text-[var(--text-2)]">
          {primaryLabel && (
            <span className="inline-flex items-center gap-1.5 font-medium">
              <span className="h-2 w-2 rounded-full bg-[var(--good)]" aria-hidden="true" />
              <span>{primaryLabel}</span>
            </span>
          )}
          {compareLabel && (
            <span className="inline-flex items-center gap-1.5 font-medium">
              <span className="h-2 w-2 rounded-full bg-[var(--accent-compare)]" aria-hidden="true" />
              <span>{compareLabel}</span>
            </span>
          )}
          {hoveredIdx !== null && (
            <span className="font-mono font-semibold text-[var(--text)] tabular-nums">
              {t(`pillar.${pillars[hoveredIdx].id}.name` as TranslationKey)}:{' '}
              {pillars[hoveredIdx].score === null
                ? '—'
                : fmtNumber(pillars[hoveredIdx].score!, 1)}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
