import type { Repository } from './catalogue';

export const GENERIC_TOPICS = new Set([
  'security',
  'hacking',
  'cybersecurity',
  'cyber-security',
  'infosec',
  'pentest',
  'pentesting',
  'penetration-testing',
  'tool',
  'tools',
  'awesome',
  'awesome-list',
  'linux',
  'kali',
  'kali-linux',
  'open-source',
  'opensource',
  'python',
  'python3',
  'golang',
  'go',
  'rust',
  'javascript',
  'typescript',
  'bash',
  'shell',
  'cli',
  'framework',
  'library',
  'app',
  'web',
]);

export const DISCOVERY_TOPICS = [
  'osint',
  'forensics',
  'threat-intelligence',
  'reverse-engineering',
  'malware-analysis',
  'network-security',
  'web-security',
  'cloud-security',
  'recon',
  'devsecops',
  'blue-team',
  'incident-response',
  'cryptography',
  'wifi-security',
];

const STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'from', 'that', 'this', 'your', 'you', 'are', 'was', 'were',
  'have', 'has', 'had', 'not', 'but', 'all', 'can', 'will', 'one', 'use', 'using', 'used',
  'tool', 'tools', 'open', 'source', 'project', 'repo', 'repository', 'github', 'based',
  'les', 'des', 'une', 'est', 'pour', 'par', 'dans', 'sur', 'avec', 'plus', 'sans', 'tout',
  'vous', 'nous', 'cette', 'sont', 'être', 'avoir', 'faire', 'comme', 'qui', 'que', 'aux',
  'http', 'https', 'www', 'com', 'org', 'net', 'md', 'readme', 'license', 'install',
]);

