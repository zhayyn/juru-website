import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

function sqlValue(value) {
  if (value === null || value === undefined) return 'NULL';
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new Error(`Non-finite numeric value: ${value}`);
    return String(value);
  }
  if (typeof value === 'bigint') return String(value);
  const str = String(value).replaceAll("'", "''");
  return `'${str}'`;
}

function buildInsertStatement(table, columns, row) {
  const vals = columns.map((col) => sqlValue(row[col])).join(', ');
  return `INSERT OR REPLACE INTO ${table} (${columns.join(', ')}) VALUES (${vals});`;
}

export function exportWebsiteSqliteToChunkedD1Sql({
  backupDir,
  outDir,
  maxStatementsPerFile = 10,
  maxBytesPerFile = 350_000,
}) {
  fs.mkdirSync(outDir, { recursive: true, mode: 0o700 });
  for (const existing of fs.readdirSync(outDir)) {
    if (/^seed-\d+\.sql$/.test(existing)) {
      fs.unlinkSync(path.join(outDir, existing));
    }
  }

  const statements = [];
  const counts = { audits: 0, ranking_entries: 0, daily_domain_quota: 0 };

  const auditsDb = new DatabaseSync(path.join(backupDir, 'audits.sqlite'), { readOnly: true });
  try {
    const cols = ['id', 'payload', 'inserted_at', 'expires_at'];
    const rows = auditsDb.prepare(`SELECT ${cols.join(', ')} FROM audits ORDER BY inserted_at ASC`).all();
    for (const row of rows) {
      statements.push(buildInsertStatement('audits', cols, row));
      counts.audits++;
    }
  } finally {
    auditsDb.close();
  }

  const rankingsDb = new DatabaseSync(path.join(backupDir, 'rankings.sqlite'), { readOnly: true });
  try {
    const cols = ['domain', 'category', 'day', 'month', 'site_name', 'score', 'grade', 'pillars', 'audited_at'];
    const rows = rankingsDb.prepare(`SELECT ${cols.join(', ')} FROM ranking_entries ORDER BY audited_at ASC`).all();
    for (const row of rows) {
      statements.push(buildInsertStatement('ranking_entries', cols, row));
      counts.ranking_entries++;
    }
  } finally {
    rankingsDb.close();
  }

  const quotaDb = new DatabaseSync(path.join(backupDir, 'daily-quota.sqlite'), { readOnly: true });
  try {
    const cols = ['domain', 'category', 'strategy', 'day_key', 'test_count', 'last_report_json', 'last_audited_at'];
    const rows = quotaDb.prepare(`SELECT ${cols.join(', ')} FROM daily_domain_quota ORDER BY day_key ASC`).all();
    for (const row of rows) {
      statements.push(buildInsertStatement('daily_domain_quota', cols, row));
      counts.daily_domain_quota++;
    }
  } finally {
    quotaDb.close();
  }

  const chunkFiles = [];
  let current = [];
  let currentBytes = 0;

  const flush = () => {
    if (current.length === 0) return;
    const filename = `seed-${String(chunkFiles.length + 1).padStart(3, '0')}.sql`;
    const fullPath = path.join(outDir, filename);
    fs.writeFileSync(fullPath, current.join('\n') + '\n', { mode: 0o600 });
    chunkFiles.push(fullPath);
    current = [];
    currentBytes = 0;
  };

  for (const stmt of statements) {
    const stmtBytes = Buffer.byteLength(stmt, 'utf8') + 1;
    if (
      current.length > 0 &&
      (current.length >= maxStatementsPerFile || currentBytes + stmtBytes > maxBytesPerFile)
    ) {
      flush();
    }
    current.push(stmt);
    currentBytes += stmtBytes;
  }
  flush();

  return { counts, totalStatements: statements.length, chunkFiles };
}

if (process.argv[1] && path.resolve(process.argv[1]) === import.meta.filename) {
  const backupDir =
    process.argv[2] || '/Users/zhayyn/.local/share/juru-website-migration-backup/2026-12-13';
  const outDir = process.argv[3] || path.join(backupDir, 'seed-chunks');
  const res = exportWebsiteSqliteToChunkedD1Sql({ backupDir, outDir });
  console.log(
    JSON.stringify({
      counts: res.counts,
      totalStatements: res.totalStatements,
      chunkCount: res.chunkFiles.length,
    }),
  );
}
