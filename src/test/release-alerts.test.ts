import { describe, expect, it } from 'vitest';
import type { Repository } from '@/lib/catalogue';
import { nextReleaseState, selectFavoritesForReleaseCheck, type FavoriteReleaseState } from '@/lib/release-alerts';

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
