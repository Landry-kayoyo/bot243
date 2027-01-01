import type { Repository } from './catalogue';

export interface FavoriteReleaseState {
  tag: string | null;
  checkedAt: string;
  hasNew: boolean;
}

export const RELEASE_CHECK_INTERVAL = 24 * 60 * 60 * 1000;
export const RELEASE_CHECK_LIMIT = 15;

/** Only unread releases of current favorites contribute to the app badge. */
export function unreadFavoriteReleases(favorites: Repository[], states: Record<string, FavoriteReleaseState>) {
  return favorites.filter(repo => states[repo.full_name.toLowerCase()]?.hasNew);
}

export interface AppBadgeTarget {
  setAppBadge?: (count: number) => Promise<void>;
  clearAppBadge?: () => Promise<void>;
}

/** Unsupported devices and permission errors must not interrupt discovery. */
export async function syncAppBadge(target: AppBadgeTarget, count: number) {
  try {
    if (count > 0) await target.setAppBadge?.(count);
    else await target.clearAppBadge?.();
  } catch {
    // The local notification centre remains available on every browser.
  }
}

/** Select at most 15 favorites, prioritizing those never checked or least recently checked. */
export function selectFavoritesForReleaseCheck(
  favorites: Repository[],
  states: Record<string, FavoriteReleaseState>,
  lastCheckAt: string | null,
  now = Date.now(),
): Repository[] {
  const lastCheck = lastCheckAt ? Date.parse(lastCheckAt) : Number.NaN;
  if (Number.isFinite(lastCheck) && now - lastCheck < RELEASE_CHECK_INTERVAL) return [];

  return [...favorites]
    .sort((a, b) => {
      const aTime = Date.parse(states[a.full_name.toLowerCase()]?.checkedAt ?? '') || 0;
      const bTime = Date.parse(states[b.full_name.toLowerCase()]?.checkedAt ?? '') || 0;
      return aTime - bTime || a.full_name.localeCompare(b.full_name);
    })
    .slice(0, RELEASE_CHECK_LIMIT);
}

/** Keep the latest known tag locally and only announce changes after the first baseline check. */
export function nextReleaseState(
  previous: FavoriteReleaseState | undefined,
  latestTag: string | null,
  checkedAt: string,
): FavoriteReleaseState {
  if (!latestTag) {
    return previous
      ? { ...previous, checkedAt }
      : { tag: null, checkedAt, hasNew: false };
  }

  if (!previous) return { tag: latestTag, checkedAt, hasNew: false };
  if (previous.tag === latestTag) return { ...previous, checkedAt };
  return { tag: latestTag, checkedAt, hasNew: true };
}
