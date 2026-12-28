import { queryOptions, type QueryClient } from '@tanstack/react-query';
import { rankRepositoriesByQuality, searchRepositories, type Repository, type SearchResult } from './catalogue';

export interface RateLimitState {
  remaining: number | null;
  limit: number | null;
  resetAt: string | null;
}

let rateLimitState: RateLimitState = { remaining: null, limit: null, resetAt: null };
const rateLimitListeners = new Set<() => void>();

export function recordRateLimit(headers: Headers) {
  const rem = headers.get('x-ratelimit-remaining');
  const lim = headers.get('x-ratelimit-limit');
  const reset = headers.get('x-ratelimit-reset');
  if (rem === null) return;
  const remaining = Number(rem);
  if (!Number.isFinite(remaining)) return;
  const limit = lim !== null && Number.isFinite(Number(lim)) ? Number(lim) : null;
  const resetAt = reset
    ? new Date(Number(reset) * 1000).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
    : null;
  rateLimitState = { remaining, limit, resetAt };
  rateLimitListeners.forEach((fn) => fn());
}

export function getRateLimit(): RateLimitState {
  return rateLimitState;
}

export function subscribeRateLimit(listener: () => void): () => void {
  rateLimitListeners.add(listener);
  return () => rateLimitListeners.delete(listener);
}

export class GithubApiError extends Error {
  status: number;
  isRateLimit: boolean;
  resetAt: string | null;

  constructor(message: string, status: number, resetAt: string | null = null) {
    super(message);
    this.name = 'GithubApiError';
    this.status = status;
    this.isRateLimit = status === 403 || status === 429;
    this.resetAt = resetAt;
  }
}

export function parseGithubLink(text: string): { owner: string; repo: string } | null {
  try {
    const u = new URL(text.trim());
    if (u.protocol !== 'https:' || u.hostname !== 'github.com' || u.username || u.password) return null;
    const [owner, raw] = u.pathname.split('/').filter(Boolean);
    const repo = raw?.replace(/\.git$/, '');
    if (!owner || !repo || !/^[a-zA-Z0-9-]+$/.test(owner) || !/^[\w.-]+$/.test(repo) || repo === '.' || repo === '..') return null;
    return { owner, repo };
  } catch {
    return null;
  }
}

export function isLink(text: string) {
  return /^(https?:\/\/|github\.com|www\.)/i.test(text.trim());
}

export function safeUrl(url: string | null | undefined) {
  try {
    const u = new URL(url ?? '');
    return ['https:', 'http:'].includes(u.protocol) && !u.username && !u.password ? u.href : null;
  } catch {
    return null;
  }
}

export function fileSize(bytes: number | undefined) {
  if (bytes === undefined) return 'Taille non fournie';
  if (bytes < 1024) return `${bytes} o`;
  return bytes < 1048576 ? `${(bytes / 1024).toFixed(1)} Ko` : `${(bytes / 1048576).toFixed(1)} Mo`;
}

export function githubError(status: number, headers: Headers): GithubApiError {
  if (status === 403 || status === 429) {
    const reset = headers.get('x-ratelimit-reset');
    const resetAt = reset ? new Date(Number(reset) * 1000).toLocaleString('fr-FR') + ' (heure locale)' : null;
    return new GithubApiError(
      `La limite de requêtes GitHub est atteinte. ${resetAt ? `Réessayez après ${resetAt}.` : 'Réessayez dans quelques minutes.'}`,
      status,
      resetAt,
    );
  }
  if (status === 404) {
    return new GithubApiError('Dépôt privé ou introuvable. Vérifiez le lien et son accès public.', status);
  }
  return new GithubApiError('GitHub est momentanément indisponible. Réessayez.', status);
}

function requestHeaders(accept: string): Record<string, string> {
  const headers: Record<string, string> = { Accept: accept };
  // GitHub REST API rejects server-side requests without a User-Agent header with 403.
  if (typeof window === 'undefined') {
    headers['User-Agent'] = 'KaliScope-Catalogue/1.0';
  }
  return headers;
}

async function api<T>(path: string, accept = 'application/vnd.github+json'): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`https://api.github.com/repos/${path}`, {
      headers: requestHeaders(accept),
      signal: AbortSignal.timeout(12000),
    });
  } catch {
    throw new GithubApiError('Impossible de contacter GitHub. Vérifiez votre connexion puis réessayez.', 0);
  }
  recordRateLimit(response.headers);
  if (!response.ok) throw githubError(response.status, response.headers);
  return (accept === 'application/vnd.github.raw+json' ? response.text() : response.json()) as Promise<T>;
}

