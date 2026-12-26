import { queryOptions } from '@tanstack/react-query';
import { searchRepositories, type Repository, type SearchResult } from './catalogue';
export function parseGithubLink(text: string): { owner: string; repo: string } | null {
  try { const u = new URL(text.trim()); if (u.protocol !== 'https:' || u.hostname !== 'github.com' || u.username || u.password) return null;
    const [owner, raw] = u.pathname.split('/').filter(Boolean); const repo = raw?.replace(/\.git$/, '');
    if (!owner || !repo || !/^[a-zA-Z0-9-]+$/.test(owner) || !/^[\w.-]+$/.test(repo) || repo === '.' || repo === '..') return null;
    return { owner, repo };
  } catch { return null; }
}
export function isLink(text: string) { return /^(https?:\/\/|github\.com|www\.)/i.test(text.trim()); }
export function safeUrl(url: string | null | undefined) { try { const u = new URL(url ?? ''); return ['https:', 'http:'].includes(u.protocol) && !u.username && !u.password ? u.href : null; } catch { return null; } }
export function fileSize(bytes: number | undefined) { if (bytes === undefined) return 'Taille non fournie'; return bytes < 1048576 ? `${(bytes / 1024).toFixed(1)} Ko` : `${(bytes / 1048576).toFixed(1)} Mo`; }
export function githubError(status: number, headers: Headers) {
 if (status === 403 || status === 429) { const reset = headers.get('x-ratelimit-reset'); return `La limite de requêtes GitHub est atteinte. ${reset ? `Réessayez après ${new Date(Number(reset) * 1000).toLocaleString('fr-FR', { timeZone: 'UTC' })} UTC.` : 'Réessayez dans quelques minutes.'}`; }
 return status === 404 ? 'Dépôt privé ou introuvable. Vérifiez le lien et son accès public.' : 'GitHub est momentanément indisponible. Réessayez.';
}
async function api<T>(path: string, accept = 'application/vnd.github+json'): Promise<T> {
 let response: Response;
 try { response = await fetch(`https://api.github.com/repos/${path}`, { headers: { Accept: accept }, signal: AbortSignal.timeout(12000) }); }
 catch { throw new Error('Impossible de contacter GitHub. Vérifiez votre connexion puis réessayez.'); }
 if (!response.ok) throw new Error(githubError(response.status, response.headers));
 return (accept === 'application/vnd.github.raw+json' ? response.text() : response.json()) as Promise<T>;
}
const path = (owner: string, repo: string) => `${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;
export const detailQuery = (owner: string, repo: string) => queryOptions({ queryKey: ['project', owner, repo], queryFn: () => api<Repository>(path(owner, repo)), staleTime: 300000, retry: false });
export interface Readme { content: string; path: string }
export const readmeQuery = (owner: string, repo: string) => queryOptions({ queryKey: ['readme', owner, repo], queryFn: async () => { const data = await api<{ content: string; path: string }>(`${path(owner,repo)}/readme`); const bytes = Uint8Array.from(atob(data.content.replace(/\s/g,'')), c => c.charCodeAt(0)); return { content: new TextDecoder().decode(bytes), path: data.path }; }, staleTime: 600000, retry: false });
export interface Release { id: number; name: string | null; tag_name: string; body: string | null; published_at: string; html_url: string; assets: { id: number; name: string; size: number; browser_download_url: string }[] }
export const releasesQuery = (owner: string, repo: string) => queryOptions({ queryKey: ['releases', owner, repo], queryFn: () => api<Release[]>(`${path(owner,repo)}/releases?per_page=30`), staleTime: 600000, retry: false });
export const langQuery = (owner: string, repo: string) => queryOptions({ queryKey: ['languages', owner, repo], queryFn: () => api<Record<string, number>>(`${path(owner,repo)}/languages`), staleTime: 600000, retry: false });
export const resultsQuery = (q: string, language: string, pages: number, sort: string, skip = false) => queryOptions({ queryKey: ['search', q, language, pages, sort, skip], queryFn: async (): Promise<SearchResult> => {
 if (skip) return { items: [], total: 0, error: null, remaining: null };
 const items: Repository[] = []; let last: SearchResult = { items, total: 0, error: null, remaining: null };
 for (let p = 1; p <= pages; p++) { last = await searchRepositories(q, language, p, sort); if (last.error) break; items.push(...last.items); if (p * 12 >= Math.min(last.total, 1000)) break; }
 return { ...last, items: [...new Map(items.map(r => [r.id,r])).values()] };
}, staleTime: 300000, retry: false, refetchOnWindowFocus: false });
export function metadata(title: string, description: string) { return { meta: [{ title: `${title} — KaliScope` }, { name: 'description', content: description }, { property: 'og:title', content: title }, { property: 'og:description', content: description }, { property: 'og:type', content: 'website' }, { name: 'twitter:card', content: 'summary_large_image' }] }; }