export function extractKeywords(text: string): Set<string> {
  const words = text
    .toLowerCase()
    .replace(/[`*_#[\](){}<>:/\\.,;!?'"=+~^|]/g, ' ')
    .split(/\s+/)
    .map((w) => w.replace(/^-+|-+$/g, ''))
    .filter((w) => w.length >= 3 && !/^\d+$/.test(w) && !STOPWORDS.has(w));
  return new Set(words);
}

export function topicWeight(topic: string): number {
  return GENERIC_TOPICS.has(topic.toLowerCase()) ? 0.25 : 1.0;
}

export function pickSpecificTopics(topics: string[] | undefined, limit = 3): string[] {
  if (!topics?.length) return [];
  return [...new Set(topics.map((t) => t.toLowerCase()))]
    .sort((a, b) => topicWeight(b) - topicWeight(a))
    .slice(0, limit);
}

export type TopicCoOccurrence = Map<string, Map<string, number>>;

/** Learn topic links only from repositories already loaded in the browser. */
export function buildTopicCoOccurrence(repositories: Repository[]): TopicCoOccurrence {
  const coOccurrence: TopicCoOccurrence = new Map();
  for (const repo of repositories) {
    const topics = [...new Set((repo.topics ?? []).map((topic) => topic.toLowerCase()))].slice(0, 12);
    for (let i = 0; i < topics.length; i++) {
      const a = topics[i];
      if (!a) continue;
      for (let j = i + 1; j < topics.length; j++) {
        const b = topics[j];
        if (!b) continue;
        for (const [from, to] of [[a, b], [b, a]] as const) {
          const links = coOccurrence.get(from) ?? new Map<string, number>();
          links.set(to, (links.get(to) ?? 0) + 1);
          coOccurrence.set(from, links);
        }
      }
    }
  }
  return coOccurrence;
}

function relatedTopicSimilarity(
  targetTopics: Set<string>,
  candidateTopics: string[],
  coOccurrence: TopicCoOccurrence,
): { score: number; pairs: { target: string; candidate: string; count: number }[] } {
  const pairs: { target: string; candidate: string; count: number }[] = [];
  for (const candidate of new Set(candidateTopics)) {
    for (const target of targetTopics) {
      if (candidate === target) continue;
      const count = coOccurrence.get(candidate)?.get(target) ?? 0;
      if (count > 0) pairs.push({ target, candidate, count });
    }
  }
  pairs.sort((a, b) => b.count - a.count);
  const total = pairs.reduce((sum, pair) => sum + pair.count, 0);
  return { score: Math.min(0.6, (total / 2) * 0.6), pairs };
}

export function recencyScore(pushedAt?: string, updatedAt?: string): number {
  const ts = Date.parse(pushedAt || updatedAt || '');
  if (Number.isNaN(ts)) return 0.1;
  const days = (Date.now() - ts) / 86_400_000;
  if (days <= 30) return 1.0;
  if (days <= 90) return 0.75;
  if (days <= 180) return 0.5;
  if (days <= 365) return 0.25;
  return 0.05;
}

export function popularityScore(stars: number): number {
  if (stars <= 0) return 0;
  return Math.min(1, Math.log10(stars + 1) / 4.5);
}

export interface ScoredRepository {
  repo: Repository;
  score: number;
  reason: string;
  isDiscovery?: boolean;
}

/**
 * Score a candidate repository against a target repository on [0, 1].
 * Weights:
 *  - 0.45 common topics (rare topics weigh more than generic ones)
 *  - 0.30 common keywords (name, description, start of target README)
 *  - 0.10 same primary language
 *  - 0.10 recent activity
 *  - 0.05 popularity
 */
export function scoreSimilarRepo(
  target: Repository,
  candidate: Repository,
  targetReadmeSnippet = '',
  coOccurrence: TopicCoOccurrence = new Map(),
): { score: number; reason: string } {
  const targetTopics = new Set((target.topics ?? []).map((t) => t.toLowerCase()));
  const candTopics = (candidate.topics ?? []).map((t) => t.toLowerCase());

  const commonTopics = candTopics.filter((t) => targetTopics.has(t));
  let topicSim = 0;
  if (targetTopics.size > 0 && commonTopics.length > 0) {
    const commonW = commonTopics.reduce((sum, t) => sum + topicWeight(t), 0);
    const maxW = [...targetTopics].reduce((sum, t) => sum + topicWeight(t), 0);
    topicSim = Math.min(1, commonW / Math.max(1, maxW * 0.6));
  }
  const related = relatedTopicSimilarity(targetTopics, candTopics, coOccurrence);
  topicSim = Math.min(1, topicSim + related.score);

  const targetKw = extractKeywords(
    `${target.name} ${target.description ?? ''} ${targetReadmeSnippet.slice(0, 600)}`,
  );
  const candKw = extractKeywords(`${candidate.name} ${candidate.description ?? ''}`);
  const commonKw = [...candKw].filter((k) => targetKw.has(k));
  const kwSim =
    targetKw.size > 0 && commonKw.length > 0
      ? Math.min(1, commonKw.length / Math.max(2, Math.min(targetKw.size, 6)))
      : 0;

  const langSim =
    target.language && candidate.language && target.language.toLowerCase() === candidate.language.toLowerCase()
      ? 1
      : 0;

  const activitySim = recencyScore(candidate.pushed_at, candidate.updated_at);
  const popSim = popularityScore(candidate.stargazers_count);

  const score =
    0.45 * topicSim + 0.3 * kwSim + 0.1 * langSim + 0.1 * activitySim + 0.05 * popSim;

  const rareCommonTopics = [...commonTopics].sort((a, b) => topicWeight(b) - topicWeight(a));
  const reasons: string[] = [];
  if (rareCommonTopics.length > 0) {
    reasons.push(`Sujets communs : ${rareCommonTopics.slice(0, 3).join(', ')}`);
  } else if (related.pairs.length > 0) {
    const pair = related.pairs[0]!;
    reasons.push(`Sujets liés : ${pair.target} ↔ ${pair.candidate}`);
  } else if (commonKw.length > 0) {
    reasons.push(`Mots clés : ${commonKw.slice(0, 3).join(', ')}`);
  }
  if (langSim === 1 && reasons.length === 0) {
    reasons.push(`Même langage : ${candidate.language}`);
  } else if (langSim === 1 && candidate.language) {
    reasons.push(candidate.language);
  }

  return {
    score: Math.round(score * 1000) / 1000,
    reason: reasons.join(' · ') || 'Projet proche',
  };
}

export function rankSimilarRepositories(
  target: Repository,
  candidates: Repository[],
  coOccurrence: TopicCoOccurrence = new Map(),
  limit = 6,
  minScore = 0.25,
): ScoredRepository[] {
  const seen = new Set<number>([target.id]);
  const targetName = target.full_name.toLowerCase();
  const scored: ScoredRepository[] = [];

  for (const cand of candidates) {
    if (!cand || seen.has(cand.id)) continue;
    if (cand.full_name.toLowerCase() === targetName) continue;
    if (cand.archived) continue;
    if ((cand as Repository & { fork?: boolean }).fork) continue;
    seen.add(cand.id);

    const { score, reason } = scoreSimilarRepo(target, cand, '', coOccurrence);
    if (score >= minScore) {
      scored.push({ repo: cand, score, reason });
    }
  }

  return scored.sort((a, b) => b.score - a.score).slice(0, limit);
}

/**
 * Build a personalized recommendation feed of up to 9 repositories,
 * reserving 2 slots for discovering new cybersecurity topics.
 */
export function buildRecommendations(
  pool: Repository[],
  discoveryPool: Repository[],
  signals: {
    positiveTopics: Map<string, number>;
    negativeTopics: Map<string, number>;
    dismissedIds: Set<number>;
    seenCounts: Record<number, number>;
  },
  limit = 9,
  discoverySlots = 2,
): ScoredRepository[] {
  const usedIds = new Set<number>();
  const targetMain = Math.max(0, limit - discoverySlots);

  const rankedMain: ScoredRepository[] = [];
  for (const repo of pool) {
    if (usedIds.has(repo.id) || signals.dismissedIds.has(repo.id) || repo.archived) continue;
    usedIds.add(repo.id);

    const topics = (repo.topics ?? []).map((t) => t.toLowerCase());
    let affinity = 0;
    const matchedTopics: string[] = [];
    for (const t of topics) {
      const pos = signals.positiveTopics.get(t) ?? 0;
      const neg = signals.negativeTopics.get(t) ?? 0;
      if (pos > 0) {
        affinity += pos * topicWeight(t);
        matchedTopics.push(t);
      }
      if (neg > 0) {
        affinity -= neg * topicWeight(t) * 1.2;
      }
    }

    const seenPenalty = Math.min(0.6, (signals.seenCounts[repo.id] ?? 0) * 0.15);
    const score =
      Math.max(0, Math.min(1, affinity * 0.25)) * 0.5 +
      recencyScore(repo.pushed_at, repo.updated_at) * 0.25 +
      popularityScore(repo.stargazers_count) * 0.25 -
      seenPenalty;

    rankedMain.push({
      repo,
      score,
      reason: matchedTopics.length
        ? `Lié à vos sujets : ${matchedTopics.slice(0, 2).join(', ')}`
        : 'Populaire et actif',
      isDiscovery: false,
    });
  }

  rankedMain.sort((a, b) => b.score - a.score);
  const pickedMain = rankedMain.slice(0, targetMain);
  const pickedIds = new Set(pickedMain.map((x) => x.repo.id));

  const pickedDiscovery: ScoredRepository[] = [];
  for (const repo of discoveryPool) {
    if (pickedDiscovery.length >= discoverySlots) break;
    if (pickedIds.has(repo.id) || signals.dismissedIds.has(repo.id) || repo.archived) continue;
    pickedIds.add(repo.id);
    const topic = (repo.topics ?? []).find((t) => DISCOVERY_TOPICS.includes(t.toLowerCase()));
    pickedDiscovery.push({
      repo,
      score: 0.5,
      reason: topic ? `Découverte : ${topic}` : 'À découvrir',
      isDiscovery: true,
    });
  }

  return [...pickedMain, ...pickedDiscovery].slice(0, limit);
}

export function buildSimilarSearchQuery(target: Repository): string {
  const specific = pickSpecificTopics(target.topics, 2);
  if (specific.length > 0) {
    return specific.map((t) => `topic:${t}`).join(' ');
  }
  const kw = [...extractKeywords(`${target.name} ${target.description ?? ''}`)].slice(0, 3);
  return kw.join(' ') || target.name;
}