const path = (owner: string, repo: string) => `${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;

async function userApi<T>(userPath: string): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`https://api.github.com/users/${userPath}`, {
      headers: requestHeaders('application/vnd.github+json'),
      signal: AbortSignal.timeout(12000),
    });
  } catch {
    throw new GithubApiError('Impossible de contacter GitHub. Vérifiez votre connexion puis réessayez.', 0);
  }
  recordRateLimit(response.headers);
  if (response.status === 404) {
    throw new GithubApiError('Profil GitHub introuvable ou indisponible.', 404);
  }
  if (!response.ok) throw githubError(response.status, response.headers);
  return response.json() as Promise<T>;
}

export interface GithubUser {
  login: string;
  id: number;
  avatar_url: string;
  html_url: string;
  type: 'User' | 'Organization' | string;
  name: string | null;
  company: string | null;
  blog: string | null;
  location: string | null;
  bio: string | null;
  public_repos: number;
  followers: number;
  following: number;
  created_at: string;
}

export const userQuery = (username: string) =>
  queryOptions({
    queryKey: ['github-user', username.toLowerCase()],
    queryFn: () => userApi<GithubUser>(encodeURIComponent(username)),
    staleTime: 1_800_000,
    gcTime: 3_600_000,
    retry: false,
    refetchOnWindowFocus: false,
  });

export const userReposQuery = (username: string, page = 1, perPage = 100) =>
  queryOptions({
    queryKey: ['github-user-repos', username.toLowerCase(), page, perPage],
    queryFn: () =>
      userApi<Repository[]>(
        `${encodeURIComponent(username)}/repos?per_page=${perPage}&page=${page}&sort=updated&type=owner`,
      ),
    staleTime: 900_000,
    gcTime: 3_600_000,
    retry: false,
    refetchOnWindowFocus: false,
  });

/**
 * Look up a repository that may already be present in any cached search query
 * so navigating to the detail page can render immediately while refreshing.
 */
export function findCachedRepository(queryClient: QueryClient, owner: string, repo: string): Repository | undefined {
  const target = `${owner}/${repo}`.toLowerCase();
  const direct = queryClient.getQueryData<Repository>(['project', owner, repo]);
  if (direct) return direct;

  const searches = queryClient.getQueriesData<SearchResult>({ queryKey: ['search'] });
  for (const [, result] of searches) {
    const match = result?.items?.find((item) => item.full_name.toLowerCase() === target);
    if (match) return match;
  }
  return undefined;
}

export const detailQuery = (owner: string, repo: string) =>
  queryOptions({
    queryKey: ['project', owner, repo],
    queryFn: () => api<Repository>(path(owner, repo)),
    staleTime: 1_800_000,
    gcTime: 3_600_000,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnMount: false,
  });

export interface Readme {
  content: string;
  path: string;
}

export const readmeQuery = (owner: string, repo: string) =>
  queryOptions({
    queryKey: ['readme', owner, repo],
    queryFn: async (): Promise<Readme | null> => {
      try {
        const data = await api<{ content: string; path: string }>(`${path(owner, repo)}/readme`);
        const bytes = Uint8Array.from(atob(data.content.replace(/\s/g, '')), (c) => c.charCodeAt(0));
        return { content: new TextDecoder().decode(bytes), path: data.path };
      } catch (err) {
        if (err instanceof GithubApiError && err.status === 404) return null;
        throw err;
      }
    },
    staleTime: 1_800_000,
    gcTime: 3_600_000,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnMount: false,
  });

export interface Release {
  id: number;
  name: string | null;
  tag_name: string;
  body: string | null;
  published_at: string;
  html_url: string;
  assets: { id: number; name: string; size: number; browser_download_url: string }[];
}

export const releasesQuery = (owner: string, repo: string) =>
  queryOptions({
    queryKey: ['releases', owner, repo],
    queryFn: () => api<Release[]>(`${path(owner, repo)}/releases?per_page=30`),
    staleTime: 1_800_000,
    gcTime: 3_600_000,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnMount: false,
  });

export async function fetchLatestRelease(owner: string, repo: string): Promise<Release | null> {
  try {
    return await api<Release>(`${path(owner, repo)}/releases/latest`);
  } catch (error) {
    if (error instanceof GithubApiError && error.status === 404) return null;
    throw error;
  }
}

