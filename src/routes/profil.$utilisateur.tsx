import { createFileRoute, useRouter } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpRight,
  Building2,
  FolderGit2,
  Globe,
  LayoutGrid,
  List,
  MapPin,
  Search,
  UserCheck,
  Users,
  X,
  ChevronDown,
} from 'lucide-react';
import { metadata, safeUrl, userQuery, userReposQuery } from '@/lib/github';
import {
  Badge,
  Button,
  EmptyState,
  ErrorState,
  ProjectCard,
  ProjectListRow,
  VectorLoader,
  compactNumber,
  languageColor,
} from '@/components/catalogue-ui';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useApp } from '@/components/catalogue-state';

export const Route = createFileRoute('/profil/$utilisateur')({
  head: ({ params }) =>
    metadata(
      `@${params.utilisateur}`,
      `Profil GitHub et dépôts publics de ${params.utilisateur} sur Vector.`,
    ),
  pendingComponent: () => (
    <VectorLoader
      title="Chargement du profil"
      highlight="GitHub…"
      subtitle="Récupération des informations et dépôts publics"
      showSkeleton
    />
  ),
  errorComponent: ({ error }) => <ErrorState error={error} />,
  component: DeveloperProfile,
});

const PAGE_SIZE = 12;

function normalizeBlogUrl(blog: string | null | undefined): string | null {
  if (!blog) return null;
  const trimmed = blog.trim();
  if (!trimmed) return null;
  return safeUrl(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
}

function DeveloperProfile() {
  const { utilisateur } = Route.useParams();
  const router = useRouter();
  const { lastSearch } = useApp();

  const goBack = () => {
    if (typeof window !== 'undefined' && window.history.length > 1) {
      router.history.back();
      return;
    }
    void router.navigate({ to: lastSearch && lastSearch.startsWith('/explorer') ? lastSearch : '/explorer' });
  };

  const [apiPage, setApiPage] = useState(1);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedLang, setSelectedLang] = useState('');
  const [sort, setSort] = useState<'stars' | 'updated' | 'name'>('stars');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [avatarFailed, setAvatarFailed] = useState(false);

  const profileQuery = useQuery(userQuery(utilisateur));
  const reposQuery = useQuery(userReposQuery(utilisateur, apiPage, 100));

  const user = profileQuery.data;
  const repos = useMemo(() => reposQuery.data ?? [], [reposQuery.data]);

  const availableLanguages = useMemo(() => {
    const counts = new Map<string, number>();
    for (const r of repos) {
      if (r.language) counts.set(r.language, (counts.get(r.language) ?? 0) + 1);
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([lang]) => lang);
  }, [repos]);

  const filteredRepos = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const list = repos.filter((r) => {
      if (selectedLang && r.language !== selectedLang) return false;
      if (!q) return true;
      return (
        r.name.toLowerCase().includes(q) ||
        (r.description ?? '').toLowerCase().includes(q) ||
        (r.language ?? '').toLowerCase().includes(q)
      );
    });

    return [...list].sort((a, b) => {
      if (sort === 'name') return a.name.localeCompare(b.name, 'fr');
      if (sort === 'updated') return new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime();
      return b.stargazers_count - a.stargazers_count;
    });
  }, [repos, searchTerm, selectedLang, sort]);

  const shownRepos = filteredRepos.slice(0, visibleCount);
  const backTo = lastSearch && lastSearch.startsWith('/explorer') ? lastSearch : '/explorer';

  if (profileQuery.isPending) {
    return (
      <VectorLoader
        title="Chargement du profil"
        highlight={`@${utilisateur}…`}
        subtitle="Récupération des informations et dépôts publics"
        showSkeleton
      />
    );
  }

  if (profileQuery.error || !user) {
    return (
      <div className="space-y-4">
        <Button variant="ghost" className="w-fit" onClick={goBack}>
          <ArrowLeft size={15} />
          Retour
        </Button>
        <ErrorState
          error={profileQuery.error ?? 'Profil GitHub introuvable.'}
          onRetry={() => void profileQuery.refetch()}
        />
      </div>
    );
  }

  const blogUrl = normalizeBlogUrl(user.blog);
  const isOrg = user.type === 'Organization';
  const avatarRadius = isOrg ? 'rounded-2xl' : 'rounded-full';
  const profileUrl = safeUrl(user.html_url) ?? `https://github.com/${encodeURIComponent(user.login)}`;
  const hasMorePages = user.public_repos > apiPage * 100;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button variant="ghost" className="w-fit" onClick={goBack}>
          <ArrowLeft size={15} />
          Retour
        </Button>
        <Button asChild variant="outline">
          <a href={profileUrl} target="_blank" rel="noopener noreferrer">
            Voir sur GitHub
            <ArrowUpRight size={15} />
          </a>
        </Button>
      </div>

      <section className="profile-hero" aria-label={`Profil GitHub de ${user.login}`}>
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
          <div
            className={`relative flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden border border-emerald-500/25 bg-emerald-500/10 text-2xl font-bold text-emerald-400 shadow-lg sm:h-24 sm:w-24 ${avatarRadius}`}
          >
            {user.avatar_url && !avatarFailed ? (
              <img
                src={user.avatar_url}
                alt={user.login}
                width={96}
                height={96}
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
                onError={() => setAvatarFailed(true)}
              />
            ) : (
              <span>{(user.login[0] || '?').toUpperCase()}</span>
            )}
          </div>

          <div className="min-w-0 flex-1 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="truncate text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
                {user.name || user.login}
              </h1>
              {isOrg && <Badge variant="accent">Organisation</Badge>}
            </div>
            <p className="text-sm font-medium text-emerald-400">@{user.login}</p>
            {user.bio && <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">{user.bio}</p>}

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-1 text-xs text-muted-foreground">
              {user.company && (
                <span className="inline-flex items-center gap-1.5">
                  <Building2 size={13} />
                  {user.company}
                </span>
              )}
              {user.location && (
                <span className="inline-flex items-center gap-1.5">
                  <MapPin size={13} />
                  {user.location}
                </span>
              )}
              {blogUrl && (
                <a
                  href={blogUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-emerald-400 transition-opacity hover:opacity-80"
                >
                  <Globe size={13} />
                  {user.blog?.replace(/^https?:\/\//i, '').replace(/\/$/, '')}
                </a>
              )}
            </div>
          </div>
        </div>

        <div className="profile-stats mt-6 grid grid-cols-3 gap-3">
          <div className="profile-stat">
            <FolderGit2 size={15} className="text-emerald-400" />
            <strong>{new Intl.NumberFormat('fr-FR').format(user.public_repos)}</strong>
            <span>Dépôts publics</span>
          </div>
          <div className="profile-stat">
            <Users size={15} className="text-emerald-400" />
            <strong>{compactNumber(user.followers)}</strong>
            <span>Followers</span>
          </div>
          <div className="profile-stat">
            <UserCheck size={15} className="text-emerald-400" />
            <strong>{compactNumber(user.following)}</strong>
            <span>Following</span>
          </div>
        </div>
      </section>

      <section aria-label="Dépôts publics" className="space-y-4">
        <div className="toolbar-v3">
          <div className="toolbar-v3-top">
            <h2 className="toolbar-v3-title">
              Dépôts publics
              <span className="catalog-count">{filteredRepos.length}</span>
            </h2>
            <div className="toolbar-v3-actions">
              <div className="view-toggle" role="group" aria-label="Mode d’affichage">
                <button
                  type="button"
                  className={viewMode === 'grid' ? 'is-active' : ''}
                  aria-label="Affichage en grille"
                  aria-pressed={viewMode === 'grid'}
                  onClick={() => setViewMode('grid')}
                >
                  <LayoutGrid size={14} />
                </button>
                <button
                  type="button"
                  className={viewMode === 'list' ? 'is-active' : ''}
                  aria-label="Affichage en liste"
                  aria-pressed={viewMode === 'list'}
                  onClick={() => setViewMode('list')}
                >
                  <List size={14} />
                </button>
              </div>
            </div>
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="relative flex-1">
              <Search
                size={15}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
              />
              <input
                type="search"
                value={searchTerm}
                onChange={(e) => {
                  setSearchTerm(e.target.value);
                  setVisibleCount(PAGE_SIZE);
                }}
                placeholder="Filtrer les dépôts…"
                aria-label="Rechercher dans les dépôts du développeur"
                className="h-10 w-full rounded-xl border border-border bg-card pl-9 pr-8 text-sm text-foreground placeholder:text-muted-foreground focus:border-emerald-500/50 focus:outline-none"
              />
              {searchTerm && (
                <button
                  type="button"
                  aria-label="Effacer le filtre"
                  onClick={() => setSearchTerm('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                >
                  <X size={14} />
                </button>
              )}
            </div>

            <div className="filters">
              <div>
                <span className="field-label">Langage</span>
                <Select
                  value={selectedLang || 'all'}
                  onValueChange={(v) => {
                    setSelectedLang(v === 'all' ? '' : v);
                    setVisibleCount(PAGE_SIZE);
                  }}
                >
                  <SelectTrigger aria-label="Filtrer par langage">
                    <SelectValue>{selectedLang || 'Tous les langages'}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Tous les langages</SelectItem>
                    {availableLanguages.map((lang) => (
                      <SelectItem key={lang} value={lang}>
                        <span className="select-lang-item">
                          <i className="lang-dot" style={{ background: languageColor(lang) }} />
                          {lang}
                        </span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <span className="field-label">Trier par</span>
                <Select value={sort} onValueChange={(v) => setSort(v as 'stars' | 'updated' | 'name')}>
                  <SelectTrigger aria-label="Trier les dépôts">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="stars">Étoiles</SelectItem>
                    <SelectItem value="updated">Date de mise à jour</SelectItem>
                    <SelectItem value="name">Nom</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>
        </div>

        {reposQuery.isPending ? (
          <VectorLoader
            title="Chargement des"
            highlight="dépôts…"
            subtitle={`Récupération des projets publics de @${user.login}`}
          />
        ) : reposQuery.error ? (
          <ErrorState error={reposQuery.error} onRetry={() => void reposQuery.refetch()} />
        ) : shownRepos.length === 0 ? (
          <EmptyState title="Aucun dépôt trouvé">
            Essayez un autre mot-clé ou réinitialisez les filtres.
          </EmptyState>
        ) : viewMode === 'grid' ? (
          <div className="project-grid">
            {shownRepos.map((repo) => (
              <ProjectCard key={repo.id} repo={repo} />
            ))}
          </div>
        ) : (
          <div className="project-list">
            {shownRepos.map((repo) => (
              <ProjectListRow key={repo.id} repo={repo} />
            ))}
          </div>
        )}

        {(visibleCount < filteredRepos.length || hasMorePages) && (
          <div className="load-more">
            <Button
              variant="outline"
              loading={reposQuery.isFetching}
              onClick={() => {
                if (visibleCount < filteredRepos.length) {
                  setVisibleCount((c) => c + PAGE_SIZE);
                } else if (hasMorePages) {
                  setApiPage((p) => p + 1);
                  setVisibleCount((c) => c + PAGE_SIZE);
                }
              }}
            >
              Afficher plus
              <ChevronDown size={15} />
            </Button>
            <small>
              {shownRepos.length} sur {filteredRepos.length} affichés
            </small>
          </div>
        )}
      </section>
    </div>
  );
}
