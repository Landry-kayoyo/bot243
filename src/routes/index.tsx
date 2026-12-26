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
  LayoutGrid,
  List,
  Radar,
  Cloud,
  Bug,
  Terminal,
  Clock,
  Bookmark,
} from 'lucide-react';
import { csvFor, searchRepositories } from '@/lib/catalogue';
import { resultsQuery, parseGithubLink, isLink, detailQuery, fileSize, metadata } from '@/lib/github';
import { buildRecommendations, DISCOVERY_TOPICS } from '@/lib/recommendations';
import {
  Button,
  Badge,
  SearchBar,
  Filters,
  ProjectCard,
  ProjectListRow,
  RecommendationCarousel,
  ErrorState,
  EmptyState,
  Skeleton,
  dateText,
} from '@/components/catalogue-ui';
import { useApp } from '@/components/catalogue-state';

export const Route = createFileRoute('/')({
  validateSearch: (
    s: Record<string, unknown>,
  ): { q?: string; language?: string; page?: number; sort?: string; view?: string } => ({
    ...(typeof s['q'] === 'string' && s['q'] ? { q: s['q'] } : {}),
    ...(typeof s['language'] === 'string' && s['language'] ? { language: s['language'] } : {}),
    ...(Number(s['page']) > 1 ? { page: Math.min(84, Math.floor(Number(s['page']))) } : {}),
    ...(s['sort'] === 'updated' || s['sort'] === 'relevance' || s['sort'] === 'name'
      ? { sort: s['sort'] }
      : {}),
    ...(s['view'] === 'favorites' ? { view: 'favorites' } : {}),
  }),
  loaderDeps: ({ search }) => ({
    q: search.q ?? '',
    language: search.language ?? '',
    page: search.page ?? 1,
    sort: search.sort === 'name' ? 'stars' : (search.sort ?? 'stars'),
    skip: search.view === 'favorites',
  }),
  loader: ({ context, deps }) =>
    context.queryClient.ensureQueryData(
      resultsQuery(deps.q, deps.language, deps.page, deps.sort, isLink(deps.q) || deps.skip),
    ),
  head: () =>
    metadata(
      'Accueil',
      'Explorez les outils open source de cybersécurité, retrouvez vos projets et téléchargez le code directement depuis GitHub.',
    ),
  pendingComponent: Skeleton,
  errorComponent: ({ error }) => <ErrorState error={error} />,
  notFoundComponent: () => <EmptyState>Revenez à la recherche.</EmptyState>,
  component: Catalogue,
});

