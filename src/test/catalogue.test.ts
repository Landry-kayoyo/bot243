import { describe, expect, it, vi, afterEach } from 'vitest';
import {
  archiveUrl,
  buildQuery,
  csvFor,
  hasLicense,
  searchRepositories,
  suggestSearchTerms,
  type Repository,
} from '@/lib/catalogue';

const repo: Repository = {
  id: 1, name: 'audit', full_name: 'community/audit', description: 'Projet; "test"',
  stargazers_count: 100, language: 'Python', license: { spdx_id: 'MIT', name: 'MIT License' },
  updated_at: '2026-12-01T12:00:00Z', pushed_at: '2026-12-20T12:00:00Z', created_at: '2025-12-28T12:00:00Z', open_issues_count: 2, html_url: 'https://github.com/community/audit',
  default_branch: 'dev/security', archived: false,
};
afterEach(() => vi.unstubAllGlobals());
describe('Catalogue public', () => {
  it('suggère des recherches pertinentes selon les mots saisis et l’historique', () => {
    expect(suggestSearchTerms('net')).toContain('network scanner');
    expect(suggestSearchTerms('forens')).toContain('digital forensics');
    expect(suggestSearchTerms('osint', ['osint github tools'])).toEqual(
      expect.arrayContaining(['osint github tools', 'OSINT tools', 'OSINT framework']),
    );
    expect(suggestSearchTerms('xyz-inconnu')).toEqual([]);
  });

  it('exclut les archives même lorsque le sujet contient une instruction contraire', () => {
    expect(buildQuery('osint archived:true', 'Python')).toBe('osint archived:false fork:false language:"Python"');
  });
  it('recherche 30 dépôts sans jeton pour le reclassement qualité', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ items: [repo, { ...repo, id: 2, archived: true }], total_count: 2 })));
    vi.stubGlobal('fetch', fetchMock);
    const result = await searchRepositories('osint', 'Python', 1);
    const [url, options] = fetchMock.mock.calls[0] ?? [];
    expect(String(url)).toContain('sort=stars&order=desc');
    expect(String(url)).toContain('per_page=30');
    expect(options.headers).toEqual({ Accept: 'application/vnd.github+json' });
    expect(result.items).toHaveLength(1);
  });
  it('utilise la branche réelle pour un ZIP direct', () => {
    expect(archiveUrl(repo)).toBe('https://codeload.github.com/community/audit/zip/refs/heads/dev%2Fsecurity');
  });
  it('signale une licence absente ou non identifiée', () => {
    expect(hasLicense({ ...repo, license: null })).toBe(false);
    expect(hasLicense({ ...repo, license: { spdx_id: 'NOASSERTION', name: 'Other' } })).toBe(false);
    expect(hasLicense(repo)).toBe(true);
  });
  it('exporte les champs et protège les cellules interprétables comme formules', () => {
    const csv = csvFor([{ ...repo, description: '=COMMAND()' }]);
    expect(csv).toContain('"\'=COMMAND()"');
    expect(csv).toContain('"Téléchargement ZIP"');
    expect(csv).toContain(archiveUrl(repo));
    expect(csvFor([repo])).toContain('"Projet; ""test"""');
  });
  it('explique la limite de requêtes GitHub', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{}', { status: 403, headers: { 'x-ratelimit-remaining': '0' } })));
    expect((await searchRepositories('osint', '', 1)).error).toContain('limite de requêtes GitHub');
  });
  it('retourne un état vide sans erreur lorsque GitHub ne trouve rien', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ items: [], total_count: 0 }))));
    expect(await searchRepositories('sujet-inconnu', '', 1)).toMatchObject({ items: [], total: 0, error: null });
  });
  it('explique un problème de connexion', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    expect((await searchRepositories('osint', '', 1)).error).toContain('Vérifiez votre connexion');
  });
});