import { describe, expect, it } from 'vitest';
import { buildQuery, qualityScore, rankRepositoriesByQuality, type Repository } from '@/lib/catalogue';
import { translateFrenchQuery } from '@/lib/french-search';

const NOW = Date.parse('2026-12-28T00:00:00Z');
const base: Repository = {
  id: 1,
  name: 'outil',
  full_name: 'communaute/outil',
  description: 'Outil de sécurité',
  stargazers_count: 1000,
  language: 'Python',
  license: { spdx_id: 'MIT', name: 'MIT License' },
  updated_at: '2026-12-01T00:00:00Z',
  pushed_at: '2026-12-20T00:00:00Z',
  created_at: '2026-01-01T00:00:00Z',
  open_issues_count: 0,
  html_url: 'https://github.com/communaute/outil',
  default_branch: 'main',
  archived: false,
};

describe('Score de qualité local', () => {
  it('reclasse les résultats selon la qualité plutôt que les seules étoiles', () => {
    const older = { ...base, id: 2, full_name: 'communaute/ancien', created_at: '2010-01-01T00:00:00Z', pushed_at: '2024-01-01T00:00:00Z' };
    const ranked = rankRepositoriesByQuality([older, base], NOW);
    expect(ranked[0]?.id).toBe(1);
    expect(qualityScore(base, NOW)).toBeGreaterThan(qualityScore(older, NOW));
  });

  it('tient compte des étoiles par mois depuis la création', () => {
    const young = { ...base, created_at: '2026-11-01T00:00:00Z' };
    const old = { ...base, id: 2, created_at: '2015-01-01T00:00:00Z' };
    expect(qualityScore(young, NOW)).toBeGreaterThan(qualityScore(old, NOW));
  });

  it('utilise le dernier commit et la présence d’une licence', () => {
    const stale = { ...base, id: 2, pushed_at: '2024-01-01T00:00:00Z', updated_at: '2026-12-20T00:00:00Z' };
    const withoutLicense = { ...base, id: 3, license: null };
    expect(qualityScore(base, NOW)).toBeGreaterThan(qualityScore(stale, NOW));
    expect(qualityScore(base, NOW)).toBeGreaterThan(qualityScore(withoutLicense, NOW));
  });

  it('pénalise un taux élevé d’issues ouvertes', () => {
    const manyIssues = { ...base, id: 2, open_issues_count: 500 };
    expect(qualityScore(base, NOW)).toBeGreaterThan(qualityScore(manyIssues, NOW));
  });
});

describe('Recherche française locale', () => {
  it('traduit les expressions et leurs synonymes sans tenir compte des accents', () => {
    expect(translateFrenchQuery('Analyse mémoire')).toBe('memory forensics');
    expect(translateFrenchQuery('mots de passe')).toBe('password cracking');
    expect(translateFrenchQuery('scanner')).toBe('network scanner');
    expect(translateFrenchQuery('recon')).toBe('recon');
  });

  it('traduit la requête réellement envoyée tout en conservant les filtres GitHub', () => {
    expect(buildQuery('analyse mémoire', 'Python')).toBe('memory forensics archived:false fork:false language:"Python"');
    expect(translateFrenchQuery('réseau inconnu')).toBe('network security inconnu');
  });
});
