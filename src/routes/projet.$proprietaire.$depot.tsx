import { createFileRoute, Link, useRouter } from '@tanstack/react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Download,
  ExternalLink,
  Copy,
  Star,
  ShieldCheck,
  GitBranch,
  AlertCircle,
  HardDrive,
  Link2,
  BookOpen,
  Eye,
  EyeOff,
  Languages,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  detailQuery,
  readmeQuery,
  releasesQuery,
  langQuery,
  findCachedRepository,
  metadata,
  fileSize,
  safeUrl,
} from '@/lib/github';
import { hasLicense, searchRepositories } from '@/lib/catalogue';
import { buildSimilarSearchQuery, rankSimilarRepositories } from '@/lib/recommendations';
import {
  Button,
  Badge,
  FavoriteButton,
  Tabs,
  EmptyState,
  ErrorState,
  DetailSkeleton,
  ReadmeSkeleton,
  ListSkeleton,
  ProgressBar,
  ProjectCard,
  languageColor,
  dateText,
} from '@/components/catalogue-ui';
import { useApp } from '@/components/catalogue-state';
import { Readme, findDemos, getEmbedUrl, TRANSLATION_LANGUAGES } from '@/components/project-readme';

export const Route = createFileRoute('/projet/$proprietaire/$depot')({
  validateSearch: (s: Record<string, unknown>): { tab?: string } =>
    typeof s['tab'] === 'string' ? { tab: s['tab'] } : {},
  head: ({ params }) =>
    metadata(
      `${params.proprietaire}/${params.depot}`,
      'Détails, documentation, versions et téléchargement d’un projet open source sur GitHub.',
    ),
  pendingComponent: DetailSkeleton,
  errorComponent: ({ error, reset }) => <ErrorState error={error} onRetry={reset} />,
  notFoundComponent: () => (
    <EmptyState title="Projet introuvable">Vérifiez le lien du dépôt.</EmptyState>
  ),
  component: Project,
});

