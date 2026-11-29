import type { CourtDirectoryEntry, CourtType } from '../types/audit';
import rawDirectory from './courts.json' with { type: 'json' };

export const COURT_DIRECTORY: CourtDirectoryEntry[] = Array.isArray(rawDirectory?.entries)
  ? (rawDirectory.entries as CourtDirectoryEntry[])
  : [];

export type CourtTypeFilter = 'ALL' | 'PA_MS' | 'PTA' | 'PN' | 'PT';

export interface SearchCourtsOptions {
  query?: string;
  typeFilter?: CourtTypeFilter;
  letter?: string;
  limit?: number;
}

const COURT_TYPE_ALIASES: Record<CourtType, string> = {
  PA: 'pa pengadilan agama',
  PTA: 'pta pengadilan tinggi agama',
  MS: 'ms mahkamah syariyah syariah',
  PN: 'pn pengadilan negeri',
  PT: 'pt pengadilan tinggi',
};

function matchesTypeFilter(type: CourtType, filter: CourtTypeFilter): boolean {
  if (filter === 'ALL') return true;
  if (filter === 'PA_MS') return type === 'PA' || type === 'MS';
  return type === filter;
}

function tokenize(raw: string): string[] {
  return raw
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/\/.*$/, '')
    .split(/[\s\-_./]+/)
    .filter(Boolean);
}

export function searchCourts(
  entries: CourtDirectoryEntry[],
  options: SearchCourtsOptions = {},
): CourtDirectoryEntry[] {
  const tokens = tokenize(options.query ?? '');
  const typeFilter = options.typeFilter ?? 'ALL';
  const letter = (options.letter ?? '').trim().toUpperCase();
  const limit = options.limit ?? 40;

  const scored: Array<{ entry: CourtDirectoryEntry; rankScore: number }> = [];

  for (const entry of entries) {
    if (!matchesTypeFilter(entry.type, typeFilter)) continue;
    if (letter) {
      const targetChar = entry.city?.[0]?.toUpperCase() || entry.name[0]?.toUpperCase() || '';
      if (targetChar !== letter && !entry.name.toUpperCase().startsWith(letter)) {
        continue;
      }
    }

    if (tokens.length === 0) {
      scored.push({ entry, rankScore: 0 });
      continue;
    }

    const domainNorm = entry.domain.toLowerCase().replace(/[.-]+/g, ' ');
    const cityNorm = entry.city.toLowerCase();
    const nameNorm = entry.name.toLowerCase();
    const aliasNorm = COURT_TYPE_ALIASES[entry.type] ?? entry.type.toLowerCase();
    const haystack = `${aliasNorm} ${nameNorm} ${domainNorm} ${cityNorm} ${entry.province.toLowerCase()}`;
    const words = haystack.split(/[\s,()]+/).filter(Boolean);

    if (!tokens.every((tok) => haystack.includes(tok))) continue;

    let rankScore = 0;
    const typeLower = entry.type.toLowerCase();
    if (tokens[0] === typeLower) {
      rankScore += 60;
    } else if (typeLower.startsWith(tokens[0])) {
      rankScore += 30;
    }

    const joined = tokens.join(' ');
    if (domainNorm.startsWith(joined)) rankScore += 55;
    else if (domainNorm.includes(joined)) rankScore += 35;

    for (const tok of tokens) {
      if (cityNorm.startsWith(tok)) rankScore += 32;
      else if (words.some((w) => w.startsWith(tok))) rankScore += 18;
      else rankScore += 6;
    }

    scored.push({ entry, rankScore });
  }

  if (tokens.length > 0) {
    scored.sort((a, b) => {
      if (b.rankScore !== a.rankScore) return b.rankScore - a.rankScore;
      return a.entry.name.localeCompare(b.entry.name, 'id');
    });
  }

  return scored.slice(0, limit).map((item) => item.entry);
}

export function getAvailableCourtLetters(
  entries: CourtDirectoryEntry[],
  typeFilter: CourtTypeFilter = 'ALL',
): string[] {
  const letters = new Set<string>();
  for (const entry of entries) {
    if (!matchesTypeFilter(entry.type, typeFilter)) continue;
    const ch = (entry.city?.[0] || entry.name[0] || '').toUpperCase();
    if (/^[A-Z]$/.test(ch)) letters.add(ch);
  }
  return Array.from(letters).sort();
}

export function formatCourtTypeLabel(type: CourtType): string {
  return type;
}
