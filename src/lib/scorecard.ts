import { queryOptions } from '@tanstack/react-query';

export interface ScorecardCheck {
  name: string;
  score: number;
  reason?: string;
}

export interface ScorecardResult {
  score: number;
  checks: ScorecardCheck[];
  date?: string;
}

/** OpenSSF Scorecard is a public, key-less API; 404 means the project was not evaluated. */
export async function fetchScorecard(
  owner: string,
  repo: string,
  signal?: AbortSignal,
): Promise<ScorecardResult | null> {
  const url = `https://api.securityscorecards.dev/projects/github.com/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;
  let response: Response;
  try {
    response = await fetch(url, {
      headers: { Accept: 'application/json' },
      ...(signal ? { signal } : { signal: AbortSignal.timeout(12000) }),
    });
  } catch {
    throw new Error('Impossible de contacter OpenSSF Scorecard. Vérifiez votre connexion.');
  }

  if (response.status === 404) return null;
  if (!response.ok) throw new Error('Le score OpenSSF est momentanément indisponible. Réessayez plus tard.');

  const data = (await response.json()) as {
    score?: number;
    date?: string;
    checks?: { name?: string; score?: number; reason?: string }[];
  };
  const checks = (Array.isArray(data.checks) ? data.checks : [])
    .filter((check): check is { name: string; score: number; reason?: string } =>
      typeof check.name === 'string' && typeof check.score === 'number',
    )
    .map((check) => ({
      name: check.name,
      score: check.score,
      ...(check.reason ? { reason: check.reason } : {}),
    }));

  return {
    score: typeof data.score === 'number' ? data.score : 0,
    checks,
    ...(data.date ? { date: data.date } : {}),
  };
}

export const scorecardQuery = (owner: string, repo: string) =>
  queryOptions({
    queryKey: ['openssf-scorecard', owner.toLowerCase(), repo.toLowerCase()],
    queryFn: ({ signal }) => fetchScorecard(owner, repo, signal),
    staleTime: 24 * 60 * 60 * 1000,
    gcTime: 7 * 24 * 60 * 60 * 1000,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnMount: false,
  });