function Project() {
  const { proprietaire, depot } = Route.useParams();
  const s = Route.useSearch();
  const navigate = Route.useNavigate();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { setDownload, lastSearch, favorites, recordViewedRepo } = useApp();
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [readmeLang, setReadmeLang] = useState<string>('original');

  const cachedRepo =
    findCachedRepository(queryClient, proprietaire, depot) ??
    favorites.find((f) => f.full_name.toLowerCase() === `${proprietaire}/${depot}`.toLowerCase());

  const detail = useQuery({
    ...detailQuery(proprietaire, depot),
    placeholderData: cachedRepo,
  });

  const repo = detail.data;
  const tab = ['overview', 'demo', 'releases', 'info'].includes(s.tab ?? '') ? (s.tab ?? 'overview') : 'overview';

  useEffect(() => {
    if (repo) {
      recordViewedRepo(repo);
    }
  }, [repo, recordViewedRepo]);

  const readme = useQuery({
    ...readmeQuery(proprietaire, depot),
    enabled: Boolean(repo) && (tab === 'overview' || tab === 'demo'),
  });
  const releases = useQuery({
    ...releasesQuery(proprietaire, depot),
    enabled: Boolean(repo) && tab === 'releases',
  });
  const languages = useQuery({
    ...langQuery(proprietaire, depot),
    enabled: Boolean(repo) && tab === 'info',
  });

  const similarSearchTerm = repo ? buildSimilarSearchQuery(repo) : '';
  const similarQuery = useQuery({
    queryKey: ['similar', repo?.id, similarSearchTerm],
    queryFn: () => searchRepositories(similarSearchTerm, '', 1, 'stars'),
    enabled: Boolean(repo && similarSearchTerm),
    staleTime: 600_000,
    retry: false,
    refetchOnWindowFocus: false,
  });

  const similarRepos = useMemo(() => {
    if (!repo || !similarQuery.data?.items?.length) return [];
    return rankSimilarRepositories(
      repo,
      similarQuery.data.items,
      readme.data?.content ?? '',
      6,
      0.25,
    );
  }, [repo, similarQuery.data?.items, readme.data?.content]);

  const demos = repo ? findDemos(readme.data?.content ?? '', repo) : [];

  const back = () => {
    try {
      const url = new URL(lastSearch || '/', 'https://local');
      const targetPath = url.pathname === '/favoris' || url.pathname === '/telechargements' ? url.pathname : '/';
      const q = url.searchParams.get('q') || undefined;
      const language = url.searchParams.get('language') || undefined;
      const sort = url.searchParams.get('sort') || undefined;
      const pageNum = Number(url.searchParams.get('page'));
      const page = pageNum > 1 ? pageNum : undefined;
      void router.navigate({
        to: targetPath,
        search: {
          ...(q ? { q } : {}),
          ...(language ? { language } : {}),
          ...(sort ? { sort } : {}),
          ...(page ? { page } : {}),
        },
      });
    } catch {
      void router.navigate({ to: '/' });
    }
  };

  const copyText = (text: string, successMsg: string) => {
    void navigator.clipboard
      .writeText(text)
      .then(() => toast.success(successMsg))
      .catch(() => toast.error('Copie bloquée par le navigateur.'));
  };

  const githubUrl = repo?.html_url ?? `https://github.com/${encodeURIComponent(proprietaire)}/${encodeURIComponent(depot)}`;

  if (!repo && detail.isPending) {
    return (
      <>
        <Button variant="ghost" className="back-button" onClick={back}>
          <ArrowLeft />
          Retour
        </Button>
        <DetailSkeleton />
      </>
    );
  }

  if (!repo && detail.error) {
    return (
      <>
        <Button variant="ghost" className="back-button" onClick={back}>
          <ArrowLeft />
          Retour
        </Button>
        <ErrorState
          error={detail.error}
          onRetry={() => void detail.refetch()}
          action={
            <Button variant="default" asChild>
              <a href={githubUrl} target="_blank" rel="noopener noreferrer">
                Ouvrir sur GitHub
                <ExternalLink size={15} />
              </a>
            </Button>
          }
        />
      </>
    );
  }

  if (!repo) return null;

  const langEntries = Object.entries(languages.data ?? {}).sort((a, b) => b[1] - a[1]);
  const totalBytes = langEntries.reduce((sum, [, bytes]) => sum + bytes, 0);

  return (
    <>
      <div className="detail-topbar">
        <Button variant="ghost" className="back-button" onClick={back}>
          <ArrowLeft size={16} />
          Retour
        </Button>
        <div className="translate-pill-wrap">
          <Languages size={14} className="translate-pill-icon" />
          <select
            className="translate-pill-select"
            value={readmeLang}
            onChange={(e) => {
              setReadmeLang(e.target.value);
              if (tab !== 'overview') {
                void navigate({
                  to: '/projet/$proprietaire/$depot',
                  params: { proprietaire, depot },
                  search: { tab: 'overview' },
                  resetScroll: false,
                });
              }
            }}
            aria-label="Choisir la langue de traduction"
          >
            {TRANSLATION_LANGUAGES.map((item) => (
              <option key={item.code} value={item.code}>
                {item.code === 'original' ? 'Original' : item.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {detail.isFetching && (
        <div className="detail-refreshing">
          <ProgressBar indeterminate label="Actualisation des données GitHub…" />
        </div>
      )}

      {detail.isError && (
        <div className="detail-stale-banner" role="status">
          <AlertCircle size={16} />
          <span>Données locales affichées (GitHub inaccessible momentanément).</span>
          <Button variant="ghost" size="sm" onClick={() => void detail.refetch()}>
            Réessayer
          </Button>
        </div>
      )}

      <section className="project-header">
        <div className="detail-title">
          <div className="detail-identity">
            <span className="section-kicker">{proprietaire}</span>
            <h1>{repo.name}</h1>
          </div>
          <FavoriteButton repo={repo} />
        </div>
        <p className="detail-description">{repo.description ?? 'Aucune description fournie pour ce dépôt.'}</p>

        <div className="card-badges">
          <Badge variant="accent">
            <Star size={12} />
            {new Intl.NumberFormat('fr-FR').format(repo.stargazers_count)}
          </Badge>
          <Badge>
            <i className="lang-dot" style={{ background: languageColor(repo.language) }} />
            {repo.language ?? 'Non précisé'}
          </Badge>
          <Badge variant={hasLicense(repo) ? 'default' : 'warning'}>
            <ShieldCheck size={12} />
            {hasLicense(repo) ? repo.license?.spdx_id : 'Sans licence'}
          </Badge>
          <Badge>
            <GitBranch size={12} />
            {repo.default_branch}
          </Badge>
          {repo.size !== undefined && repo.size > 0 && (
            <Badge>
              <HardDrive size={12} />
              {fileSize(repo.size * 1024)}
            </Badge>
          )}
          {repo.archived && <Badge variant="warning">Archivé</Badge>}
        </div>

        <div className="project-actions">
          <Button onClick={() => setDownload(repo)}>
            <Download size={16} />
            Télécharger
          </Button>
          <Button variant="outline" asChild>
            <a href={githubUrl} target="_blank" rel="noopener noreferrer">
              GitHub
              <ExternalLink size={15} />
            </a>
          </Button>
        </div>

        <div className="detail-copy-row">
          <button
            type="button"
            className="copy-pill"
            onClick={() => copyText(`git clone https://github.com/${repo.full_name}.git`, 'Commande git clone copiée')}
          >
            <Copy size={13} />
            git clone
          </button>
          <button
            type="button"
            className="copy-pill"
            onClick={() => copyText(githubUrl, 'Lien GitHub copié')}
          >
            <Link2 size={13} />
            Copier le lien
          </button>
        </div>
      </section>

      <Tabs
        tabs={[
          { id: 'overview', label: 'Aperçu' },
          ...(demos.length ? [{ id: 'demo', label: 'Démo', count: demos.length }] : []),
          {
            id: 'releases',
            label: 'Versions',
            ...(releases.data ? { count: releases.data.length } : {}),
          },
          { id: 'info', label: 'Infos' },
        ]}
        value={tab}
        onChange={(v) =>
          void navigate({
            to: '/projet/$proprietaire/$depot',
            params: { proprietaire, depot },
            search: { tab: v },
            resetScroll: false,
          })
        }
      />

      <section className="detail-panel" id={`panel-${tab}`} role="tabpanel" aria-labelledby={`tab-${tab}`}>
        {tab === 'overview' && (
          <>
            {readme.isPending ? (
              <ReadmeSkeleton />
            ) : readme.error ? (
              <ErrorState
                error={readme.error}
                onRetry={() => void readme.refetch()}
                action={
                  <Button variant="outline" asChild>
                    <a href={githubUrl} target="_blank" rel="noopener noreferrer">
                      Lire sur GitHub
                      <ExternalLink size={15} />
                    </a>
                  </Button>
                }
              />
            ) : readme.data === null ? (
              <EmptyState title="Aucun README disponible">
                Ce dépôt ne possède pas de fichier README public. Utilisez l’onglet Infos ou ouvrez-le sur GitHub pour explorer ses fichiers.
              </EmptyState>
            ) : (
              readme.data && (
                <>
                  <div className="readme-meta">
                    <BookOpen size={14} />
                    <span>{readme.data.path}</span>
                  </div>
                  <Readme
                    content={readme.data.content}
                    path={readme.data.path}
                    repo={repo}
                    lang={readmeLang}
                    onLangChange={setReadmeLang}
                  />
                </>
              )
            )}
          </>
        )}

        {tab === 'demo' && (
          <>
            {!demos.length ? (
              <EmptyState title="Aucune démo trouvée">
                Ce projet ne fournit pas de démo publique détectable dans son README.
              </EmptyState>
            ) : (
              demos.map((url) => {
                const isGif = /\.gif(\?|$)/i.test(url);
                const isVideo = /\.(mp4|webm)(\?|$)/i.test(url);
                const embed = getEmbedUrl(url);
                const isPreviewing = previewUrl === url;
                const canInlinePreview = !isGif && !isVideo && !embed;

                return (
                  <div className="demo-item" key={url}>
                    <div className="demo-preview-heading">
                      <strong>
                        {isGif ? 'Démo animée' : isVideo || embed ? 'Démo vidéo' : 'Aperçu du site'}
                      </strong>
                      <span>{new URL(url).hostname}</span>
                    </div>
                    {isGif && (
                      <img src={url} alt={`Démo de ${repo.name}`} loading="lazy" width="640" height="360" />
                    )}
                    {isVideo && <video src={url} controls preload="none" />}
                    {embed && (
                      <iframe
                        className="demo-embed"
                        src={embed}
                        title={`Démo vidéo de ${repo.name}`}
                        loading="lazy"
                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                        allowFullScreen
                      />
                    )}
                    {canInlinePreview && isPreviewing && (
                      <>
                        <iframe
                          className="demo-embed"
                          src={url}
                          title={`Aperçu de ${repo.name}`}
                          sandbox="allow-scripts allow-same-origin allow-popups"
                          loading="lazy"
                        />
                        <p className="demo-note">
                          Si le site refuse l’affichage intégré, utilisez « Ouvrir directement ».
                        </p>
                      </>
                    )}
                    <div className="demo-actions">
                      {canInlinePreview && (
                        <Button
                          variant="default"
                          onClick={() => setPreviewUrl(isPreviewing ? null : url)}
                        >
                          {isPreviewing ? <EyeOff size={15} /> : <Eye size={15} />}
                          {isPreviewing ? 'Fermer l’aperçu' : 'Prévisualiser ici'}
                        </Button>
                      )}
                      <Button variant="outline" asChild>
                        <a href={url} target="_blank" rel="noopener noreferrer">
                          {url === safeUrl(repo.homepage) ? 'Ouvrir le site officiel' : 'Ouvrir directement'}
                          <ExternalLink />
                        </a>
                      </Button>
                    </div>
                  </div>
                );
              })
            )}
          </>
        )}

        {tab === 'releases' && (
          <>
            {releases.isPending ? (
              <ListSkeleton rows={3} label="Chargement des versions publiées…" />
            ) : releases.error ? (
              <ErrorState error={releases.error} onRetry={() => void releases.refetch()} />
            ) : !releases.data?.length ? (
              <EmptyState title="Aucune version publiée">
                Le code source complet de la branche {repo.default_branch} reste disponible via le bouton Télécharger.
              </EmptyState>
            ) : (
              releases.data.map((r) => (
                <article className="release" key={r.id}>
                  <div className="release-title">
                    <h2>{r.name || r.tag_name}</h2>
                    <Badge variant="accent">{r.tag_name}</Badge>
                  </div>
                  <p className="muted-note">Publié le {dateText(r.published_at)}</p>
                  <Readme content={r.body ?? 'Aucune note de version.'} repo={repo} />
                  {r.assets.length > 0 && (
                    <div className="release-assets">
                      {r.assets.map((a) => (
                        <div key={a.id}>
                          <span>
                            {a.name}
                            <small>{fileSize(a.size)}</small>
                          </span>
                          <Button
                            variant="outline"
                            aria-label={`Télécharger ${a.name}`}
                            onClick={() => setDownload(repo)}
                          >
                            <Download />
                            Télécharger
                          </Button>
                        </div>
                      ))}
                    </div>
                  )}
                </article>
              ))
            )}
          </>
        )}

        {tab === 'info' && (
          <>
            <dl className="info-grid">
              {[
                ['Licence', hasLicense(repo) ? (repo.license?.name ?? 'Non détectée') : 'Non détectée'],
                ['Taille du dépôt', fileSize((repo.size ?? 0) * 1024)],
                ['Issues ouvertes', String(repo.open_issues_count ?? 0)],
                ['Créé le', repo.created_at ? dateText(repo.created_at) : 'Non fourni'],
                ['Mis à jour le', dateText(repo.updated_at)],
                ['Branche par défaut', repo.default_branch],
                ['État', repo.archived ? 'Archivé' : 'Actif'],
              ].map(([k, v]) => (
                <div key={k}>
                  <dt>{k}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
            </dl>

            <h2 className="panel-subheading">Répartition des langages</h2>
            {languages.isPending ? (
              <ListSkeleton rows={2} label="Analyse des langages…" />
            ) : languages.error ? (
              <ErrorState error={languages.error} onRetry={() => void languages.refetch()} />
            ) : !langEntries.length ? (
              <p className="muted-note">Aucun langage détecté par GitHub.</p>
            ) : (
              <div className="lang-breakdown">
                {langEntries.map(([lang, bytes]) => {
                  const pct = totalBytes > 0 ? (bytes / totalBytes) * 100 : 0;
                  return (
                    <div className="lang-row" key={lang}>
                      <div className="lang-row-head">
                        <span>
                          <i className="lang-dot" style={{ background: languageColor(lang) }} />
                          <strong>{lang}</strong>
                        </span>
                        <span className="lang-pct">{pct < 0.1 ? '<0.1' : pct.toFixed(1)}%</span>
                      </div>
                      <div className="progress-track">
                        <div
                          className="progress-fill"
                          style={{ width: `${Math.max(2, pct)}%`, background: languageColor(lang) }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <h2 className="panel-subheading">Sujets</h2>
            <div className="card-badges">
              {repo.topics?.length ? (
                repo.topics.map((t) => (
                  <Link key={t} to="/" search={{ q: t }} className="topic-link">
                    <Badge>#{t}</Badge>
                  </Link>
                ))
              ) : (
                <p className="muted-note">Aucun sujet renseigné.</p>
              )}
            </div>
          </>
        )}
      </section>

      {similarRepos.length > 0 && (
        <section className="similar-section" aria-label="Projets similaires">
          <div className="results-title">
            <h2>
              Projets similaires
              <span>{similarRepos.length}</span>
            </h2>
          </div>
          <div className="project-grid">
            {similarRepos.map((item) => (
              <ProjectCard key={item.repo.id} repo={item.repo} reason={item.reason} />
            ))}
          </div>
        </section>
      )}
    </>
  );
}
