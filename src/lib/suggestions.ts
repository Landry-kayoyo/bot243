import Fuse from 'fuse.js';
import type { Repository } from './catalogue';

export type SuggestionKind = 'history' | 'category' | 'project';
export type MatchRange = [number, number];

export interface SearchSuggestion {
  id: string;
  kind: SuggestionKind;
  name: string;
  query: string;
  owner: string;
  stars: number | null;
  repo: Repository | null;
  nameMatches: MatchRange[];
  ownerMatches: MatchRange[];
  keywordsMatches: MatchRange[];
}

interface Candidate {
  id: string;
  kind: SuggestionKind;
  name: string;
  query: string;
  owner: string;
  keywords: string;
  stars: number | null;
  repo: Repository | null;
}

type Match = { key?: string; indices: readonly [number, number][] };

export const SEARCH_CATEGORIES = [
  { name: 'OSINT', query: 'osint' },
  { name: 'Forensics', query: 'forensics' },
  { name: 'Réseau', query: 'network security' },
  { name: 'Web', query: 'web security' },
  { name: 'Firewall', query: 'firewall' },
  { name: 'Recon', query: 'recon' },
  { name: 'Cloud', query: 'cloud security' },
  { name: 'Malware', query: 'malware analysis' },
] as const;

const normalize = (value: string) =>
  value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

function rangesFor(matches: readonly Match[] | undefined, key: string): MatchRange[] {
  return (matches ?? [])
    .filter((match) => match.key === key)
    .flatMap((match) => match.indices.map(([start, end]) => [start, end] as MatchRange));
}

function emptyHistory(history: string[], limit: number): SearchSuggestion[] {
  const seen = new Set<string>();
  const suggestions: SearchSuggestion[] = [];
  for (const term of history) {
    const key = normalize(term.trim());
    if (!key || seen.has(key)) continue;
    seen.add(key);
    suggestions.push({
      id: `history:${key}`,
      kind: 'history',
      name: term,
      query: term,
      owner: '',
      stars: null,
      repo: null,
      nameMatches: [],
      ownerMatches: [],
      keywordsMatches: [],
    });
    if (suggestions.length === limit) break;
  }
  return suggestions;
}

export function buildSearchSuggestions(
  input: string,
  history: string[],
  repositories: Repository[],
  remoteRepositories: Repository[] = [],
  limit = 8,
): SearchSuggestion[] {
  const cappedLimit = Math.min(8, Math.max(0, limit));
  const query = input.trim();
  if (!cappedLimit) return [];
  if (!query) return emptyHistory(history, cappedLimit);

  const candidates: Candidate[] = [];
  const textSeen = new Set<string>();
  const repositorySeen = new Set<string>();

  const addText = (kind: 'history' | 'category', name: string, searchQuery: string, keywords = '') => {
    const key = normalize(name);
    if (!key || textSeen.has(key)) return;
    textSeen.add(key);
    candidates.push({
      id: `${kind}:${key}`,
      kind,
      name,
      query: searchQuery,
      owner: '',
      keywords,
      stars: null,
      repo: null,
    });
  };

  for (const term of history) addText('history', term, term);
  for (const category of SEARCH_CATEGORIES) {
    addText('category', category.name, category.query, category.query);
  }

  const addRepository = (repo: Repository) => {
    if (repo.archived || !repo.full_name || !repo.name) return;
    const key = repo.full_name.toLowerCase();
    if (repositorySeen.has(key)) return;
    repositorySeen.add(key);
    const [owner = ''] = repo.full_name.split('/');
    candidates.push({
      id: `project:${key}`,
      kind: 'project',
      name: repo.name,
      query: repo.name,
      owner,
      keywords: repo.full_name,
      stars: repo.stargazers_count ?? 0,
      repo,
    });
  };

  repositories.forEach(addRepository);
  remoteRepositories.forEach(addRepository);

  const fuse = new Fuse(candidates, {
    keys: [
      { name: 'name', weight: 0.65 },
      { name: 'owner', weight: 0.2 },
      { name: 'keywords', weight: 0.35 },
    ],
    includeMatches: true,
    ignoreLocation: true,
    threshold: 0.38,
    minMatchCharLength: 1,
  });

  return fuse.search(query, { limit: cappedLimit }).map(({ item, matches }) => ({
    id: item.id,
    kind: item.kind,
    name: item.name,
    query: item.query,
    owner: item.owner,
    stars: item.stars,
    repo: item.repo,
    nameMatches: rangesFor(matches, 'name'),
    ownerMatches: rangesFor(matches, 'owner'),
    keywordsMatches: rangesFor(matches, 'keywords'),
  }));
}
