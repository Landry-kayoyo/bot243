import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchScorecard } from '@/lib/scorecard';

afterEach(() => vi.unstubAllGlobals());

describe('OpenSSF Scorecard', () => {
  it('distingue un dépôt non évalué', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{}', { status: 404 })));
    await expect(fetchScorecard('org', 'projet')).resolves.toBeNull();
  });

  it('lit la note et les contrôles sans clé API', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ score: 5.4, checks: [{ name: 'Maintained', score: 8, reason: 'Actif' }] })));
    vi.stubGlobal('fetch', fetchMock);
    await expect(fetchScorecard('sherlock-project', 'sherlock')).resolves.toMatchObject({ score: 5.4 });
    const [url, options] = fetchMock.mock.calls[0] ?? [];
    expect(String(url)).toBe('https://api.securityscorecards.dev/projects/github.com/sherlock-project/sherlock');
    expect(options.headers).toEqual({ Accept: 'application/json' });
  });
});
