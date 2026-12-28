import { createFileRoute, Link } from '@tanstack/react-router';
import { useSuspenseQuery, useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import {
  Download,
  ArrowUpRight,
  Star,
  ChevronDown,
  LayoutGrid,
  List,
  Clock,
  X,
} from 'lucide-react';
import { csvFor, rankRepositoriesByQuality } from '@/lib/catalogue';
import { translateFrenchQuery } from '@/lib/french-search';
import { resultsQuery, parseGithubLink, isLink, detailQuery, fileSize, metadata } from '@/lib/github';
import {
  Button,
  Badge,
  SearchBar,
  Filters,
  ProjectCard,
  ProjectListRow,
  ErrorState,
  EmptyState,
  Skeleton,
} from '@/components/catalogue-ui';
import { useApp } from '@/components/catalogue-state';

export const Route = createFileRoute('/explorer')({
  validateSearch: (
    s: Record<string, unknown>,
  ): {
    q?: string | undefined;
    domain?: string | undefined;
    language?: string | undefined;
    page?: number | undefined;
    sort?: string | undefined;
    view?: string | undefined;
  } => ({
    ...(typeof s['q'] === 'string' && s['q'] ? { q: s['q'] } : {}),
    ...(typeof s['domain'] === 'string' && s['domain'] ? { domain: s['domain'] } : {}),
    ...(typeof s['language'] === 'string' && s['language'] ? { language: s['language'] } : {}),
    ...(Number(s['page']) > 1 ? { page: Math.min(34, Math.floor(Number(s['page']))) } : {}),
    ...(s['sort'] === 'quality' || s['sort'] === 'updated' || s['sort'] === 'relevance' || s['sort'] === 'name'
      ? { sort: s['sort'] }
      : {}),
    ...(s['view'] === 'favorites' ? { view: 'favorites' } : {}),
  }),
  loaderDeps: ({ search }) => ({
    q: search.q ?? '',
    domain: search.domain ?? '',
    language: search.language ?? '',
    page: search.page ?? 1,
    sort: search.sort === 'name' ? 'stars' : (search.sort ?? 'quality'),
    skip: search.view === 'favorites',
  }),
  loader: ({ context, deps }) =>
    context.queryClient.ensureQueryData(
      resultsQuery(deps.q, deps.language, deps.page, deps.sort, isLink(deps.q) || deps.skip, deps.domain),
    ),
  head: () =>
    metadata(
      'Explorer',
      'Explorez des projets open source GitHub par domaine, langage et catégorie, inspectez le code et téléchargez directement.',
    ),
  pendingComponent: Skeleton,
  errorComponent: ({ error }) => <ErrorState error={error} />,
  notFoundComponent: () => <EmptyState>Revenez à la recherche.</EmptyState>,
  component: Catalogue,
});

const CATEGORIES = [
  { name: 'OSINT', q: 'osint' },
  { name: 'Forensics', q: 'forensics' },
  { name: 'Réseau', q: 'network security' },
  { name: 'Web', q: 'web security' },
  { name: 'Firewall', q: 'firewall' },
  { name: 'Recon', q: 'recon' },
  { name: 'Cloud', q: 'cloud security' },
  { name: 'Malware', q: 'malware analysis' },
];

function Catalogue() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const q = search.q ?? '';
  const domain = search.domain ?? '';
  const language = search.language ?? '';
  const page = search.page ?? 1;
  const sort = search.sort ?? 'quality';

  const { setLastSearch, setDownload, favorites, viewedRepos, addSearchHistory } = useApp();

  const apiSort = sort === 'name' ? 'stars' : sort;
  const { data, isFetching, refetch } = useSuspenseQuery(
    resultsQuery(q, language, page, apiSort, isLink(q) || search.view === 'favorites', domain),
  );
  const [input, setInput] = useState(q);
  const [viewMode, setViewMode] = useState<'grid' | 'list'>(() =>
    typeof window !== 'undefined' && window.innerWidth < 640 ? 'list' : 'grid',
  );
  const [manualView, setManualView] = useState(false);
  const actualQuery = q && !isLink(q) ? translateFrenchQuery(q) : '';

  useEffect(() => {
    if (manualView || typeof window === 'undefined') return;
    const mq = window.matchMedia('(max-width: 639px)');
    const apply = () => setViewMode(mq.matches ? 'list' : 'grid');
    apply();
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [manualView]);

  useEffect(() => setInput(q), [q]);
  useEffect(() => {
    setLastSearch('/explorer' + (typeof window !== 'undefined' ? window.location.search : ''));
  }, [q, domain, language, page, sort, setLastSearch]);

  const update = (values: {
    q?: string | undefined;
    domain?: string | undefined;
    language?: string | undefined;
    page?: number | undefined;
    sort?: string | undefined;
  }) => navigate({ to: '/explorer', search: { ...search, ...values }, resetScroll: false });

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
    if (sort === 'quality') return rankRepositoriesByQuality(rawItems);
    return rawItems;
  }, [rawItems, sort]);

  const exportCsv = () => {
    const url = URL.createObjectURL(new Blob([csvFor(items)], { type: 'text/csv;charset=utf-8;' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'vector-projets.csv';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  };

  const isHomeDefault = !q && !domain && !language && search.view !== 'favorites' && page === 1;
  const recentPreview = viewedRepos.slice(0, 6);
  const hasActiveFilter = Boolean(q || domain || language);

  return (
    <>
      <section className="home-hero" aria-label="Présentation">
        <h1>Explorer</h1>
      </section>

      <section className="home-search" aria-label="Recherche globale">
        <SearchBar
          value={input}
          onChange={setInput}
          onSubmit={submit}
          loading={isFetching}
          enableHistory
        />
        {actualQuery && (
          <p className="search-query-echo" aria-live="polite">
            Recherche : <code>{actualQuery}</code>
          </p>
        )}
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

      <nav className="category-bar" aria-label="Catégories rapides">
        {hasActiveFilter && (
          <button
            type="button"
            className="category-pill is-reset"
            onClick={() => void update({ q: undefined, language: undefined, page: undefined })}
          >
            <X size={13} />
            Tout
          </button>
        )}
        {CATEGORIES.map(({ name, q: subject }) => (
          <button
            key={name}
            type="button"
            className={`category-pill ${q === subject ? 'is-active' : ''}`}
            aria-pressed={q === subject}
            onClick={() => {
              if (q === subject) {
                void update({ q: undefined, page: undefined });
              } else {
                addSearchHistory(subject);
                void update({ q: subject, page: undefined });
              }
            }}
          >
            {name}
          </button>
        ))}
      </nav>

      {isHomeDefault && recentPreview.length > 0 && (
        <div className="recent-row" aria-label="Récemment consultés">
          <span className="recent-label">
            <Clock size={12} />
            Récents
          </span>
          {recentPreview.map((repo) => {
            const [owner = '', depot = ''] = repo.full_name.split('/');
            return (
              <Link
                key={repo.id}
                to="/projet/$proprietaire/$depot"
                params={{ proprietaire: owner, depot }}
                className="recent-link"
              >
                {repo.name}
              </Link>
            );
          })}
        </div>
      )}

      <section aria-label="Catalogue des outils">
        <div className="toolbar-v3">
          <div className="toolbar-v3-top">
            <h2 className="toolbar-v3-title">
              {q && !isLink(q) ? `« ${q} »` : `${new Intl.NumberFormat('fr-FR').format(data.total)} outils`}
              {q && !isLink(q) && (
                <span className="catalog-count">
                  {new Intl.NumberFormat('fr-FR').format(data.total)}
                </span>
              )}
            </h2>
            <div className="toolbar-v3-actions">
              <div className="view-toggle" role="group" aria-label="Mode d’affichage">
                <button
                  type="button"
                  className={viewMode === 'grid' ? 'is-active' : ''}
                  aria-label="Affichage en grille"
                  aria-pressed={viewMode === 'grid'}
                  onClick={() => {
                    setManualView(true);
                    setViewMode('grid');
                  }}
                >
                  <LayoutGrid size={14} />
                </button>
                <button
                  type="button"
                  className={viewMode === 'list' ? 'is-active' : ''}
                  aria-label="Affichage en liste"
                  aria-pressed={viewMode === 'list'}
                  onClick={() => {
                    setManualView(true);
                    setViewMode('list');
                  }}
                >
                  <List size={14} />
                </button>
              </div>
              <Button
                variant="ghost"
                size="icon"
                className="csv-icon-btn"
                disabled={!items.length}
                onClick={exportCsv}
                aria-label="Exporter la liste en CSV"
                title="Exporter en CSV"
              >
                <Download size={14} />
              </Button>
            </div>
          </div>

          <div className="toolbar-v3-filters">
            <Filters
              domain={domain}
              language={language}
              sort={sort}
              onDomain={(v) => void update({ domain: v || undefined, page: undefined })}
              onLanguage={(v) => void update({ language: v || undefined, page: undefined })}
              onSort={(v) => void update({ sort: v === 'quality' ? undefined : v, page: undefined })}
            />
          </div>
        </div>

        {data.error && <ErrorState error={data.error} onRetry={() => void refetch()} />}
        {!data.error && !items.length && !isLink(q) && (
          <EmptyState>Essayez un autre mot-clé ou réinitialisez les filtres.</EmptyState>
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

        {!isLink(q) && items.length > 0 && page * 30 < Math.min(data.total, 1000) && (
          <div className="load-more">
            <Button
              variant="outline"
              loading={isFetching}
              onClick={() => void update({ page: page + 1 })}
            >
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
