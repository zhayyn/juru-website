import { randomUUID } from 'node:crypto';
import { evaluateAutomaticChecklist, extractPageLinks } from './checklist.ts';
import { computeScorecard, isCourtCategory } from '../src/scoring/juruScore.ts';
import type {
  AuditCategory,
  AuditReport,
  AuditStrategy,
  ContentVerificationResult,
  DeepDiagnostics,
  DualDeviceScores,
  PageSpeedMetrics,
  TechnicalSignals,
} from '../src/types/audit.ts';
import { calculateGrade, normalizeDomain } from '../src/utils/auditLogic.ts';
import { matchesPageSpeedTarget, missingPageSpeed } from './pageSpeed.ts';

interface MeasuredInput {
  url: string;
  html?: string;
  category: AuditCategory;
  strategy: AuditStrategy;
  pageSpeed: PageSpeedMetrics;
  technicalSignals: TechnicalSignals;
  deepDiagnostics?: DeepDiagnostics;
  verifiedContent?: Record<string, ContentVerificationResult> | null;
  deviceScores?: DualDeviceScores;
}

/** Ranking juru-score-v2 excludes AI and unverified content judgments. */
export function buildMeasuredReport(input: MeasuredInput): AuditReport {
  const signals = input.technicalSignals;
  const ps = ['pagespeed', 'lighthouse_local'].includes(input.pageSpeed.source) && !matchesPageSpeedTarget(input.url, input.pageSpeed)
    ? missingPageSpeed('Identitas halaman PageSpeed berbeda atau tidak lengkap; skor tidak digunakan.')
    : input.pageSpeed;
  const isCourt = isCourtCategory(input.category);
  const extracted = isCourt ? extractPageLinks(input.html, input.url) : { links: [], reliable: false };
  const scorecard = computeScorecard({
    category: input.category,
    pageSpeed: ps,
    signals,
    pageUrl: input.url,
    links: isCourt ? (extracted.reliable ? extracted.links : null) : null,
    verifiedContent: isCourt ? input.verifiedContent : undefined,
    deepDiagnostics: input.deepDiagnostics,
  });
  const totalScore = scorecard.total;
  const statusOkOrWaf =
    (signals.statusCode !== null && signals.statusCode >= 200 && signals.statusCode < 300) ||
    Boolean(signals.wafProtection?.detected);
  const rankingEligible =
    scorecard.complete &&
    ps.source === 'pagespeed' &&
    (input.strategy === 'COMBINED' || input.strategy === 'MOBILE') &&
    new URL(input.url).pathname === '/' &&
    statusOkOrWaf;
  const renderTimeMs =
    ps.lcpMs ?? ps.fcpMs ?? signals.responseTimeMs ?? null;
  const auditedAt = new Date().toISOString();
  const checklist = evaluateAutomaticChecklist({ ...input, pageSpeed: ps, checkedAt: auditedAt });
  return {
    url: input.url,
    category: input.category,
    strategy: input.strategy,
    technicalSignals: signals,
    pageSpeed: ps,
    id: randomUUID(),
    domain: normalizeDomain(input.url),
    siteName: signals.title || normalizeDomain(input.url),
    auditedAt,
    totalScore,
    grade: totalScore === null ? 'Belum lengkap' : calculateGrade(totalScore),
    methodology: ps.source === 'lighthouse_local' ? 'juru-score-v2-local' : 'juru-score-v2',
    rankingEligible,
    measurementCoverage: scorecard.coverage,
    rankingReason: ps.source === 'lighthouse_local'
      ? 'Pengukuran Lighthouse lokal; tidak dibandingkan atau disimpan ke peringkat online'
      : rankingEligible
        ? scorecard.normalizedByWaf
          ? 'Skor juru-score-v2 lengkap dengan penyesuaian bobot WAF pada beranda; memenuhi syarat peringkat bulanan.'
          : 'Skor juru-score-v2 lengkap (Ponsel & Komputer) pada beranda; memenuhi syarat peringkat bulanan.'
        : 'Ranking memerlukan pengukuran beranda lengkap dari PageSpeed; laporan ini tidak masuk ranking.',
    ...checklist,
    scorecard,
    ...(input.deepDiagnostics ? { deepDiagnostics: input.deepDiagnostics } : {}),
    ...(input.deviceScores ? { deviceScores: input.deviceScores } : {}),
    renderTimeMs,
    findings: [],
    groundingSources: [{ title: 'Halaman yang diambil server', uri: input.url }],
    executiveSummary: 'Pemeriksaan teknis satu halaman; bukan audit kepatuhan resmi atau sertifikasi keamanan. Kelengkapan informasi dan aksesibilitas manual masih perlu diverifikasi.',
    aiStatus: 'Tidak digunakan',
    cloudSynced: false,
  };
}
