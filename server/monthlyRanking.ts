import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { VALID_AUDIT_CATEGORIES, gradeLetter, roundScore } from '../src/scoring/juruScore.ts';
import type { AuditCategory, AuditReport, GradeLetter, PillarId, RankingPosition } from '../src/types/audit.ts';
import { formatDayKey } from './dailyQuotaStore.ts';

export interface MonthlyRankingEntry {
  rank: number;
  domain: string;
  siteName: string;
  score: number;
  grade: GradeLetter;
  days: number;
  delta: number | null;
  lastAuditedAt: string;
  pillars: Partial<Record<PillarId, number>>;
}

export type RankingFilterCategory = AuditCategory | 'all';

export interface MonthlyRankingResponse {
  month: string;
  category: RankingFilterCategory;
  months: string[];
  entries: MonthlyRankingEntry[];
  total: number;
}

export interface MonthlyRankingStore {
  record(report: AuditReport): { ranked: boolean };
  monthly(category?: RankingFilterCategory, month?: string, limit?: number): MonthlyRankingResponse;
  getDomainSummary(domain: string, category?: RankingFilterCategory, month?: string): { score: number; grade: GradeLetter; days: number } | null;
  getDomainRank(domain: string, month?: string): RankingPosition | null;
  listAuditedDomains(
    categories: AuditCategory[],
    month?: string,
  ): Array<{ domain: string; siteName: string; category: AuditCategory; score: number; grade: GradeLetter }>;
  currentMonth(): string;
  close(): void;
}

export interface MonthlyRankingOptions {
  now?: () => Date;
  timeZone?: string;
}

const DOMAIN_RE = /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

function previousMonth(month: string): string {
  const [yStr, mStr] = month.split('-');
  let year = Number(yStr);
  let m = Number(mStr) - 1;
  if (m < 1) {
    year -= 1;
    m = 12;
  }
  return `${String(year).padStart(4, '0')}-${String(m).padStart(2, '0')}`;
}

