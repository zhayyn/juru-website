import { VALID_AUDIT_CATEGORIES, gradeLetter, roundScore } from '../src/scoring/juruScore.ts';
import type {
  AuditCategory,
  AuditReport,
  AuditStrategy,
  DailyQuotaStatus,
  GradeLetter,
  PillarId,
  RankingPosition,
} from '../src/types/audit.ts';
import type { AuditStorageResult, StoredAuditReport } from '../server/auditStore.ts';
import type { DailyQuotaLookup } from '../server/dailyQuotaStore.ts';
import { computeNextResetIso, formatDayKey } from '../server/dateKeys.ts';
import type {
  MonthlyRankingEntry,
  MonthlyRankingResponse,
  RankingFilterCategory,
} from '../server/monthlyRanking.ts';
import {
  AUDIT_REPORT_UUID_RE,
  canonicalReportJson,
  validateAuditReport,
} from '../server/reportValidation.ts';
import type { SqlDatabase } from './d1-types.ts';

const utf8Encoder = new TextEncoder();
const DOMAIN_RE =
  /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

const FAILED_STORAGE: AuditStorageResult = {
  status: 'failed',
  backend: 'sqlite',
  message: 'Laporan tidak dapat disimpan.',
};
const SAVED_STORAGE: AuditStorageResult = { status: 'saved', backend: 'sqlite' };

export interface D1AuditStoreOptions {
  maxBytes?: number;
  ttlMs?: number;
  maxRecords?: number;
  now?: () => number;
}

export function createD1AuditStore(db: SqlDatabase, options: D1AuditStoreOptions = {}) {
  const maxBytes = options.maxBytes ?? 512 * 1024;
  const ttlMs = options.ttlMs ?? 30 * 24 * 60 * 60 * 1000;
  const maxRecords = options.maxRecords ?? 1000;
  const now = options.now ?? Date.now;

  return {
    async save(report: AuditReport): Promise<AuditStorageResult> {
      try {
        const clean = JSON.parse(canonicalReportJson(report, maxBytes)) as AuditReport;
        validateAuditReport(clean);
        clean.storage = { ...SAVED_STORAGE };
        const payload = canonicalReportJson(clean, maxBytes);
        const time = now();
        const prior = await db
          .prepare('SELECT payload FROM audits WHERE id = ?')
          .bind(clean.id)
          .first<{ payload: string }>();
        if (prior) {
          return prior.payload === payload ? { ...SAVED_STORAGE } : { ...FAILED_STORAGE };
        }
        await db
          .prepare('INSERT INTO audits (id, payload, inserted_at, expires_at) VALUES (?, ?, ?, ?)')
          .bind(clean.id, payload, time, time + ttlMs)
          .run();
        return { ...SAVED_STORAGE };
      } catch {
        return { ...FAILED_STORAGE };
      }
    },

    async get(id: string): Promise<StoredAuditReport | null> {
      if (typeof id !== 'string' || !AUDIT_REPORT_UUID_RE.test(id)) return null;
      const time = now();
      const row = await db
        .prepare('SELECT payload FROM audits WHERE id = ? AND expires_at > ?')
        .bind(id, time)
        .first<{ payload: string }>();
      if (!row?.payload) return null;
      const result = JSON.parse(String(row.payload));
      validateAuditReport(result);
      return result as StoredAuditReport;
    },

    async prune(currentTime = now()): Promise<void> {
      await db.prepare('DELETE FROM audits WHERE expires_at <= ?').bind(currentTime).run();
      await db
        .prepare(
          'DELETE FROM audits WHERE id NOT IN (SELECT id FROM audits ORDER BY inserted_at DESC, rowid DESC LIMIT ?)',
        )
        .bind(maxRecords)
        .run();
    },
  };
}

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

