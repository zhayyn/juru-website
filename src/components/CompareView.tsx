import { X } from 'lucide-react';
import { useI18n, type TranslationKey } from '../i18n';
import type { AuditReport } from '../types/audit';
import { decodeHtmlEntities } from '../utils/auditLogic';
import { InfoTip } from './InfoTip';
import { ScoreRadar } from './ScoreRadar';
import { ScoreRing } from './ScoreRing';
import { Tilt3DCard } from './Tilt3DCard';

interface CompareViewProps {
  reportA: AuditReport;
  reportB: AuditReport;
  onClose: () => void;
}

export function CompareView({ reportA, reportB, onClose }: CompareViewProps) {
  const { t, fmtNumber } = useI18n();

  const pillarsA = reportA.scorecard?.pillars ?? [];
  const pillarsB = reportB.scorecard?.pillars ?? [];
  const scoreA = reportA.totalScore;
  const scoreB = reportB.totalScore;
  const diff = scoreA !== null && scoreB !== null ? Number((scoreA - scoreB).toFixed(1)) : null;

  const rows = [
    { label: 'LCP', a: reportA.pageSpeed.lcp, b: reportB.pageSpeed.lcp },
    { label: 'CLS', a: reportA.pageSpeed.cls, b: reportB.pageSpeed.cls },
    { label: 'TBT', a: reportA.pageSpeed.tbt, b: reportB.pageSpeed.tbt },
    { label: 'FCP', a: reportA.pageSpeed.fcp, b: reportB.pageSpeed.fcp },
    {
      label: t('report.deep.tls'),
      a: reportA.deepDiagnostics?.tls
        ? reportA.deepDiagnostics.tls.authorized
          ? `${reportA.deepDiagnostics.tls.protocol || 'TLS'} ✓`
          : 'Invalid'
        : '—',
      b: reportB.deepDiagnostics?.tls
        ? reportB.deepDiagnostics.tls.authorized
          ? `${reportB.deepDiagnostics.tls.protocol || 'TLS'} ✓`
          : 'Invalid'
        : '—',
    },
    {
      label: t('report.deep.robots'),
      a: reportA.deepDiagnostics ? (reportA.deepDiagnostics.robots.present ? '200 ✓' : '—') : '—',
      b: reportB.deepDiagnostics ? (reportB.deepDiagnostics.robots.present ? '200 ✓' : '—') : '—',
    },
    {
      label: t('report.deep.sitemap'),
      a: reportA.deepDiagnostics ? (reportA.deepDiagnostics.sitemap.present ? '200 ✓' : '—') : '—',
      b: reportB.deepDiagnostics ? (reportB.deepDiagnostics.sitemap.present ? '200 ✓' : '—') : '—',
    },
  ];

  return (
    <section
      aria-labelledby="compare-heading"
      className="report-reveal space-y-6"
    >
      <div className="juru-card p-6 sm:p-8 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] pb-4">
          <div className="flex min-w-0 items-center gap-1.5">
            <h2 id="compare-heading" className="text-xl font-semibold text-[var(--text)]">
              {t('compare.heading')}
            </h2>
            <InfoTip label={t('compare.heading')}>{t('compare.info')}</InfoTip>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface-2)] px-3 text-xs font-medium text-[var(--text)] hover:border-[var(--border-strong)] cursor-pointer"
          >
            <X className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{t('compare.close')}</span>
          </button>
        </div>

        {/* Dual ScoreRings + Overlay Radar */}
        <div className="grid grid-cols-1 items-center gap-6 lg:grid-cols-3">
          <Tilt3DCard intensity={2.6} className="flex flex-col items-center gap-3 p-5 text-center bg-[var(--surface-2)]/35">
            <span className="font-mono text-xs font-semibold text-[var(--good)]">
              {reportA.domain}
            </span>
            <p className="text-sm font-semibold text-[var(--text)] line-clamp-1">
              {decodeHtmlEntities(reportA.siteName)}
            </p>
            <ScoreRing score={scoreA} />
            {diff !== null && diff > 0 && (
              <span className="rounded-full bg-[var(--good-soft)] px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[var(--good)]">
                {t('compare.winner', { delta: `+${fmtNumber(diff, 1)}` })}
              </span>
            )}
          </Tilt3DCard>

          <div className="flex flex-col items-center justify-center py-2">
            <ScoreRadar
              pillars={pillarsA}
              comparePillars={pillarsB}
              primaryLabel={reportA.domain}
              compareLabel={reportB.domain}
            />
          </div>

          <Tilt3DCard intensity={2.6} className="flex flex-col items-center gap-3 p-5 text-center bg-[var(--surface-2)]/35">
            <span className="font-mono text-xs font-semibold text-[var(--accent-compare)]">
              {reportB.domain}
            </span>
            <p className="text-sm font-semibold text-[var(--text)] line-clamp-1">
              {decodeHtmlEntities(reportB.siteName)}
            </p>
            <ScoreRing score={scoreB} />
            {diff !== null && diff < 0 && (
              <span className="rounded-full bg-[var(--good-soft)] px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[var(--good)]">
                {t('compare.winner', { delta: `+${fmtNumber(Math.abs(diff), 1)}` })}
              </span>
            )}
            {diff === 0 && (
              <span className="rounded-full bg-[var(--surface-2)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--text-2)]">
                {t('compare.tie')}
              </span>
            )}
          </Tilt3DCard>
        </div>

        {/* Pillar Comparison Bars */}
        {pillarsA.length > 0 && (
          <div className="space-y-3">
            <h3 className="text-sm font-semibold text-[var(--text)]">
              {t('compare.pillarComparison')}
            </h3>
            <div className="divide-y divide-[var(--border)] rounded-xl border border-[var(--border)]">
              {pillarsA.map((pA) => {
                const pB = pillarsB.find((item) => item.id === pA.id);
                const sA = pA.score;
                const sB = pB?.score ?? null;
                return (
                  <div
                    key={pA.id}
                    className="grid grid-cols-1 gap-2 px-4 py-3 sm:grid-cols-12 sm:items-center"
                  >
                    <div className="text-xs font-medium text-[var(--text)] sm:col-span-4">
                      {t(`pillar.${pA.id}.name` as TranslationKey)}
                    </div>
                    <div className="flex items-center gap-2 sm:col-span-4">
                      <span className="w-11 font-mono text-xs font-semibold tabular-nums text-[var(--text)]">
                        {sA === null ? '—' : fmtNumber(sA, 1)}
                      </span>
                      <div className="h-2 flex-1 overflow-hidden rounded-full bg-[var(--surface-2)]">
                        <div
                          className="h-full rounded-full bg-[var(--good)]"
                          style={{ width: `${sA ?? 0}%` }}
                        />
                      </div>
                    </div>
                    <div className="flex items-center gap-2 sm:col-span-4">
                      <span className="w-11 font-mono text-xs font-semibold tabular-nums text-[var(--text)]">
                        {sB === null ? '—' : fmtNumber(sB, 1)}
                      </span>
                      <div className="h-2 flex-1 overflow-hidden rounded-full bg-[var(--surface-2)]">
                        <div
                          className="h-full rounded-full bg-[var(--accent-compare)]"
                          style={{ width: `${sB ?? 0}%` }}
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Vitals & Infrastructure Matrix */}
        <div className="space-y-3">
          <h3 className="text-sm font-semibold text-[var(--text)]">
            {t('compare.vitalsComparison')}
          </h3>
          <div className="overflow-x-auto rounded-xl border border-[var(--border)]">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="border-b border-[var(--border)] bg-[var(--surface-2)]/60 text-[var(--text-2)]">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Metrik</th>
                  <th className="px-4 py-2.5 font-mono font-semibold text-[var(--good)]">
                    {reportA.domain}
                  </th>
                  <th className="px-4 py-2.5 font-mono font-semibold text-[var(--accent-compare)]">
                    {reportB.domain}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {rows.map((row) => (
                  <tr key={row.label}>
                    <td className="px-4 py-2.5 font-medium text-[var(--text)]">{row.label}</td>
                    <td className="px-4 py-2.5 font-mono tabular-nums text-[var(--text-2)]">
                      {row.a}
                    </td>
                    <td className="px-4 py-2.5 font-mono tabular-nums text-[var(--text-2)]">
                      {row.b}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </section>
  );
}