export function createMonthlyRankingStore(
  dbPath: string,
  options: MonthlyRankingOptions = {},
): MonthlyRankingStore {
  const now = options.now ?? (() => new Date());
  const timeZone = options.timeZone?.trim() || 'UTC';
  if (dbPath !== ':memory:') {
    mkdirSync(dirname(dbPath), { recursive: true, mode: 0o700 });
  }

  const db = new DatabaseSync(dbPath);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA busy_timeout = 2000;
    CREATE TABLE IF NOT EXISTS ranking_entries (
      domain TEXT NOT NULL,
      category TEXT NOT NULL,
      day TEXT NOT NULL,
      month TEXT NOT NULL,
      site_name TEXT NOT NULL,
      score REAL NOT NULL,
      grade TEXT NOT NULL,
      pillars TEXT NOT NULL,
      audited_at TEXT NOT NULL,
      PRIMARY KEY (domain, category, day)
    );
    CREATE INDEX IF NOT EXISTS idx_ranking_cat_month ON ranking_entries (category, month);
  `);

  const upsertStmt = db.prepare(`
    INSERT INTO ranking_entries (domain, category, day, month, site_name, score, grade, pillars, audited_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT (domain, category, day) DO UPDATE SET
      site_name = excluded.site_name,
      score = excluded.score,
      grade = excluded.grade,
      pillars = excluded.pillars,
      audited_at = excluded.audited_at
    WHERE excluded.audited_at >= ranking_entries.audited_at
  `);

  const monthlyStmt = db.prepare(`
    WITH latest AS (
      SELECT
        domain,
        site_name,
        pillars,
        ROW_NUMBER() OVER (PARTITION BY domain ORDER BY audited_at DESC, day DESC) AS rn
      FROM ranking_entries
      WHERE category = ? AND month = ?
    )
    SELECT
      agg.domain AS domain,
      agg.avg_score AS avg_score,
      agg.days AS days,
      agg.last_audited_at AS last_audited_at,
      l.site_name AS site_name,
      l.pillars AS pillars
    FROM (
      SELECT
        domain,
        AVG(score) AS avg_score,
        COUNT(*) AS days,
        MAX(audited_at) AS last_audited_at
      FROM ranking_entries
      WHERE category = ? AND month = ?
      GROUP BY domain
    ) agg
    JOIN latest l ON l.domain = agg.domain AND l.rn = 1
    ORDER BY ROUND(agg.avg_score, 1) DESC, agg.days DESC, agg.domain ASC
    LIMIT ?
  `);

  const prevAvgStmt = db.prepare(`
    SELECT domain, AVG(score) AS avg_score
    FROM ranking_entries
    WHERE category = ? AND month = ?
    GROUP BY domain
  `);

  const totalStmt = db.prepare(`
    SELECT COUNT(DISTINCT domain) AS total
    FROM ranking_entries
    WHERE category = ? AND month = ?
  `);

  const monthsStmt = db.prepare(`
    SELECT DISTINCT month
    FROM ranking_entries
    ORDER BY month DESC
    LIMIT 24
  `);

  const domainSummaryStmt = db.prepare(`
    SELECT AVG(score) AS avg_score, COUNT(*) AS days
    FROM ranking_entries
    WHERE domain = ? AND category = ? AND month = ?
  `);

  const monthlyAllStmt = db.prepare(`
    WITH daily_dedup AS (
      SELECT
        domain,
        day,
        site_name,
        score,
        pillars,
        audited_at,
        ROW_NUMBER() OVER (PARTITION BY domain, day ORDER BY audited_at DESC) AS rn_day
      FROM ranking_entries
      WHERE month = ?
    ),
    clean_daily AS (
      SELECT domain, day, site_name, score, pillars, audited_at
      FROM daily_dedup
      WHERE rn_day = 1
    ),
    latest AS (
      SELECT
        domain,
        site_name,
        pillars,
        ROW_NUMBER() OVER (PARTITION BY domain ORDER BY audited_at DESC, day DESC) AS rn
      FROM clean_daily
    )
    SELECT
      agg.domain AS domain,
      agg.avg_score AS avg_score,
      agg.days AS days,
      agg.last_audited_at AS last_audited_at,
      l.site_name AS site_name,
      l.pillars AS pillars
    FROM (
      SELECT
        domain,
        AVG(score) AS avg_score,
        COUNT(*) AS days,
        MAX(audited_at) AS last_audited_at
      FROM clean_daily
      GROUP BY domain
    ) agg
    JOIN latest l ON l.domain = agg.domain AND l.rn = 1
    ORDER BY ROUND(agg.avg_score, 1) DESC, agg.days DESC, agg.domain ASC
    LIMIT ?
  `);

  const prevAvgAllStmt = db.prepare(`
    WITH daily_dedup AS (
      SELECT
        domain,
        day,
        score,
        ROW_NUMBER() OVER (PARTITION BY domain, day ORDER BY audited_at DESC) AS rn_day
      FROM ranking_entries
      WHERE month = ?
    )
    SELECT domain, AVG(score) AS avg_score
    FROM daily_dedup
    WHERE rn_day = 1
    GROUP BY domain
  `);

  const totalAllStmt = db.prepare(`
    SELECT COUNT(DISTINCT domain) AS total
    FROM ranking_entries
    WHERE month = ?
  `);

  const domainSummaryAllStmt = db.prepare(`
    WITH daily_dedup AS (
      SELECT
        domain,
        day,
        score,
        ROW_NUMBER() OVER (PARTITION BY domain, day ORDER BY audited_at DESC) AS rn_day
      FROM ranking_entries
      WHERE domain = ? AND month = ?
    )
    SELECT AVG(score) AS avg_score, COUNT(*) AS days
    FROM daily_dedup
    WHERE rn_day = 1
  `);

  function currentMonth(): string {
    return formatDayKey(now(), timeZone).slice(0, 7);
  }

  function record(report: AuditReport): { ranked: boolean } {
    if (
      !report ||
      report.rankingEligible !== true ||
      report.methodology !== 'juru-score-v2' ||
      !report.scorecard?.complete ||
      !VALID_AUDIT_CATEGORIES.includes(report.category) ||
      typeof report.domain !== 'string' ||
      !DOMAIN_RE.test(report.domain) ||
      typeof report.totalScore !== 'number' ||
      !Number.isFinite(report.totalScore) ||
      report.totalScore < 0 ||
      report.totalScore > 100
    ) {
      return { ranked: false };
    }

    const parsedDate = new Date(report.auditedAt);
    if (!Number.isFinite(parsedDate.getTime())) {
      return { ranked: false };
    }
    const iso = parsedDate.toISOString();
    const day = formatDayKey(parsedDate, timeZone);
    const month = day.slice(0, 7);
    const score = roundScore(report.totalScore);
    const grade = gradeLetter(score) ?? 'E';
    const siteName = (report.siteName || report.domain).trim().slice(0, 120) || report.domain;
    const pillarsObj: Partial<Record<PillarId, number>> = {};
    for (const pillar of report.scorecard.pillars) {
      if (typeof pillar.score === 'number' && Number.isFinite(pillar.score)) {
        pillarsObj[pillar.id] = roundScore(pillar.score);
      }
    }

    upsertStmt.run(
      report.domain,
      report.category,
      day,
      month,
      siteName,
      score,
      grade,
      JSON.stringify(pillarsObj),
      iso,
    );
    return { ranked: true };
  }

  function monthly(category: RankingFilterCategory = 'all', month?: string, limit = 100): MonthlyRankingResponse {
    const activeMonth = month ?? currentMonth();
    const prev = previousMonth(activeMonth);
    const safeLimit = Math.max(1, Math.min(500, Math.floor(limit)));
    const isUnified = category === 'all';

    const prevMap = new Map<string, number>();
    const prevRows = (
      isUnified ? prevAvgAllStmt.all(prev) : prevAvgStmt.all(category, prev)
    ) as Array<{ domain: string; avg_score: number }>;
    for (const row of prevRows) {
      prevMap.set(row.domain, roundScore(row.avg_score));
    }

    const rows = (
      isUnified
        ? monthlyAllStmt.all(activeMonth, safeLimit)
        : monthlyStmt.all(category, activeMonth, category, activeMonth, safeLimit)
    ) as Array<{
      domain: string;
      avg_score: number;
      days: number;
      last_audited_at: string;
      site_name: string;
      pillars: string;
    }>;

    const entries: MonthlyRankingEntry[] = rows.map((row, idx) => {
      const score = roundScore(row.avg_score);
      const prevScore = prevMap.get(row.domain);
      const delta = prevScore !== undefined ? roundScore(score - prevScore) : null;
      let pillars: Partial<Record<PillarId, number>> = {};
      try {
        pillars = JSON.parse(row.pillars) as Partial<Record<PillarId, number>>;
      } catch {
        pillars = {};
      }
      return {
        rank: idx + 1,
        domain: row.domain,
        siteName: row.site_name,
        score,
        grade: gradeLetter(score) ?? 'E',
        days: Number(row.days),
        delta,
        lastAuditedAt: row.last_audited_at,
        pillars,
      };
    });

    const totalRow = (isUnified ? totalAllStmt.get(activeMonth) : totalStmt.get(category, activeMonth)) as
      | { total?: number }
      | undefined;
    const rawMonths = (monthsStmt.all() as Array<{ month: string }>).map((r) => r.month);
    const nowMonth = currentMonth();
    const months = Array.from(new Set([nowMonth, ...rawMonths]))
      .sort((a, b) => b.localeCompare(a))
      .slice(0, 24);

    return {
      month: activeMonth,
      category,
      months,
      entries,
      total: Number(totalRow?.total ?? 0),
    };
  }

  function getDomainSummary(
    domain: string,
    category: RankingFilterCategory = 'all',
    month?: string,
  ): { score: number; grade: GradeLetter; days: number } | null {
    const targetMonth = month ?? currentMonth();
    const row = (
      category === 'all'
        ? domainSummaryAllStmt.get(domain, targetMonth)
        : domainSummaryStmt.get(domain, category, targetMonth)
    ) as { avg_score: number | null; days: number } | undefined;
    if (!row || row.avg_score === null || !Number.isFinite(row.avg_score) || Number(row.days) < 1) {
      return null;
    }
    const score = roundScore(row.avg_score);
    return { score, grade: gradeLetter(score) ?? 'E', days: Number(row.days) };
  }

  function listAuditedDomains(
    categories: AuditCategory[],
    month?: string,
  ): Array<{ domain: string; siteName: string; category: AuditCategory; score: number; grade: GradeLetter }> {
    const out: Array<{ domain: string; siteName: string; category: AuditCategory; score: number; grade: GradeLetter }> = [];
    for (const cat of categories) {
      const res = monthly(cat, month, 500);
      for (const entry of res.entries) {
        out.push({
          domain: entry.domain,
          siteName: entry.siteName,
          category: cat,
          score: entry.score,
          grade: entry.grade,
        });
      }
    }
    return out;
  }

  function getDomainRank(domain: string, month?: string): RankingPosition | null {
    const target = domain.trim().toLowerCase().replace(/^www\./, '');
    if (!target) return null;
    const res = monthly('all', month, 5000);
    const entry = res.entries.find((e) => e.domain === target);
    if (!entry) return null;
    return {
      rank: entry.rank,
      total: res.total,
      month: res.month,
    };
  }

  function close(): void {
    db.close();
  }

  return { record, monthly, getDomainSummary, getDomainRank, listAuditedDomains, currentMonth, close };
}
