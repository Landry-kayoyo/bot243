import { createFileRoute, Link } from '@tanstack/react-router';
import { useSuspenseQuery, useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import {
  Download,
  Search,
  ArrowUpRight,
  Star,
  ShieldCheck,
  Network,
  Globe,
  ChevronDown,
  Sparkles,
} from 'lucide-react';
import { csvFor, searchRepositories } from '@/lib/catalogue';
import { resultsQuery, parseGithubLink, isLink, detailQuery, fileSize, metadata } from '@/lib/github';
import { buildRecommendations, DISCOVERY_TOPICS } from '@/lib/recommendations';
import {
  Button,
  Badge,
  FilterChip,
  SearchBar,
  Filters,
  ProjectCard,
  ErrorState,
  EmptyState,
  Skeleton,
} from '@/components/catalogue-ui';
import { useApp } from '@/components/catalogue-state';

export const Route = createFileRoute('/')({
  validateSearch: (
    s: Record<string, unknown>,
  ): { q?: string; language?: string; page?: number; sort?: string; view?: string } => ({
    ...(typeof s['q'] === 'string' && s['q'] ? { q: s['q'] } : {}),
    ...(typeof s['language'] === 'string' && s['language'] ? { language: s['language'] } : {}),
    ...(Number(s['page']) > 1 ? { page: Math.min(84, Math.floor(Number(s['page']))) } : {}),
    ...(s['sort'] === 'updated' || s['sort'] === 'relevance' ? { sort: s['sort'] } : {}),
    ...(s['view'] === 'favorites' ? { view: 'favorites' } : {}),
  }),
  loaderDeps: ({ search }) => ({
    q: search.q ?? '',
    language: search.language ?? '',
    page: search.page ?? 1,
    sort: search.sort ?? 'stars',
    skip: search.view === 'favorites',
  }),
  loader: ({ context, deps }) =>
    context.queryClient.ensureQueryData(
      resultsQuery(deps.q, deps.language, deps.page, deps.sort, isLink(deps.q) || deps.skip),
    ),
  head: () =>
    metadata(
      'Recherche',
      'Recherchez des projets open source de cybersécurité sur GitHub, enregistrez vos favoris et téléchargez le code.',
    ),
  pendingComponent: Skeleton,
  errorComponent: ({ error }) => <ErrorState error={error} />,
  notFoundComponent: () => <EmptyState>Revenez à la recherche.</EmptyState>,
  component: Catalogue,
});

const subjects = [
  { name: 'osint', icon: Search, q: 'osint' },
  { name: 'forensics', icon: ShieldCheck, q: 'forensics' },
  { name: 'réseau', icon: Network, q: 'network security' },
  { name: 'web', icon: Globe, q: 'web security' },
  { name: 'firewall', icon: ShieldCheck, q: 'firewall' },
];

function Catalogue() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const q = search.q ?? '';
  const language = search.language ?? '';
  const page = search.page ?? 1;
  const sort = search.sort ?? 'stars';

  const {
    setLastSearch,
    setDownload,
    favorites,
    history,
    viewedRepos,
    dismissed,
    dismissRepo,
    seenCounts,
    markSeen,
    addSearchHistory,
  } = useApp();

  const { data, isFetching, refetch } = useSuspenseQuery(
    resultsQuery(q, language, page, sort, isLink(q) || search.view === 'favorites'),
  );
  const [input, setInput] = useState(q);

  useEffect(() => setInput(q), [q]);
  useEffect(() => {
    setLastSearch('/' + (typeof window !== 'undefined' ? window.location.search : ''));
  }, [q, language, page, sort, setLastSearch]);

  const update = (values: {
    q?: string | undefined;
    language?: string | undefined;
    page?: number | undefined;
    sort?: string | undefined;
  }) => navigate({ to: '/', search: { ...search, ...values }, resetScroll: false });

  const link = parseGithubLink(input);
  const preview = useQuery({
    ...detailQuery(link?.owner ?? '', link?.repo ?? ''),
    enabled: Boolean(link),
    refetchOnWindowFocus: false,
  });

  const submit = (override?: string) => {
    const term = (override ?? input).trim();
    if (term && !isLink(term)) {
      addSearchHistory(term);
    }
    if (term === q && page === 1) {
      void refetch();
    } else {
      void update({ q: term || undefined, page: undefined });
    }
  };

  const exportCsv = () => {
    const url = URL.createObjectURL(new Blob([csvFor(items)], { type: 'text/csv;charset=utf-8;' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'kaliscope-projets.csv';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  };

  const items =
    search.view === 'favorites'
      ? favorites.filter(
          (r) =>
            (!language || r.language === language) &&
            (!q || r.full_name.toLowerCase().includes(q.toLowerCase())),
        )
      : data.items;

  // Build positive topic weights from viewed, favorited, and downloaded repos
  const positiveTopics = useMemo(() => {
    const map = new Map<string, number>();
    const add = (topics: string[] | undefined, weight: number) => {
      for (const t of topics ?? []) {
        const key = t.toLowerCase();
        map.set(key, (map.get(key) ?? 0) + weight);
      }
    };
    viewedRepos.forEach((r) => add(r.topics, 1));
    favorites.forEach((r) => add(r.topics, 2.5));
    history.forEach((h) => add(h.topics, 2));
    return map;
  }, [viewedRepos, favorites, history]);

  const negativeTopics = useMemo(() => {
    return new Map<string, number>(Object.entries(dismissed.topics));
  }, [dismissed.topics]);

  const showRecommendations = !q && !language && search.view !== 'favorites' && page === 1;
  const discoveryTopic = useMemo(() => {
    const idx = new Date().getDate() % DISCOVERY_TOPICS.length;
    return DISCOVERY_TOPICS[idx] ?? 'osint';
  }, []);

  const discoveryQuery = useQuery({
    queryKey: ['discovery', discoveryTopic],
    queryFn: () => searchRepositories(`topic:${discoveryTopic}`, '', 1, 'stars'),
    enabled: showRecommendations,
    staleTime: 600_000,
    retry: false,
    refetchOnWindowFocus: false,
  });

  const recommended = useMemo(() => {
    if (!showRecommendations || data.items.length === 0) return [];
    return buildRecommendations(
      data.items,
      discoveryQuery.data?.items ?? [],
      {
        positiveTopics,
        negativeTopics,
        dismissedIds: new Set(dismissed.ids),
        seenCounts,
      },
      9,
      2,
    );
  }, [showRecommendations, data.items, discoveryQuery.data?.items, positiveTopics, negativeTopics, dismissed.ids, seenCounts]);

  useEffect(() => {
    if (recommended.length > 0 && typeof window !== 'undefined') {
      const key = 'kaliscope-session-seen';
      if (!sessionStorage.getItem(key)) {
        sessionStorage.setItem(key, '1');
        markSeen(recommended.map((x) => x.repo.id));
      }
    }
  }, [recommended, markSeen]);

  return (
    <>
      <div className="page-title">
        <div>
          <span className="section-kicker">CATALOGUE OPEN SOURCE</span>
          <h1>Recherche</h1>
        </div>
        <span className="live-label">
          <i />
          GitHub en direct
        </span>
      </div>

      <section className="search-section" aria-label="Recherche de projets">
        <SearchBar
          value={input}
          onChange={setInput}
          onSubmit={submit}
          loading={isFetching}
          enableHistory
        />
        <div className="quick-filters">
          {subjects.map(({ name, icon: Icon, q: subject }) => (
            <FilterChip
              key={name}
              active={q === subject}
              onClick={() => {
                addSearchHistory(subject);
                void update({ q: subject, page: undefined });
              }}
            >
              <Icon size={16} />
              {name}
            </FilterChip>
          ))}
        </div>
      </section>

      {isLink(input) && !link && (
        <ErrorState error="Lien invalide. Collez un lien https://github.com/proprietaire/depot." />
      )}

      {link && (
        <section className="link-preview" aria-label="Aperçu du lien GitHub">
          {preview.isPending ? (
            <p>Chargement du dépôt…</p>
          ) : preview.error ? (
            <ErrorState error={preview.error} onRetry={() => void preview.refetch()} />
          ) : (
            preview.data && (
              <>
                <div className="section-kicker">LIEN GITHUB RECONNU</div>
                <h2>{preview.data.full_name}</h2>
                <div className="card-badges">
                  <Badge variant="accent">
                    <Star size={14} />
                    {preview.data.stargazers_count}
                  </Badge>
                  <Badge>{preview.data.license?.spdx_id ?? 'Sans licence détectée'}</Badge>
                  <Badge>{fileSize((preview.data.size ?? 0) * 1024)} sur le dépôt</Badge>
                </div>
                <div className="preview-actions">
                  <Button asChild variant="outline">
                    <Link
                      to="/projet/$proprietaire/$depot"
                      params={{ proprietaire: link.owner, depot: link.repo }}
                    >
                      Voir détails
                      <ArrowUpRight />
                    </Link>
                  </Button>
                  <Button onClick={() => setDownload(preview.data)}>
                    <Download />
                    Télécharger
                  </Button>
                </div>
              </>
            )
          )}
        </section>
      )}

      <Filters
        language={language}
        sort={sort}
        onLanguage={(v) => void update({ language: v || undefined, page: undefined })}
        onSort={(v) => void update({ sort: v === 'stars' ? undefined : v, page: undefined })}
      />

      {showRecommendations && recommended.length > 0 && (
        <section className="recommended-section" aria-label="Recommandations pour vous">
          <div className="results-title">
            <h2>
              <Sparkles size={16} className="inline-sparkle" />
              Recommandé pour vous
              <span>{recommended.length}</span>
            </h2>
          </div>
          <div className="project-grid">
            {recommended.map((item) => (
              <ProjectCard
                key={item.repo.id}
                repo={item.repo}
                reason={item.reason}
                isDiscovery={item.isDiscovery}
                onDismiss={() => dismissRepo(item.repo)}
              />
            ))}
          </div>
        </section>
      )}

      <div className="results-title">
        <h2>
          {q && !isLink(q) ? `Résultats pour « ${q} »` : 'Projets à découvrir'}
          <span>{new Intl.NumberFormat('fr-FR').format(data.total)}</span>
        </h2>
        <Button variant="ghost" disabled={!items.length} onClick={exportCsv}>
          <Download size={16} />
          <span>Exporter CSV</span>
        </Button>
      </div>

      {data.error && <ErrorState error={data.error} onRetry={() => void refetch()} />}
      {!data.error && !items.length && !isLink(q) && (
        <EmptyState>Essayez un autre sujet ou choisissez tous les langages.</EmptyState>
      )}

      <div className="project-grid" aria-busy={isFetching}>
        {items.map((r) => (
          <ProjectCard key={r.id} repo={r} />
        ))}
      </div>

      {!isLink(q) && items.length > 0 && page * 12 < Math.min(data.total, 1000) && (
        <div className="load-more">
          <Button variant="outline" loading={isFetching} onClick={() => void update({ page: page + 1 })}>
            Charger plus
            <ChevronDown />
          </Button>
          <small>{items.length} projets affichés</small>
        </div>
      )}
    </>
  );
}