export const langQuery = (owner: string, repo: string) =>
  queryOptions({
    queryKey: ['languages', owner, repo],
    queryFn: () => api<Record<string, number>>(`${path(owner, repo)}/languages`),
    staleTime: 1_800_000,
    gcTime: 3_600_000,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnMount: false,
  });

export interface TreeEntry {
  path: string;
  type: 'blob' | 'tree' | string;
  size?: number;
}

export interface RepoTree {
  entries: TreeEntry[];
  truncated: boolean;
}

export const treeQuery = (owner: string, repo: string, branch: string) =>
  queryOptions({
    queryKey: ['tree', owner, repo, branch],
    queryFn: async (): Promise<RepoTree> => {
      const data = await api<{ tree?: TreeEntry[]; truncated?: boolean }>(
        `${path(owner, repo)}/git/trees/${encodeURIComponent(branch)}?recursive=1`,
      );
      return {
        entries: Array.isArray(data.tree) ? data.tree : [],
        truncated: Boolean(data.truncated),
      };
    },
    staleTime: 1_800_000,
    gcTime: 3_600_000,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnMount: false,
  });

export const rawFileUrl = (owner: string, repo: string, branch: string, filePath: string) =>
  `https://raw.githubusercontent.com/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/${encodeURIComponent(branch)}/${filePath
    .split('/')
    .map(encodeURIComponent)
    .join('/')}`;

export async function fetchRawText(url: string): Promise<string> {
  let response: Response;
  try {
    response = await fetch(url, { signal: AbortSignal.timeout(12000) });
  } catch {
    throw new GithubApiError('Impossible de charger le fichier. Vérifiez votre connexion.', 0);
  }
  if (!response.ok) {
    throw new GithubApiError('Impossible d’afficher ce fichier depuis GitHub.', response.status);
  }
  return response.text();
}

export const resultsQuery = (q: string, language: string, pages: number, sort: string, skip = false, domain = '') =>
  queryOptions({
    queryKey: ['search', q, language, pages, sort, skip, domain],
    queryFn: async (): Promise<SearchResult> => {
      if (skip) return { items: [], total: 0, error: null, remaining: null };
      const items: Repository[] = [];
      let last: SearchResult = { items, total: 0, error: null, remaining: null };
      for (let p = 1; p <= pages; p++) {
        last = await searchRepositories(q, language, p, sort, domain);
        if (last.error) break;
        items.push(...last.items);
        if (p * 30 >= Math.min(last.total, 1000)) break;
      }
      const uniqueItems = [...new Map(items.map((r) => [r.id, r])).values()];
      return { ...last, items: sort === 'quality' ? rankRepositoriesByQuality(uniqueItems) : uniqueItems };
    },
    staleTime: 300000,
    retry: false,
    refetchOnWindowFocus: false,
  });

export async function searchRepositorySuggestions(term: string, signal: AbortSignal): Promise<Repository[]> {
  const clean = term
    .replace(/\b[\w-]+:\S+/g, ' ')
    .replace(/["']/g, ' ')
    .trim()
    .slice(0, 100);
  if (clean.length < 3) return [];

  const params = new URLSearchParams({
    q: `${clean} in:name archived:false fork:false`,
    sort: 'stars',
    order: 'desc',
    per_page: '8',
    page: '1',
  });

  try {
    const response = await fetch(`https://api.github.com/search/repositories?${params}`, {
      headers: requestHeaders('application/vnd.github+json'),
      signal,
    });
    if (!response.ok) return [];
    const data = (await response.json()) as { items?: Repository[] };
    if (signal.aborted) signal.throwIfAborted();
    return (Array.isArray(data.items) ? data.items : []).filter((repo) => !repo.archived).slice(0, 8);
  } catch (error) {
    if (signal.aborted || (error instanceof Error && error.name === 'AbortError')) throw error;
    // Local suggestions remain useful when GitHub is unavailable or rate-limited.
    return [];
  }
}

export const repositorySuggestionsQuery = (term: string) =>
  queryOptions({
    queryKey: ['repository-suggestions', term.trim().toLowerCase()],
    queryFn: ({ signal }) => searchRepositorySuggestions(term, signal),
    staleTime: 300000,
    gcTime: 3600000,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnMount: false,
  });

export function metadata(title: string, description: string) {
  return {
    meta: [
      { title: `${title} — Vector` },
      { name: 'description', content: description },
      { property: 'og:title', content: title },
      { property: 'og:description', content: description },
      { property: 'og:type', content: 'website' },
      { name: 'twitter:card', content: 'summary_large_image' },
    ],
  };
}
