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

function matchesTypeFilter(type: CourtType, filter: CourtTypeFilter): boolean {
  if (filter === 'ALL') return true;
  if (filter === 'PA_MS') return type === 'PA' || type === 'MS';
  return type === filter;
}

export function searchCourts(
  entries: CourtDirectoryEntry[],
  options: SearchCourtsOptions = {},
): CourtDirectoryEntry[] {
  const query = (options.query ?? '').trim().toLowerCase();
  const typeFilter = options.typeFilter ?? 'ALL';
  const letter = (options.letter ?? '').trim().toUpperCase();
  const limit = options.limit ?? 40;

  const matches = entries.filter((entry) => {
    if (!matchesTypeFilter(entry.type, typeFilter)) return false;
    if (letter) {
      const targetChar = entry.city?.[0]?.toUpperCase() || entry.name[0]?.toUpperCase() || '';
      if (targetChar !== letter && !entry.name.toUpperCase().startsWith(letter)) {
        return false;
      }
    }
    if (!query) return true;
    const haystack = `${entry.name} ${entry.domain} ${entry.city} ${entry.province} ${entry.type}`.toLowerCase();
    return haystack.includes(query);
  });

  return matches.slice(0, limit);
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
