import { describe, expect, it, vi, afterEach } from 'vitest';
import type { Repository } from '@/lib/catalogue';
import { searchRepositorySuggestions } from '@/lib/github';
import { buildSearchSuggestions } from '@/lib/suggestions';

const repo: Repository = {
  id: 1,
  name: 'nmap',
  full_name: 'nmap/nmap',
  description: null,
  stargazers_count: 10000,
  language: 'C',
  license: { spdx_id: 'GPL-2.0', name: 'GNU GPL v2' },
  updated_at: '2026-12-01T12:00:00Z',
  html_url: 'https://github.com/nmap/nmap',
  default_branch: 'master',
  archived: false,
};

afterEach(() => vi.unstubAllGlobals());

describe('Suggestions de recherche', () => {
  it('affiche les huit dernières recherches lorsque le champ est vide', () => {
    const history = ['un', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit', 'neuf'];
    const suggestions = buildSearchSuggestions('', history, []);
    expect(suggestions).toHaveLength(8);
    expect(suggestions.map((item) => item.name)).toEqual(history.slice(0, 8));
  });

  it('tolère une petite faute et propose les catégories locales', () => {
    const suggestions = buildSearchSuggestions('netwrok', [], []);
    expect(suggestions.some((item) => item.query === 'network security')).toBe(true);
  });

  it('fusionne les projets sans doublon et conserve leurs informations', () => {
    const suggestions = buildSearchSuggestions('nmap', [], [repo], [{ ...repo }]);
    expect(suggestions).toHaveLength(1);
    expect(suggestions[0]).toMatchObject({ kind: 'project', name: 'nmap', owner: 'nmap', stars: 10000 });
    expect(suggestions[0]?.nameMatches.length).toBeGreaterThan(0);
  });

  it('ne dépasse jamais huit suggestions', () => {
    const repositories = Array.from({ length: 12 }, (_, id) => ({
      ...repo,
      id,
      name: `nmap-${id}`,
      full_name: `nmap/nmap-${id}`,
    }));
    expect(buildSearchSuggestions('nmap', [], repositories)).toHaveLength(8);
  });

  it('recherche les dépôts par nom sans jeton et exclut les archives', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ items: [repo, { ...repo, id: 2, archived: true }] })),
    );
    vi.stubGlobal('fetch', fetchMock);
    const controller = new AbortController();
    await expect(searchRepositorySuggestions('nma', controller.signal)).resolves.toEqual([repo]);
    const [url, options] = fetchMock.mock.calls[0] ?? [];
    expect(String(url)).toContain('nma+in%3Aname+archived%3Afalse+fork%3Afalse');
    expect(options.headers).toEqual({ Accept: 'application/vnd.github+json' });
  });

  it('ignore une limite GitHub pour laisser les suggestions locales continuer', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{}', { status: 403 })));
    await expect(searchRepositorySuggestions('nmap', new AbortController().signal)).resolves.toEqual([]);
  });

  it('propage l’annulation pour ignorer une réponse devenue inutile', async () => {
    const controller = new AbortController();
    controller.abort();
    const error = new Error('Requête annulée');
    error.name = 'AbortError';
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(error));
    await expect(searchRepositorySuggestions('nmap', controller.signal)).rejects.toThrow('Requête annulée');
  });
});