export function createD1MonthlyRankingStore(
  db: SqlDatabase,
  options: { now?: () => Date; timeZone?: string } = {},
) {
  const now = options.now ?? (() => new Date());
  const timeZone = options.timeZone?.trim() || 'UTC';

  function currentMonth(): string {
    return formatDayKey(now(), timeZone).slice(0, 7);
  }

  async function record(report: AuditReport): Promise<{ ranked: boolean }> {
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

    await db
      .prepare(
        `INSERT INTO ranking_entries (domain, category, day, month, site_name, score, grade, pillars, audited_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (domain, category, day) DO UPDATE SET
           site_name = excluded.site_name,
           score = excluded.score,
           grade = excluded.grade,
           pillars = excluded.pillars,
           audited_at = excluded.audited_at
         WHERE excluded.audited_at >= ranking_entries.audited_at`,
      )
      .bind(
        report.domain,
        report.category,
        day,
        month,
        siteName,
        score,
        grade,
        JSON.stringify(pillarsObj),
        iso,
      )
      .run();

    return { ranked: true };
  }

  async function monthly(
    category: RankingFilterCategory = 'all',
    month?: string,
    limit = 100,
  ): Promise<MonthlyRankingResponse> {
    const activeMonth = month ?? currentMonth();
    const prev = previousMonth(activeMonth);
    const safeLimit = Math.max(1, Math.min(500, Math.floor(limit)));
    const isUnified = category === 'all';
    const isCourtGroup = category === 'peradilan';

    const whereClause = isUnified
      ? 'month = ?'
      : isCourtGroup
        ? "category IN ('peradilan_agama', 'peradilan_umum') AND month = ?"
        : 'category = ? AND month = ?';

    const prevParams = isUnified || isCourtGroup ? [prev] : [category, prev];
    const activeParams = isUnified || isCourtGroup ? [activeMonth] : [category, activeMonth];

    const prevStmt = db
      .prepare(
        `WITH ranked AS (
           SELECT domain, score, ROW_NUMBER() OVER (PARTITION BY domain ORDER BY audited_at DESC, day DESC) AS rn
           FROM ranking_entries
           WHERE ${whereClause}
         )
         SELECT domain, score AS latest_score FROM ranked WHERE rn = 1`,
      )
      .bind(...prevParams);

    const rowsStmt = db
      .prepare(
        `WITH latest AS (
           SELECT domain, category, site_name, score, pillars,
             ROW_NUMBER() OVER (PARTITION BY domain ORDER BY audited_at DESC, day DESC) AS rn
           FROM ranking_entries
           WHERE ${whereClause}
         )
         SELECT agg.domain AS domain, l.category AS category, l.score AS latest_score,
           agg.days AS days, agg.last_audited_at AS last_audited_at, l.site_name AS site_name, l.pillars AS pillars
         FROM (
           SELECT domain, COUNT(DISTINCT day) AS days, MAX(audited_at) AS last_audited_at
           FROM ranking_entries
           WHERE ${whereClause}
           GROUP BY domain
         ) agg
         JOIN latest l ON l.domain = agg.domain AND l.rn = 1
         ORDER BY ROUND(l.score, 1) DESC, agg.days DESC, agg.domain ASC
         LIMIT ?`,
      )
      .bind(...activeParams, ...activeParams, safeLimit);

    const totalStmt = db
      .prepare(`SELECT COUNT(DISTINCT domain) AS total FROM ranking_entries WHERE ${whereClause}`)
      .bind(...activeParams);

    const monthsStmt = db.prepare(
      'SELECT DISTINCT month FROM ranking_entries ORDER BY month DESC LIMIT 24',
    );

    const [prevRes, rowsRes, totalRow, monthsRes] = await Promise.all([
      prevStmt.all<{ domain: string; latest_score: number }>(),
      rowsStmt.all<{
        domain: string;
        category: string;
        latest_score: number;
        days: number;
        last_audited_at: string;
        site_name: string;
        pillars: string;
      }>(),
      totalStmt.first<{ total: number }>(),
      monthsStmt.all<{ month: string }>(),
    ]);

    const prevMap = new Map<string, number>();
    for (const row of prevRes.results) {
      prevMap.set(row.domain, roundScore(row.latest_score));
    }

    const entries: MonthlyRankingEntry[] = rowsRes.results.map((row, idx) => {
      const score = roundScore(row.latest_score);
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
        category: row.category as AuditCategory,
        score,
        grade: gradeLetter(score) ?? 'E',
        days: Number(row.days),
        delta,
        lastAuditedAt: row.last_audited_at,
        pillars,
      };
    });

    const nowMonth = currentMonth();
    const months = Array.from(new Set([nowMonth, ...monthsRes.results.map((r) => r.month)]))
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

  async function getDomainSummary(
    domain: string,
    category: RankingFilterCategory = 'all',
    month?: string,
  ): Promise<{ score: number; grade: GradeLetter; days: number } | null> {
    const targetMonth = month ?? currentMonth();
    const whereClause =
      category === 'all'
        ? 'domain = ? AND month = ?'
        : category === 'peradilan'
          ? "domain = ? AND category IN ('peradilan_agama', 'peradilan_umum') AND month = ?"
          : 'domain = ? AND category = ? AND month = ?';
    const params =
      category === 'all' || category === 'peradilan'
        ? [domain, targetMonth]
        : [domain, category, targetMonth];

    const row = await db
      .prepare(
        `WITH latest AS (
           SELECT score, ROW_NUMBER() OVER (ORDER BY audited_at DESC, day DESC) AS rn
           FROM ranking_entries
           WHERE ${whereClause}
         ),
         agg AS (
           SELECT COUNT(DISTINCT day) AS days FROM ranking_entries WHERE ${whereClause}
         )
         SELECT (SELECT score FROM latest WHERE rn = 1) AS latest_score, agg.days AS days FROM agg`,
      )
      .bind(...params, ...params)
      .first<{ latest_score: number | null; days: number }>();

    if (!row || row.latest_score === null || !Number.isFinite(row.latest_score) || Number(row.days) < 1) {
      return null;
    }
    const score = roundScore(row.latest_score);
    return { score, grade: gradeLetter(score) ?? 'E', days: Number(row.days) };
  }

  async function listAuditedDomains(
    categories: AuditCategory[],
    month?: string,
  ): Promise<
    Array<{ domain: string; siteName: string; category: AuditCategory; score: number; grade: GradeLetter }>
  > {
    const out: Array<{
      domain: string;
      siteName: string;
      category: AuditCategory;
      score: number;
      grade: GradeLetter;
    }> = [];
    for (const cat of categories) {
      const res = await monthly(cat, month, 500);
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

  async function getDomainRank(domain: string, month?: string): Promise<RankingPosition | null> {
    const target = domain.trim().toLowerCase().replace(/^www\./, '');
    if (!target) return null;
    const res = await monthly('all', month, 500);
    const entry = res.entries.find((e) => e.domain === target);
    if (!entry) return null;
    return {
      rank: entry.rank,
      total: res.total,
      month: res.month,
    };
  }

  return { record, monthly, getDomainSummary, getDomainRank, listAuditedDomains, currentMonth };
}

export function createD1DailyQuotaStore(
  db: SqlDatabase,
  options: { limit?: number; timeZone?: string; now?: () => number } = {},
) {
  const limit = Number.isSafeInteger(options.limit) && (options.limit ?? 0) > 0 ? options.limit! : 3;
  const timeZone = options.timeZone?.trim() || 'Asia/Jakarta';
  const now = options.now ?? Date.now;

  let resolvedTz = timeZone;
  try {
    new Intl.DateTimeFormat('en-CA', { timeZone: resolvedTz }).format(new Date());
  } catch {
    resolvedTz = 'Asia/Jakarta';
  }

  const MAX_REPORT_JSON_BYTES = 512 * 1024;
  const makeStatus = (used: number, refDate: Date): DailyQuotaStatus => ({
    used,
    limit,
    remaining: Math.max(0, limit - used),
    limitReached: used >= limit,
    resetAt: computeNextResetIso(refDate, resolvedTz),
    timeZone: resolvedTz,
  });

  return {
    async getStatus(
      domain: string,
      category: AuditCategory,
      strategy: AuditStrategy,
    ): Promise<DailyQuotaLookup> {
      const refDate = new Date(now());
      const dayKey = formatDayKey(refDate, resolvedTz);
      const row = await db
        .prepare(
          'SELECT test_count, last_report_json, last_audited_at FROM daily_domain_quota WHERE domain = ? AND category = ? AND strategy = ? AND day_key = ?',
        )
        .bind(domain, category, strategy, dayKey)
        .first<{
          test_count?: number;
          last_report_json?: string | null;
          last_audited_at?: string | null;
        }>();

      const used = Number(row?.test_count ?? 0);
      let lastReport: AuditReport | null = null;
      if (typeof row?.last_report_json === 'string') {
        try {
          lastReport = JSON.parse(row.last_report_json) as AuditReport;
        } catch {
          lastReport = null;
        }
      }
      const lastAuditedAtMs =
        typeof row?.last_audited_at === 'string' && Number.isFinite(Date.parse(row.last_audited_at))
          ? Date.parse(row.last_audited_at)
          : null;

      return {
        status: makeStatus(used, refDate),
        lastReport,
        lastAuditedAtMs,
      };
    },

    async recordAudit(report: AuditReport, consumeQuota: boolean): Promise<DailyQuotaStatus> {
      const refDate = new Date(now());
      const dayKey = formatDayKey(refDate, resolvedTz);
      const cutoffDay = formatDayKey(new Date(refDate.getTime() - 7 * 86_400_000), resolvedTz);
      const serialized = JSON.stringify(report);
      const safeJson =
        utf8Encoder.encode(serialized).byteLength <= MAX_REPORT_JSON_BYTES ? serialized : null;

      await db.batch([
        db.prepare('DELETE FROM daily_domain_quota WHERE day_key < ?').bind(cutoffDay),
        db
          .prepare(
            `INSERT INTO daily_domain_quota (domain, category, strategy, day_key, test_count, last_report_json, last_audited_at)
             VALUES (?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT (domain, category, strategy, day_key) DO UPDATE SET
               test_count = daily_domain_quota.test_count + excluded.test_count,
               last_report_json = COALESCE(excluded.last_report_json, daily_domain_quota.last_report_json),
               last_audited_at = COALESCE(excluded.last_audited_at, daily_domain_quota.last_audited_at)`,
          )
          .bind(
            report.domain,
            report.category,
            report.strategy,
            dayKey,
            consumeQuota ? 1 : 0,
            safeJson,
            report.auditedAt || refDate.toISOString(),
          ),
      ]);

      const row = await db
        .prepare(
          'SELECT test_count FROM daily_domain_quota WHERE domain = ? AND category = ? AND strategy = ? AND day_key = ?',
        )
        .bind(report.domain, report.category, report.strategy, dayKey)
        .first<{ test_count?: number }>();

      return makeStatus(Number(row?.test_count ?? 0), refDate);
    },

    async prune(currentTime = now()): Promise<void> {
      const cutoffDay = formatDayKey(new Date(currentTime - 7 * 86_400_000), resolvedTz);
      await db.prepare('DELETE FROM daily_domain_quota WHERE day_key < ?').bind(cutoffDay).run();
    },
  };
}
