import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { AuditCategory, AuditReport, AuditStrategy, DailyQuotaStatus } from '../src/types/audit.ts';

export interface DailyQuotaLookup {
  status: DailyQuotaStatus;
  lastReport: AuditReport | null;
  lastAuditedAtMs: number | null;
}

export interface DailyQuotaStore {
  getStatus(domain: string, category: AuditCategory, strategy: AuditStrategy): DailyQuotaLookup;
  recordAudit(report: AuditReport, consumeQuota: boolean): DailyQuotaStatus;
  close(): void;
}

export interface DailyQuotaOptions {
  limit?: number;
  timeZone?: string;
  now?: () => number;
}

const MAX_REPORT_JSON_BYTES = 512 * 1024;

export function formatDayKey(date: Date, timeZone = 'Asia/Jakarta'): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

export function computeNextResetIso(date: Date, timeZone = 'Asia/Jakarta'): string {
  const today = formatDayKey(date, timeZone);
  const [y, m, d] = today.split('-').map(Number);
  const tomorrowDate = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + 1));
  const tomorrowKey = tomorrowDate.toISOString().slice(0, 10);

  let loSec = Math.floor(date.getTime() / 1000) + 1;
  let hiSec = loSec + 30 * 3600;
  while (loSec < hiSec) {
    const midSec = Math.floor((loSec + hiSec) / 2);
    if (formatDayKey(new Date(midSec * 1000), timeZone) >= tomorrowKey) {
      hiSec = midSec;
    } else {
      loSec = midSec + 1;
    }
  }
  return new Date(loSec * 1000).toISOString();
}

export function createDailyQuotaStore(
  dbPath: string,
  options: DailyQuotaOptions = {},
): DailyQuotaStore {
  const limit = Number.isSafeInteger(options.limit) && (options.limit ?? 0) > 0 ? options.limit! : 3;
  const timeZone = options.timeZone?.trim() || 'Asia/Jakarta';
  const now = options.now ?? Date.now;

  // Validate timeZone early with safe fallback
  let resolvedTz = timeZone;
  try {
    new Intl.DateTimeFormat('en-CA', { timeZone: resolvedTz }).format(new Date());
  } catch {
    resolvedTz = 'Asia/Jakarta';
  }

  if (dbPath !== ':memory:') {
    mkdirSync(dirname(dbPath), { recursive: true, mode: 0o700 });
  }

  const db = new DatabaseSync(dbPath);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA busy_timeout = 2000;
    CREATE TABLE IF NOT EXISTS daily_domain_quota (
      domain TEXT NOT NULL,
      category TEXT NOT NULL,
      strategy TEXT NOT NULL,
      day_key TEXT NOT NULL,
      test_count INTEGER NOT NULL DEFAULT 0,
      last_report_json TEXT,
      last_audited_at TEXT,
      PRIMARY KEY (domain, category, strategy, day_key)
    );
    CREATE INDEX IF NOT EXISTS idx_daily_quota_day ON daily_domain_quota (day_key);
  `);

  const selectStmt = db.prepare(`
    SELECT test_count, last_report_json, last_audited_at
    FROM daily_domain_quota
    WHERE domain = ? AND category = ? AND strategy = ? AND day_key = ?
  `);

  const upsertStmt = db.prepare(`
    INSERT INTO daily_domain_quota (domain, category, strategy, day_key, test_count, last_report_json, last_audited_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT (domain, category, strategy, day_key) DO UPDATE SET
      test_count = daily_domain_quota.test_count + excluded.test_count,
      last_report_json = COALESCE(excluded.last_report_json, daily_domain_quota.last_report_json),
      last_audited_at = COALESCE(excluded.last_audited_at, daily_domain_quota.last_audited_at)
  `);

  const pruneStmt = db.prepare(`DELETE FROM daily_domain_quota WHERE day_key < ?`);
  let closed = false;

  const makeStatus = (used: number, refDate: Date, servedFromLastResult?: boolean): DailyQuotaStatus => ({
    used,
    limit,
    remaining: Math.max(0, limit - used),
    limitReached: used >= limit,
    resetAt: computeNextResetIso(refDate, resolvedTz),
    timeZone: resolvedTz,
    ...(servedFromLastResult ? { servedFromLastResult: true } : {}),
  });

  return {
    getStatus(domain, category, strategy) {
      const refDate = new Date(now());
      if (closed) {
        return {
          status: makeStatus(0, refDate),
          lastReport: null,
          lastAuditedAtMs: null,
        };
      }
      const dayKey = formatDayKey(refDate, resolvedTz);
      const row = selectStmt.get(domain, category, strategy, dayKey) as
        | { test_count?: number; last_report_json?: string | null; last_audited_at?: string | null }
        | undefined;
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

    recordAudit(report, consumeQuota) {
      const refDate = new Date(now());
      if (closed) return makeStatus(consumeQuota ? 1 : 0, refDate);
      const dayKey = formatDayKey(refDate, resolvedTz);
      const cutoffDay = formatDayKey(new Date(refDate.getTime() - 7 * 86_400_000), resolvedTz);
      const serialized = JSON.stringify(report);
      const safeJson = Buffer.byteLength(serialized, 'utf8') <= MAX_REPORT_JSON_BYTES ? serialized : null;

      db.exec('BEGIN IMMEDIATE');
      try {
        pruneStmt.run(cutoffDay);
        upsertStmt.run(
          report.domain,
          report.category,
          report.strategy,
          dayKey,
          consumeQuota ? 1 : 0,
          safeJson,
          report.auditedAt || refDate.toISOString(),
        );
        const row = selectStmt.get(report.domain, report.category, report.strategy, dayKey) as
          | { test_count?: number }
          | undefined;
        db.exec('COMMIT');
        return makeStatus(Number(row?.test_count ?? 0), refDate);
      } catch (err) {
        try {
          db.exec('ROLLBACK');
        } catch {
          // retain original error
        }
        throw err;
      }
    },

    close() {
      if (!closed) {
        db.close();
        closed = true;
      }
    },
  };
}
