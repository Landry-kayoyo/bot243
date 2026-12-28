import { describe, expect, it, vi, afterEach } from 'vitest';
import type { Repository } from '@/lib/catalogue';
import { buildTopicCoOccurrence, rankSimilarRepositories, recencyScore, scoreSimilarRepo } from '@/lib/recommendations';

const repo: Repository = {
  id: 1,
  name: 'cible',
  full_name: 'org/cible',
  description: 'OSINT reconnaissance',
  stargazers_count: 100,
  language: 'Python',
  license: { spdx_id: 'MIT', name: 'MIT' },
  updated_at: '2020-01-01T00:00:00Z',
  pushed_at: '2026-12-20T00:00:00Z',
  html_url: 'https://github.com/org/cible',
  default_branch: 'main',
  archived: false,
  topics: ['osint'],
};

afterEach(() => vi.useRealTimers());

describe('Fraîcheur et topics liés', () => {
  it('préfère pushed_at avec repli sur updated_at', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-28T00:00:00Z'));
    expect(recencyScore('2026-12-20T00:00:00Z', '2020-01-01T00:00:00Z')).toBe(1);
    expect(recencyScore(undefined, '2026-12-20T00:00:00Z')).toBe(1);
  });

  it('apprend la co-occurrence des topics sans README candidat', () => {
    const candidate = { ...repo, id: 2, name: 'recon-tool', full_name: 'org/recon-tool', description: 'Outil de recon', topics: ['recon'] };
    const loaded = [
      { ...repo, id: 3, full_name: 'org/a', topics: ['osint', 'recon'] },
      { ...repo, id: 4, full_name: 'org/b', topics: ['osint', 'recon'] },
    ];
    const coOccurrence = buildTopicCoOccurrence(loaded);
    const withoutLinks = scoreSimilarRepo(repo, candidate);
    const withLinks = scoreSimilarRepo(repo, candidate, '', coOccurrence);
    expect(withLinks.score).toBeGreaterThan(withoutLinks.score);
    expect(withLinks.reason).toContain('Sujets liés');
    expect(rankSimilarRepositories(repo, [candidate], coOccurrence, 6, 0)[0]?.reason).toContain('Sujets liés');
  });
});
