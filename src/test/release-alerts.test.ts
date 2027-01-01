import { describe, expect, it, vi } from 'vitest';
import type { Repository } from '@/lib/catalogue';
import { nextReleaseState, selectFavoritesForReleaseCheck, unreadFavoriteReleases, syncAppBadge, type FavoriteReleaseState } from '@/lib/release-alerts';

const makeRepo = (id: number): Repository => ({
  id,
  name: `projet-${id}`,
  full_name: `org/projet-${id}`,
  description: null,
  stargazers_count: 10,
  language: 'Python',
  license: null,
  updated_at: '2026-01-01T00:00:00Z',
  html_url: `https://github.com/org/projet-${id}`,
  default_branch: 'main',
  archived: false,
});

describe('Alertes de nouvelles versions', () => {
  it('compte uniquement les versions non vues des favoris actuels, sans distinguer la casse', () => {
    const repo = { ...makeRepo(1), full_name: 'ORG/Projet-1' };
    const states = { 'org/projet-1': { tag: 'v2', checkedAt: '', hasNew: true }, 'org/projet-2': { tag: 'v3', checkedAt: '', hasNew: true } };
    expect(unreadFavoriteReleases([repo], states)).toEqual([repo]);
    expect(unreadFavoriteReleases([repo], { ...states, 'org/projet-1': { ...states['org/projet-1'], hasNew: false } })).toEqual([]);
  });

  it('met à jour le badge puis l’efface quand il ne reste plus de notification', async () => {
    const target = { setAppBadge: vi.fn().mockResolvedValue(undefined), clearAppBadge: vi.fn().mockResolvedValue(undefined) };
    await syncAppBadge(target, 2);
    expect(target.setAppBadge).toHaveBeenCalledWith(2);
    await syncAppBadge(target, 0);
    expect(target.clearAppBadge).toHaveBeenCalledOnce();
  });

  it('ne bloque pas les navigateurs sans badge ou avec permission refusée', async () => {
    await expect(syncAppBadge({}, 1)).resolves.toBeUndefined();
    await expect(syncAppBadge({ setAppBadge: vi.fn().mockRejectedValue(new Error('refusé')) }, 1)).resolves.toBeUndefined();
  });
  it('vérifie au plus 15 favoris et respecte la fenêtre de 24 heures', () => {
    const favorites = Array.from({ length: 20 }, (_, index) => makeRepo(index + 1));
    const states: Record<string, FavoriteReleaseState> = {};
    const selected = selectFavoritesForReleaseCheck(favorites, states, null, Date.parse('2026-12-28T00:00:00Z'));
    expect(selected).toHaveLength(15);
    expect(selectFavoritesForReleaseCheck(favorites, states, '2026-12-27T12:00:00Z', Date.parse('2026-12-28T00:00:00Z'))).toEqual([]);
  });

  it('établit une référence silencieuse puis signale un tag différent', () => {
    const first = nextReleaseState(undefined, 'v1.0.0', '2026-12-28T00:00:00Z');
    expect(first.hasNew).toBe(false);
    const changed = nextReleaseState(first, 'v1.1.0', '2026-12-29T00:00:00Z');
    expect(changed).toMatchObject({ tag: 'v1.1.0', hasNew: true });
    expect(nextReleaseState(changed, 'v1.1.0', '2026-12-30T00:00:00Z').hasNew).toBe(true);
  });

  it('gère les dépôts sans release', () => {
    expect(nextReleaseState(undefined, null, '2026-12-28T00:00:00Z')).toEqual({ tag: null, checkedAt: '2026-12-28T00:00:00Z', hasNew: false });
  });
});