const CATEGORIES = [
  { name: 'OSINT', icon: Search, q: 'osint' },
  { name: 'Forensics', icon: ShieldCheck, q: 'forensics' },
  { name: 'Réseau', icon: Network, q: 'network security' },
  { name: 'Web', icon: Globe, q: 'web security' },
  { name: 'Firewall', icon: Terminal, q: 'firewall' },
  { name: 'Recon', icon: Radar, q: 'recon' },
  { name: 'Cloud', icon: Cloud, q: 'cloud security' },
  { name: 'Malware', icon: Bug, q: 'malware analysis' },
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

  const apiSort = sort === 'name' ? 'stars' : sort;
  const { data, isFetching, refetch } = useSuspenseQuery(
    resultsQuery(q, language, page, apiSort, isLink(q) || search.view === 'favorites'),
  );
  const [input, setInput] = useState(q);
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');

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

  const rawItems =
    search.view === 'favorites'
      ? favorites.filter(
          (r) =>
            (!language || r.language === language) &&
            (!q || r.full_name.toLowerCase().includes(q.toLowerCase())),
        )
      : data.items;

  const items = useMemo(() => {
    if (sort === 'name') {
      return [...rawItems].sort((a, b) => a.name.localeCompare(b.name, 'fr'));
    }
    return rawItems;
  }, [rawItems, sort]);

  const exportCsv = () => {
    const url = URL.createObjectURL(new Blob([csvFor(items)], { type: 'text/csv;charset=utf-8;' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'kaliscope-projets.csv';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  };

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

  const negativeTopics = useMemo(
    () => new Map<string, number>(Object.entries(dismissed.topics)),
    [dismissed.topics],
  );

  const isHomeDefault = !q && !language && search.view !== 'favorites' && page === 1;
  const discoveryTopic = useMemo(() => {
    const idx = new Date().getDate() % DISCOVERY_TOPICS.length;
    return DISCOVERY_TOPICS[idx] ?? 'osint';
  }, []);

  const discoveryQuery = useQuery({
    queryKey: ['discovery', discoveryTopic],
    queryFn: () => searchRepositories(`topic:${discoveryTopic}`, '', 1, 'stars'),
    enabled: isHomeDefault,
    staleTime: 600_000,
    retry: false,
    refetchOnWindowFocus: false,
  });

  const recommended = useMemo(() => {
    if (!isHomeDefault || data.items.length === 0) return [];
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
  }, [
    isHomeDefault,
    data.items,
    discoveryQuery.data?.items,
    positiveTopics,
    negativeTopics,
    dismissed.ids,
    seenCounts,
  ]);

  useEffect(() => {
    if (recommended.length > 0 && typeof window !== 'undefined') {
      const key = 'kaliscope-session-seen';
      if (!sessionStorage.getItem(key)) {
        sessionStorage.setItem(key, '1');
        markSeen(recommended.map((x) => x.repo.id));
      }
    }
  }, [recommended, markSeen]);

  const recentPreview = viewedRepos.slice(0, 8);
  const myProjectsPreview = favorites.slice(0, 6);

  return (
    <>
      {/* 1. Introduction concise */}
      <section className="hero-intro" aria-label="Présentation">
        <div className="hero-intro-text">
          <span className="section-kicker">CATALOGUE OPEN SOURCE</span>
          <h1>Outils & projets cybersécurité</h1>
          <p>
            Recherchez des dépôts GitHub publics, sauvegardez vos projets favoris et téléchargez
            leurs archives en un clic.
          </p>
        </div>
        <span className="live-label">
          <i />
          GitHub en direct
        </span>
      </section>

      {/* 2. Barre de recherche globale */}
      <section className="search-section" aria-label="Recherche globale">
        <SearchBar
          value={input}
          onChange={setInput}
          onSubmit={submit}
          loading={isFetching}
          enableHistory
        />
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

      {/* 3. Recommandé pour vous (Carrousel moderne) */}
      {isHomeDefault && recommended.length > 0 && (
        <section className="home-section" aria-label="Recommandé pour vous">
          <RecommendationCarousel items={recommended} onDismiss={dismissRepo} />
        </section>
      )}

      {/* 4. Mes projets (Identité éditoriale distincte) */}
      {isHomeDefault && (
        <section className="home-section" aria-label="Mes projets">
          <div className="home-section-head">
            <h2>
              Mes projets
              <span className="home-section-count">{favorites.length}</span>
            </h2>
            {favorites.length > 0 && (
              <Link to="/favoris" className="section-more-link">
                Voir tout
                <ArrowUpRight size={14} />
              </Link>
            )}
          </div>

          {myProjectsPreview.length > 0 ? (
            <div className="my-projects-strip">
              {myProjectsPreview.map((repo) => {
                const [owner = '', depot = ''] = repo.full_name.split('/');
                return (
                  <article className="editorial-project-card" key={repo.id}>
                    <div className="editorial-project-head">
                      <div>
                        <h3>
                          <Link
                            to="/projet/$proprietaire/$depot"
                            params={{ proprietaire: owner, depot }}
                          >
                            {repo.name}
                          </Link>
                        </h3>
                        <span className="editorial-project-owner">{owner}</span>
                      </div>
                      <Bookmark size={15} fill="currentColor" style={{ color: 'var(--primary)' }} />
                    </div>
                    <p className="editorial-project-desc">
                      {repo.description ?? 'Projet enregistré dans votre collection locale.'}
                    </p>
                    <div className="editorial-project-meta">
                      <span>
                        {repo.default_branch} · {dateText(repo.updated_at)}
                      </span>
                      <Link
                        className="detail-link"
                        to="/projet/$proprietaire/$depot"
                        params={{ proprietaire: owner, depot }}
                      >
                        Ouvrir
                        <ArrowUpRight size={13} />
                      </Link>
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <div className="my-projects-empty">
              <span>
                Aucun projet enregistré pour l’instant. Cliquez sur le marque-page d’un dépôt pour le
                retrouver ici.
              </span>
            </div>
          )}
        </section>
      )}

      {/* 5. Récemment utilisés */}
      {isHomeDefault && recentPreview.length > 0 && (
        <section className="home-section" aria-label="Récemment consultés">
          <div className="home-section-head">
            <h2>
              <Clock size={15} style={{ color: 'var(--muted-foreground)' }} />
              Récemment consultés
            </h2>
          </div>
          <div className="recent-strip">
            {recentPreview.map((repo) => {
              const [owner = '', depot = ''] = repo.full_name.split('/');
              return (
                <Link
                  key={repo.id}
                  to="/projet/$proprietaire/$depot"
                  params={{ proprietaire: owner, depot }}
                  className="recent-chip"
                >
                  <span className="recent-chip-icon">
                    <ShieldCheck size={14} />
                  </span>
                  <span className="recent-chip-text">
                    <strong>{repo.name}</strong>
                    <small>{owner}</small>
                  </span>
                </Link>
              );
            })}
          </div>
        </section>
      )}

      {/* 6. Explorer les catégories */}
      <section className="home-section" aria-label="Explorer les catégories">
        <div className="home-section-head">
          <h2>Explorer les catégories</h2>
          {q && (
            <button
              type="button"
              className="section-more-link"
              style={{ border: 0, background: 'none', padding: 0, minHeight: 0 }}
              onClick={() => void update({ q: undefined, page: undefined })}
            >
              Réinitialiser
            </button>
          )}
        </div>
        <div className="categories-grid">
          {CATEGORIES.map(({ name, icon: Icon, q: subject }) => (
            <button
              key={name}
              type="button"
              className={`category-card ${q === subject ? 'is-active' : ''}`}
              onClick={() => {
                addSearchHistory(subject);
                void update({ q: subject, page: undefined });
              }}
            >
              <span className="category-card-icon">
                <Icon size={16} />
              </span>
              <span>{name}</span>
            </button>
          ))}
        </div>
      </section>

      {/* 7. Tous les outils (Catalogue principal) */}
      <section className="home-section" aria-label="Tous les outils">
        <Filters
          language={language}
          sort={sort}
          onLanguage={(v) => void update({ language: v || undefined, page: undefined })}
          onSort={(v) => void update({ sort: v === 'stars' ? undefined : v, page: undefined })}
        />

        <div className="catalog-toolbar">
          <div className="results-title" style={{ marginBottom: 0 }}>
            <h2>
              {q && !isLink(q) ? `Résultats pour « ${q} »` : 'Tous les outils'}
              <span>{new Intl.NumberFormat('fr-FR').format(data.total)}</span>
            </h2>
          </div>

          <div className="catalog-toolbar-right">
            <div className="view-toggle" role="group" aria-label="Mode d’affichage">
              <button
                type="button"
                className={viewMode === 'grid' ? 'is-active' : ''}
                aria-label="Affichage en grille"
                aria-pressed={viewMode === 'grid'}
                onClick={() => setViewMode('grid')}
              >
                <LayoutGrid size={15} />
              </button>
              <button
                type="button"
                className={viewMode === 'list' ? 'is-active' : ''}
                aria-label="Affichage en liste"
                aria-pressed={viewMode === 'list'}
                onClick={() => setViewMode('list')}
              >
                <List size={15} />
              </button>
            </div>
            <Button variant="ghost" disabled={!items.length} onClick={exportCsv}>
              <Download size={15} />
              <span>CSV</span>
            </Button>
          </div>
        </div>

        {data.error && <ErrorState error={data.error} onRetry={() => void refetch()} />}
        {!data.error && !items.length && !isLink(q) && (
          <EmptyState>Essayez un autre sujet ou choisissez tous les langages.</EmptyState>
        )}

        {viewMode === 'grid' ? (
          <div className="project-grid" aria-busy={isFetching}>
            {items.map((r) => (
              <ProjectCard key={r.id} repo={r} />
            ))}
          </div>
        ) : (
          <div className="project-list" aria-busy={isFetching}>
            {items.map((r) => (
              <ProjectListRow key={r.id} repo={r} />
            ))}
          </div>
        )}

        {!isLink(q) && items.length > 0 && page * 12 < Math.min(data.total, 1000) && (
          <div className="load-more">
            <Button variant="outline" loading={isFetching} onClick={() => void update({ page: page + 1 })}>
              Charger plus
              <ChevronDown />
            </Button>
            <small>{items.length} projets affichés</small>
          </div>
        )}
      </section>
    </>
  );
}
