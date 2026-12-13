import { DatabaseSync } from 'node:sqlite';
import { chmodSync, mkdirSync, lstatSync, openSync, closeSync, fchmodSync, constants } from 'node:fs';
import { dirname, isAbsolute, parse, join, normalize } from 'node:path';
import { homedir } from 'node:os';
import type { AuditReport, ImprovementAction } from '../src/types/audit.ts';
import {
  AUDIT_REPORT_UUID_RE as ID,
  canonicalReportJson as canonical,
  validateAuditReport as validReport,
} from './reportValidation.ts';

export interface AuditStorageResult { status: 'saved' | 'failed'; backend: 'sqlite'; message?: string }
export type StoredAuditReport = AuditReport & { storage: AuditStorageResult; improvementPlan?: ImprovementAction[] };
export interface AuditStore { save(report: AuditReport): AuditStorageResult; get(id: string): StoredAuditReport | null; close(): void }

export interface AuditStoreOptions { maxBytes?: number; ttlMs?: number; maxRecords?: number; now?: () => number }
const FAILED: AuditStorageResult = {status:'failed',backend:'sqlite',message:'Laporan tidak dapat disimpan.'};
const saved = (): AuditStorageResult => ({status:'saved',backend:'sqlite'});

function preparePrivatePath(path: string): void {
  if(typeof path!=='string' || !isAbsolute(path) || path!==normalize(path) || path.includes('\0') || dirname(path)===parse(path).root || dirname(path)===homedir()) throw new Error('Jalur database tidak valid.');
  function inspect() {
    let current=parse(path).root;
    for(const part of path.slice(current.length).split('/')) {
      current=join(current,part);
      let info; try {info=lstatSync(current);} catch(error) {if((error as NodeJS.ErrnoException).code==='ENOENT') continue;throw error;}
      if(info.isSymbolicLink() || current===path && (!info.isFile() || info.nlink!==1) || current!==path && !info.isDirectory()) throw new Error('Jalur database tidak valid.');
    }
  }
  inspect();mkdirSync(dirname(path),{recursive:true,mode:0o700});inspect();
  chmodSync(dirname(path),0o700);
  const fd=openSync(path,constants.O_CREAT|constants.O_RDWR|constants.O_NOFOLLOW,0o600);
  try {fchmodSync(fd,0o600);} finally {closeSync(fd);}
}

/** Operator-only path. This module is not an HTTP authorization boundary. */
export function createAuditStore(databasePath: string, options: AuditStoreOptions = {}): AuditStore {
  const maxBytes=options.maxBytes ?? 512*1024;
  const ttlMs=options.ttlMs ?? 30*24*60*60*1000;
  const maxRecords=options.maxRecords ?? 1000;
  const now=options.now ?? Date.now;
  if(!Number.isSafeInteger(maxBytes) || maxBytes<1024 || maxBytes>2*1024*1024 || !Number.isSafeInteger(ttlMs) || ttlMs<1 || ttlMs>365*24*60*60*1000 || !Number.isSafeInteger(maxRecords) || maxRecords<1 || maxRecords>10000 || typeof now!=='function') throw new Error('Batas penyimpanan tidak valid.');
  const clock=()=>{const n=now();if(!Number.isSafeInteger(n) || n<0 || n>Number.MAX_SAFE_INTEGER-ttlMs) throw new Error('Waktu tidak valid.'); return n;};
  clock();
  let handle: DatabaseSync | undefined;
  try {
  preparePrivatePath(databasePath);
  const db=handle=new DatabaseSync(databasePath);
  db.exec('PRAGMA journal_mode=DELETE; PRAGMA secure_delete=ON; PRAGMA busy_timeout=1000; CREATE TABLE IF NOT EXISTS audits (id TEXT PRIMARY KEY, payload TEXT NOT NULL, inserted_at INTEGER NOT NULL, expires_at INTEGER NOT NULL); CREATE INDEX IF NOT EXISTS audits_expires ON audits(expires_at)');
  const insert=db.prepare('INSERT INTO audits(id,payload,inserted_at,expires_at) VALUES (?,?,?,?)');
  const select=db.prepare('SELECT payload FROM audits WHERE id=?');
  const expire=db.prepare('DELETE FROM audits WHERE expires_at<=?');
  const cap=db.prepare('DELETE FROM audits WHERE id IN (SELECT id FROM audits ORDER BY inserted_at DESC, rowid DESC LIMIT -1 OFFSET ?)');
  function transaction<T>(work:()=>T):T {
    db.exec('BEGIN IMMEDIATE');
    try {const result=work();db.exec('COMMIT');return result;} catch(error) {try{db.exec('ROLLBACK');}catch{/* retain original failure */}throw error;}
  }
  const prune=(time:number)=>{expire.run(time);cap.run(maxRecords);};
  transaction(()=>prune(clock()));
  let closed=false;
  return {
    save(report) {
      try {
        if(closed) return {...FAILED};
        const clean=JSON.parse(canonical(report,maxBytes)); validReport(clean);
        clean.storage=saved(); const payload=canonical(clean,maxBytes);
        return transaction(()=>{
          const time=clock();prune(time);
          const prior=select.get(clean.id);
          if(prior) return prior.payload===payload ? saved() : {...FAILED};
          insert.run(clean.id,payload,time,time+ttlMs);cap.run(maxRecords);return saved();
        });
      } catch {return {...FAILED};}
    },
    get(id) {
      if(closed) throw new Error('Penyimpanan tidak tersedia.');
      if(typeof id!=='string' || !ID.test(id)) return null;
      try {return transaction(()=>{prune(clock());const row=select.get(id); if(!row) return null; const result=JSON.parse(String(row.payload)); validReport(result); return result as StoredAuditReport;});}
      catch {throw new Error('Penyimpanan tidak tersedia.');}
    },
    close() {if(!closed){db.close();closed=true;}},
  };
  } catch {try {handle?.close();} catch {/* preserve safe public error */}throw new Error('Penyimpanan tidak tersedia.');}
}
