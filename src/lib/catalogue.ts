import { queryOptions } from '@tanstack/react-query';

export interface Repository {
  id: number; name: string; full_name: string; description: string | null;
  stargazers_count: number; language: string | null; license: { spdx_id: string; name: string } | null;
  updated_at: string; html_url: string; default_branch: string; archived: boolean; topics?: string[]; size?: number; open_issues_count?: number; created_at?: string; pushed_at?: string; homepage?: string | null;
  owner?: { login: string; avatar_url?: string; html_url?: string; type?: string };
}
export interface SearchResult { items: Repository[]; total: number; error: string | null; remaining: string | null }
export const languages = ['Python', 'Go', 'Rust', 'C', 'C++', 'JavaScript', 'TypeScript', 'Shell', 'Java', 'Ruby'];
export interface DomainOption {
  id: string;
  label: string;
  query: string;
}
export const DOMAINS: DomainOption[] = [
  { id: 'cybersecurite', label: 'Cybersécurité', query: 'topic:pentesting' },
  { id: 'web', label: 'Développement web', query: 'topic:web-development' },
  { id: 'mobile', label: 'Applications mobiles', query: 'topic:mobile-app' },
  { id: 'reseaux', label: 'Réseaux', query: 'topic:networking' },
  { id: 'ia', label: 'IA & Machine Learning', query: 'topic:machine-learning' },
  { id: 'devops', label: 'DevOps & Cloud', query: 'topic:devops' },
  { id: 'donnees', label: 'Bases de données', query: 'topic:database' },
  { id: 'systeme', label: 'Système & CLI', query: 'topic:cli' },
  { id: 'jeux', label: 'Jeux vidéo', query: 'topic:game-development' },
  { id: 'api', label: 'API & Backend', query: 'topic:api' },
];
export function getDomainOption(id: string): DomainOption | undefined {
  return DOMAINS.find((d) => d.id === id);
}
const SEARCH_SUGGESTIONS = [
  'OSINT tools',
  'OSINT framework',
  'social media OSINT',
  'digital forensics',
  'disk forensics',
  'memory forensics',
  'network scanner',
  'network monitoring',
  'packet analysis',
  'web security scanner',
  'web vulnerability scanner',
  'penetration testing',
  'vulnerability scanner',
  'firewall tools',
  'cloud security',
  'malware analysis',
  'threat intelligence',
  'password auditing',
  'reverse engineering',
  'wireless security',
  'bug bounty tools',
  'container security',
  'cryptography tools',
  'incident response',
];

export function suggestSearchTerms(input: string, history: string[] = [], limit = 6): string[] {
  const normalize = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const query = normalize(input.trim());
  const recent = history.filter((term) => !query || normalize(term).includes(query));
  if (!query) return recent.slice(0, limit);

  const words = query.split(/\s+/).filter(Boolean);
  const matchingTopics = SEARCH_SUGGESTIONS.filter((term) => {
    const candidateWords = normalize(term).split(/\s+/);
    return words.every((word) => candidateWords.some((candidate) => candidate.startsWith(word)));
  }).sort((a, b) => Number(normalize(b).startsWith(query)) - Number(normalize(a).startsWith(query)));

  return [...new Set([...recent, ...matchingTopics])].slice(0, limit);
}

export function buildQuery(subject: string, language: string, domain = '') {
  const clean = subject.replace(/(?:archived|sort|fork|language):\S+/gi, '').trim();
  const domainQuery = getDomainOption(domain)?.query ?? '';
  const parts = [clean, domainQuery].filter(Boolean);
  const base = parts.length ? parts.join(' ') : 'topic:pentesting';
  return `${base} archived:false fork:false${languages.includes(language) ? ` language:"${language}"` : ''}`;
}
export function archiveUrl(repo: Pick<Repository, 'full_name' | 'default_branch'>) {
  return `https://codeload.github.com/${repo.full_name.split('/').map(encodeURIComponent).join('/')}/zip/refs/heads/${encodeURIComponent(repo.default_branch)}`;
}
export function hasLicense(repo: Repository) { return Boolean(repo.license && repo.license.spdx_id !== 'NOASSERTION' && repo.license.spdx_id !== 'NONE'); }
export function csvFor(repos: Repository[]) {
  const cell = (value: unknown) => {
    let text = String(value ?? '');
    if (/^[=+@\-\t\r]/.test(text)) text = `'${text}`;
    return `"${text.replaceAll('"', '""')}"`;
  };
  const rows = repos.map(r => [r.full_name, r.description, r.stargazers_count, r.language, hasLicense(r) ? r.license?.spdx_id : 'Licence non détectée', r.updated_at, r.html_url, archiveUrl(r)]);
  return '\uFEFF' + [['Dépôt', 'Description', 'Étoiles', 'Langage', 'Licence', 'Dernière mise à jour', 'GitHub', 'Téléchargement ZIP'], ...rows].map(row => row.map(cell).join(';')).join('\r\n');
}
export async function searchRepositories(subject: string, language: string, page: number, sort = 'stars', domain = ''): Promise<SearchResult> {
  try {
    const params = new URLSearchParams({ q: buildQuery(subject, language, domain), ...(sort === 'relevance' ? {} : { sort: sort === 'updated' ? 'updated' : 'stars', order: 'desc' }), per_page: '12', page: String(page) });
    const headers: Record<string, string> = { Accept: 'application/vnd.github+json' };
    if (typeof window === 'undefined') headers['User-Agent'] = 'KaliScope-Catalogue/1.0';
    const response = await fetch(`https://api.github.com/search/repositories?${params}`, { headers, signal: AbortSignal.timeout(12000) });
    const remaining = response.headers.get('x-ratelimit-remaining');
    if (!response.ok) {
      const reset = response.headers.get('x-ratelimit-reset');
      const time = reset ? new Date(Number(reset) * 1000).toLocaleString('fr-FR') + ' (heure locale)' : null;
      return { items: [], total: 0, remaining, error: response.status === 403 || response.status === 429 ? `La limite de requêtes GitHub est atteinte. ${time ? `Réessayez après ${time}.` : 'Patientez quelques minutes avant de réessayer.'}` : response.status === 422 ? 'Cette recherche n’est pas valide. Essayez un sujet plus simple.' : 'GitHub est momentanément indisponible. Réessayez dans quelques instants.' };
    }
    const data = await response.json() as { items: Repository[]; total_count: number };
    return { items: data.items.filter(r => !r.archived), total: data.total_count, remaining, error: null };
  } catch {
    return { items: [], total: 0, remaining: null, error: 'Impossible de contacter GitHub. Vérifiez votre connexion puis réessayez.' };
  }
}
export const repositoryQuery = (q: string, language: string, page: number, domain = '') => queryOptions({
  queryKey: ['repositories', q, language, page, domain], queryFn: () => searchRepositories(q, language, page, 'stars', domain),
  staleTime: 5 * 60 * 1000, retry: false, refetchOnWindowFocus: false,
});
