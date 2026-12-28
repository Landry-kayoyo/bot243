import { createFileRoute, Link, useRouter } from '@tanstack/react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Download,
  ExternalLink,
  Copy,
  Star,
  GitBranch,
  AlertCircle,
  HardDrive,
  Link2,
  BookOpen,
  Eye,
  EyeOff,
  Languages,
  Folder,
  FolderOpen,
  FileCode2,
  ChevronRight,
  ChevronDown,
  Globe,
  Tag,
  ShieldCheck,
  Calendar,
  CircleDot,
  Terminal,
  Search,
  X,
  Activity,
  Check,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  detailQuery,
  readmeQuery,
  releasesQuery,
  langQuery,
  treeQuery,
  rawFileUrl,
  fetchRawText,
  findCachedRepository,
  metadata,
  fileSize,
  safeUrl,
  type TreeEntry,
} from '@/lib/github';
import { hasLicense, searchRepositories, type SearchResult } from '@/lib/catalogue';
import { buildSimilarSearchQuery, buildTopicCoOccurrence, rankSimilarRepositories } from '@/lib/recommendations';
import { scorecardQuery } from '@/lib/scorecard';
import { tokenizeCode, detectLanguage } from '@/lib/highlight';
import {
  Button,
  Badge,
  FavoriteButton,
  EmptyState,
  ErrorState,
  DetailSkeleton,
  ReadmeSkeleton,
  ListSkeleton,
  ProgressBar,
  ProjectCard,
  languageColor,
  dateText,
  compactNumber,
} from '@/components/catalogue-ui';
import { useApp } from '@/components/catalogue-state';
import { Readme, findDemos, getEmbedUrl, TRANSLATION_LANGUAGES } from '@/components/project-readme';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog';

export const Route = createFileRoute('/projet/$proprietaire/$depot')({
  validateSearch: (s: Record<string, unknown>): { tab?: string } =>
    typeof s['tab'] === 'string' ? { tab: s['tab'] } : {},
  head: ({ params }) =>
    metadata(
      `${params.proprietaire}/${params.depot}`,
      'Détails, arborescence, documentation, versions et téléchargement d’un projet open source sur GitHub.',
    ),
  pendingComponent: DetailSkeleton,
  errorComponent: ({ error, reset }) => <ErrorState error={error} onRetry={reset} />,
  notFoundComponent: () => (
    <EmptyState title="Projet introuvable">Vérifiez le lien du dépôt.</EmptyState>
  ),
  component: Project,
});

interface TreeNode {
  name: string;
  path: string;
  type: 'tree' | 'blob';
  size?: number;
  children: TreeNode[];
}

function buildTree(entries: TreeEntry[]): TreeNode[] {
  const root: TreeNode = { name: '', path: '', type: 'tree', children: [] };
  const map = new Map<string, TreeNode>([['', root]]);

  for (const entry of entries) {
    if (!entry.path) continue;
    const parts = entry.path.split('/');
    let currentPath = '';
    let parent = root;

    for (let i = 0; i < parts.length; i++) {
      const part = parts[i]!;
      currentPath = currentPath ? `${currentPath}/${part}` : part;
      const isLast = i === parts.length - 1;
      const nodeType: 'tree' | 'blob' = isLast && entry.type !== 'tree' ? 'blob' : 'tree';

      let node = map.get(currentPath);
      if (!node) {
        node = {
          name: part,
          path: currentPath,
          type: nodeType,
          ...(isLast && entry.size !== undefined ? { size: entry.size } : {}),
          children: [],
        };
        map.set(currentPath, node);
        parent.children.push(node);
      }
      parent = node;
    }
  }

  const sortNodes = (nodes: TreeNode[]) => {
    nodes.sort((a, b) => {
      if (a.type !== b.type) return a.type === 'tree' ? -1 : 1;
      return a.name.localeCompare(b.name, 'fr');
    });
    for (const n of nodes) {
      if (n.children.length > 0) sortNodes(n.children);
    }
  };
  sortNodes(root.children);
  return root.children;
}

function relativeDateFr(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  const days = Math.max(0, Math.floor(diffMs / 86_400_000));
  if (days === 0) return "aujourd'hui";
  if (days === 1) return 'hier';
  if (days < 30) return `il y a ${days} jours`;
  const months = Math.floor(days / 30);
  if (months < 12) return `il y a ${months} mois`;
  const years = Math.floor(months / 12);
  return years === 1 ? 'il y a 1 an' : `il y a ${years} ans`;
}

function healthStatus(repo: { archived?: boolean; updated_at: string }): {
  label: string;
  tone: 'active' | 'slow' | 'archived';
} {
  if (repo.archived) return { label: 'Archivé', tone: 'archived' };
  const days = (Date.now() - new Date(repo.updated_at).getTime()) / 86_400_000;
  if (days <= 180) return { label: 'Actif', tone: 'active' };
  return { label: 'Maintenance lente', tone: 'slow' };
}

function detectQuickStart(repoFullName: string, repoName: string, entries: TreeEntry[]) {
  const rootFiles = new Set(
    entries
      .filter((e) => e.type !== 'tree' && !e.path.includes('/'))
      .map((e) => e.path.toLowerCase()),
  );
  const clone = `git clone https://github.com/${repoFullName}.git && cd ${repoName}`;
  if (rootFiles.has('docker-compose.yml') || rootFiles.has('docker-compose.yaml')) {
    return { stack: 'Docker Compose', command: `${clone} && docker compose up --build` };
  }
  if (rootFiles.has('dockerfile')) {
    return { stack: 'Docker', command: `${clone} && docker build -t ${repoName.toLowerCase()} .` };
  }
  if (rootFiles.has('requirements.txt')) {
    return { stack: 'Python', command: `${clone} && pip install -r requirements.txt` };
  }
  if (rootFiles.has('pyproject.toml')) {
    return { stack: 'Python', command: `${clone} && pip install .` };
  }
  if (rootFiles.has('package.json')) {
    return { stack: 'Node.js', command: `${clone} && npm install` };
  }
  if (rootFiles.has('cargo.toml')) {
    return { stack: 'Rust', command: `${clone} && cargo build --release` };
  }
  if (rootFiles.has('go.mod')) {
    return { stack: 'Go', command: `${clone} && go build ./...` };
  }
  if (rootFiles.has('makefile')) {
    return { stack: 'Make', command: `${clone} && make` };
  }
  return { stack: 'Git', command: clone };
}

function QuickStartCard({
  fullName,
  name,
  entries,
}: {
  fullName: string;
  name: string;
  entries: TreeEntry[];
}) {
  const [copied, setCopied] = useState(false);
  const qs = useMemo(() => detectQuickStart(fullName, name, entries), [fullName, name, entries]);

  const copy = () => {
    void navigator.clipboard
      .writeText(qs.command)
      .then(() => {
        setCopied(true);
        toast.success('Commande copiée');
        setTimeout(() => setCopied(false), 1800);
      })
      .catch(() => toast.error('Copie bloquée par le navigateur.'));
  };

  return (
    <section className="gh-card ks-quickstart" aria-label="Démarrage rapide">
      <div className="ks-qs-head">
        <span className="ks-qs-label">
          <Terminal size={13} />
          Démarrage rapide
        </span>
        <span className="ks-qs-stack">{qs.stack}</span>
      </div>
      <div className="ks-qs-bar">
        <code>{qs.command}</code>
        <button type="button" className="ks-qs-copy" onClick={copy} aria-label="Copier la commande">
          {copied ? <Check size={14} /> : <Copy size={14} />}
          <span>{copied ? 'Copié' : 'Copier'}</span>
        </button>
      </div>
    </section>
  );
}

const SCORECARD_PRIORITY = ['Maintained', 'Code-Review', 'Branch-Protection', 'Security-Policy', 'Vulnerabilities', 'Dependency-Update-Tool', 'Signed-Releases', 'Token-Permissions'];

const IMAGE_EXT_RE = /\.(png|jpe?g|gif|webp|svg|ico|bmp)$/i;
const BINARY_EXT_RE = /\.(zip|tar|gz|7z|rar|exe|dll|so|dylib|bin|pdf|woff2?|ttf|otf|mp4|webm|mov|mp3|wav)$/i;

function FilePreviewDialog({
  owner,
  repo,
  branch,
  file,
  githubUrl,
  onClose,
}: {
  owner: string;
  repo: string;
  branch: string;
  file: { path: string; size?: number } | null;
  githubUrl: string;
  onClose: () => void;
}) {
  const filePath = file?.path ?? '';
  const isImage = IMAGE_EXT_RE.test(filePath);
  const isBinary = BINARY_EXT_RE.test(filePath);
  const tooLarge = (file?.size ?? 0) > 512 * 1024;
  const rawUrl = file ? rawFileUrl(owner, repo, branch, file.path) : '';
  const blobUrl = file
    ? `${githubUrl}/blob/${encodeURIComponent(branch)}/${file.path
        .split('/')
        .map(encodeURIComponent)
        .join('/')}`
    : githubUrl;

  const content = useQuery({
    queryKey: ['raw-file', owner, repo, branch, filePath],
    queryFn: () => fetchRawText(rawUrl),
    enabled: Boolean(file) && !isImage && !isBinary && !tooLarge,
    staleTime: 300_000,
    retry: false,
    refetchOnWindowFocus: false,
  });

  const highlightedLines = useMemo(() => {
    if (!content.data) return [];
    return tokenizeCode(content.data, filePath);
  }, [content.data, filePath]);

  const langLabel = useMemo(() => detectLanguage(filePath), [filePath]);

  const copyContent = () => {
    if (!content.data) return;
    void navigator.clipboard
      .writeText(content.data)
      .then(() => toast.success('Contenu copié'))
      .catch(() => toast.error('Copie bloquée par le navigateur.'));
  };

  return (
    <Dialog open={Boolean(file)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="file-preview-dialog">
        <div className="fp-head">
          <div className="fp-title-wrap">
            <DialogTitle className="fp-title">{file?.path}</DialogTitle>
            <DialogDescription className="fp-desc">
              {branch}
              {langLabel !== 'plain' ? ` · ${langLabel}` : ''}
              {highlightedLines.length > 0 ? ` · ${highlightedLines.length} lignes` : ''}
              {file?.size !== undefined ? ` · ${fileSize(file.size)}` : ''}
            </DialogDescription>
          </div>
        </div>

        {(content.data || !isBinary) && (
          <div className="fp-toolbar">
            {content.data && (
              <Button variant="ghost" size="sm" className="fp-tool-btn" onClick={copyContent}>
                <Copy size={13} />
                Copier
              </Button>
            )}
            <Button variant="outline" size="sm" className="btn-ghost-outline fp-tool-btn" asChild>
              <a href={blobUrl} target="_blank" rel="noopener noreferrer">
                Ouvrir sur GitHub
                <ExternalLink size={13} />
              </a>
            </Button>
          </div>
        )}

        <div className="fp-body">
          {isImage ? (
            <div className="fp-image-wrap">
              <img src={rawUrl} alt={filePath} loading="lazy" />
            </div>
          ) : isBinary ? (
            <div className="fp-empty">
              <p>Aperçu non disponible pour ce fichier binaire.</p>
              <Button variant="outline" className="btn-ghost-outline" asChild>
                <a href={blobUrl} target="_blank" rel="noopener noreferrer">
                  Voir sur GitHub
                  <ExternalLink size={14} />
                </a>
              </Button>
            </div>
          ) : tooLarge ? (
            <div className="fp-empty">
              <p>Fichier trop volumineux ({fileSize(file?.size)}) pour l’aperçu intégré.</p>
              <Button variant="outline" className="btn-ghost-outline" asChild>
                <a href={blobUrl} target="_blank" rel="noopener noreferrer">
                  Ouvrir sur GitHub
                  <ExternalLink size={14} />
                </a>
              </Button>
            </div>
          ) : content.isPending ? (
            <div className="fp-loading">
              <ProgressBar indeterminate label="Chargement du fichier…" />
            </div>
          ) : content.error ? (
            <ErrorState error={content.error} onRetry={() => void content.refetch()} />
          ) : (
            <div className="code-viewer" role="region" aria-label={`Code de ${filePath}`}>
              <table className="code-table">
                <tbody>
                  {highlightedLines.map((tokens, idx) => (
                    <tr key={idx}>
                      <td className="code-ln" aria-hidden="true">
                        {idx + 1}
                      </td>
                      <td className="code-line">
                        {tokens.map((tok, tIdx) => (
                          <span key={tIdx} className={tok.kind === 'plain' ? undefined : `tok-${tok.kind}`}>
                            {tok.text}
                          </span>
                        ))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function RepoFileTree({
  entries,
  truncated,
  githubUrl,
  branch,
  onSelectFile,
}: {
  entries: TreeEntry[];
  truncated: boolean;
  githubUrl: string;
  branch: string;
  onSelectFile: (file: { path: string; size?: number }) => void;
}) {
  const nodes = useMemo(() => buildTree(entries), [entries]);
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const [collapsed, setCollapsed] = useState(false);
  const [filter, setFilter] = useState('');

  const trimmedFilter = filter.trim().toLowerCase();
  const filteredFiles = useMemo(() => {
    if (!trimmedFilter) return [];
    return entries
      .filter((e) => e.type !== 'tree' && e.path.toLowerCase().includes(trimmedFilter))
      .slice(0, 60);
  }, [entries, trimmedFilter]);

  const toggle = (path: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  };

  if (!nodes.length) return null;

  const renderNodes = (list: TreeNode[], depth: number) =>
    list.map((node) => {
      const isFolder = node.type === 'tree';
      const isOpen = expanded.has(node.path);

      return (
        <div key={node.path}>
          {isFolder ? (
            <button
              type="button"
              className="tree-row tree-folder"
              style={{ paddingLeft: `${12 + depth * 18}px` }}
              onClick={() => toggle(node.path)}
              aria-expanded={isOpen}
            >
              {isOpen ? (
                <ChevronDown size={13} className="tree-chevron" />
              ) : (
                <ChevronRight size={13} className="tree-chevron" />
              )}
              {isOpen ? (
                <FolderOpen size={14} className="tree-icon-folder" />
              ) : (
                <Folder size={14} className="tree-icon-folder" />
              )}
              <span className="tree-name">{node.name}</span>
              <span className="tree-count">{node.children.length}</span>
            </button>
          ) : (
            <button
              type="button"
              className="tree-row tree-file"
              style={{ paddingLeft: `${29 + depth * 18}px` }}
              onClick={() =>
                onSelectFile({
                  path: node.path,
                  ...(node.size !== undefined ? { size: node.size } : {}),
                })
              }
            >
              <FileCode2 size={14} className="tree-icon-file" />
              <span className="tree-name">{node.name}</span>
              {node.size !== undefined && <span className="tree-size">{fileSize(node.size)}</span>}
            </button>
          )}
          {isFolder && isOpen && node.children.length > 0 && renderNodes(node.children, depth + 1)}
        </div>
      );
    });

  return (
    <section className="gh-card" aria-label="Fichiers du dépôt">
      <div className="gh-card-head">
        <div className="gh-card-head-left">
          <span className="gh-branch-pill">
            <GitBranch size={13} />
            {branch}
          </span>
          <span className="gh-muted-meta">{entries.length} éléments</span>
        </div>
        <button
          type="button"
          className="gh-collapse-btn"
          onClick={() => setCollapsed((v) => !v)}
          aria-expanded={!collapsed}
        >
          {collapsed ? 'Afficher' : 'Réduire'}
        </button>
      </div>
      {!collapsed && (
        <>
          <div className="tree-search-bar">
            <Search size={13} className="tree-search-icon" />
            <input
              type="text"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder="Filtrer les fichiers (ex. .py, Dockerfile)…"
              aria-label="Filtrer les fichiers du dépôt"
            />
            {filter && (
              <button
                type="button"
                className="tree-search-clear"
                onClick={() => setFilter('')}
                aria-label="Effacer le filtre"
              >
                <X size={13} />
              </button>
            )}
          </div>
          <div className="file-tree-scroll gh-tree-scroll">
            {trimmedFilter ? (
              filteredFiles.length > 0 ? (
                filteredFiles.map((f) => (
                  <button
                    key={f.path}
                    type="button"
                    className="tree-row tree-file"
                    style={{ paddingLeft: '14px' }}
                    onClick={() =>
                      onSelectFile({
                        path: f.path,
                        ...(f.size !== undefined ? { size: f.size } : {}),
                      })
                    }
                  >
                    <FileCode2 size={14} className="tree-icon-file" />
                    <span className="tree-name">{f.path}</span>
                    {f.size !== undefined && <span className="tree-size">{fileSize(f.size)}</span>}
                  </button>
                ))
              ) : (
                <p className="tree-no-match">Aucun fichier ne correspond à « {filter} ».</p>
              )
            ) : (
              renderNodes(nodes, 0)
            )}
          </div>
          {truncated && (
            <div className="file-tree-note">
              Arborescence partielle (dépôt volumineux).{' '}
              <a href={githubUrl} target="_blank" rel="noopener noreferrer">
                Voir tout sur GitHub
              </a>
            </div>
          )}
        </>
      )}
    </section>
  );
}

function Project() {
  const { proprietaire, depot } = Route.useParams();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { setDownload, lastSearch, favorites, viewedRepos, recordViewedRepo } = useApp();
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [readmeLang, setReadmeLang] = useState<string>('original');
  const [selectedFile, setSelectedFile] = useState<{ path: string; size?: number } | null>(null);
  const [showAllReleases, setShowAllReleases] = useState(false);
  const [loadReleases, setLoadReleases] = useState(false);
  const [loadLanguages, setLoadLanguages] = useState(false);
  const [loadSimilar, setLoadSimilar] = useState(false);
  const [loadScorecard, setLoadScorecard] = useState(false);

  const cachedRepo =
    findCachedRepository(queryClient, proprietaire, depot) ??
    favorites.find((f) => f.full_name.toLowerCase() === `${proprietaire}/${depot}`.toLowerCase()) ??
    viewedRepos.find((f) => f.full_name.toLowerCase() === `${proprietaire}/${depot}`.toLowerCase());

  const detail = useQuery({
    ...detailQuery(proprietaire, depot),
    ...(cachedRepo ? { placeholderData: cachedRepo } : {}),
  });

  const repo = detail.data;

  useEffect(() => {
    if (repo) {
      recordViewedRepo(repo);
    }
  }, [repo, recordViewedRepo]);

  const readme = useQuery({
    ...readmeQuery(proprietaire, depot),
    enabled: Boolean(repo),
  });
  const releases = useQuery({
    ...releasesQuery(proprietaire, depot),
    enabled: Boolean(repo) && loadReleases,
  });
  const languages = useQuery({
    ...langQuery(proprietaire, depot),
    enabled: Boolean(repo) && loadLanguages,
  });
  const scorecard = useQuery({
    ...scorecardQuery(proprietaire, depot),
    enabled: Boolean(repo) && loadScorecard,
  });
  const tree = useQuery({
    ...treeQuery(proprietaire, depot, repo?.default_branch ?? 'main'),
    enabled: Boolean(repo),
  });

  const similarSearchTerm = repo ? buildSimilarSearchQuery(repo) : '';
  const similarQuery = useQuery({
    queryKey: ['similar', repo?.id, similarSearchTerm],
    queryFn: () => searchRepositories(similarSearchTerm, '', 1, 'stars'),
    enabled: Boolean(repo && similarSearchTerm && loadSimilar),
    staleTime: 1_800_000,
    retry: false,
    refetchOnWindowFocus: false,
  });

  const topicCoOccurrence = useMemo(() => {
    const cached = queryClient
      .getQueriesData<SearchResult>({ queryKey: ['search'] })
      .flatMap(([, result]) => result?.items ?? []);
    return buildTopicCoOccurrence([
      ...cached,
      ...favorites,
      ...viewedRepos,
      ...(similarQuery.data?.items ?? []),
      ...(repo ? [repo] : []),
    ]);
  }, [queryClient, favorites, viewedRepos, similarQuery.data?.items, repo]);

  const similarRepos = useMemo(() => {
    if (!repo || !similarQuery.data?.items?.length) return [];
    return rankSimilarRepositories(repo, similarQuery.data.items, topicCoOccurrence, 6, 0.25);
  }, [repo, similarQuery.data?.items, topicCoOccurrence]);

  const demos = repo ? findDemos(readme.data?.content ?? '', repo) : [];

  const back = () => {
    try {
      const url = new URL(lastSearch || '/explorer', 'https://local');
      const targetPath =
        url.pathname === '/favoris' || url.pathname === '/telechargements' || url.pathname === '/'
          ? url.pathname
          : '/explorer';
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

  const githubUrl =
    repo?.html_url ??
    `https://github.com/${encodeURIComponent(proprietaire)}/${encodeURIComponent(depot)}`;
  const homepageUrl = safeUrl(repo?.homepage);

  if (!repo && detail.isPending) {
    return (
      <>
        <Button variant="ghost" className="back-button" onClick={back}>
          <ArrowLeft size={15} />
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
          <ArrowLeft size={15} />
          Retour
        </Button>
        <ErrorState
          error={detail.error}
          onRetry={() => void detail.refetch()}
          action={
            <Button variant="default" className="btn-solid" asChild>
              <a href={githubUrl} target="_blank" rel="noopener noreferrer">
                Ouvrir sur GitHub
                <ExternalLink size={14} />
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
  const visibleReleases = showAllReleases
    ? (releases.data ?? [])
    : (releases.data ?? []).slice(0, 1);
  const scorecardChecks = [...(scorecard.data?.checks ?? [])]
    .sort((a, b) => {
      const aIndex = SCORECARD_PRIORITY.indexOf(a.name);
      const bIndex = SCORECARD_PRIORITY.indexOf(b.name);
      return (aIndex < 0 ? 999 : aIndex) - (bIndex < 0 ? 999 : bIndex);
    })
    .slice(0, 6);

  return (
    <div className="gh-page">
      {/* Top bar */}
      <div className="gh-topbar">
        <Button variant="ghost" className="back-button" onClick={back}>
          <ArrowLeft size={15} />
          Retour
        </Button>
      </div>

      {detail.isFetching && (
        <div className="detail-refreshing">
          <ProgressBar indeterminate label="Actualisation…" />
        </div>
      )}

      {detail.isError && (
        <div className="detail-stale-banner" role="status">
          <AlertCircle size={15} />
          <span>Données locales affichées (GitHub inaccessible).</span>
          <Button variant="ghost" size="sm" onClick={() => void detail.refetch()}>
            Réessayer
          </Button>
        </div>
      )}

      {/* Repository Header (GitHub style) */}
      <header className="gh-header">
        <div className="gh-title-row">
          <div className="gh-breadcrumb">
            <Link
              to="/profil/$utilisateur"
              params={{ utilisateur: proprietaire }}
              className="gh-owner transition-colors hover:text-emerald-400"
            >
              {proprietaire}
            </Link>
            <span className="gh-slash">/</span>
            <h1>{repo.name}</h1>
            {repo.archived && <Badge variant="warning">Archivé</Badge>}
          </div>
          <FavoriteButton repo={repo} />
        </div>

        <div className="gh-actions">
          <Button className="btn-solid" onClick={() => setDownload(repo)}>
            <Download size={14} />
            Télécharger
          </Button>
          <Button variant="outline" className="btn-ghost-outline" asChild>
            <a href={githubUrl} target="_blank" rel="noopener noreferrer">
              GitHub
              <ExternalLink size={13} />
            </a>
          </Button>
          <button
            type="button"
            className="copy-chip-v3"
            onClick={() =>
              copyText(`git clone https://github.com/${repo.full_name}.git`, 'git clone copié')
            }
            aria-label="Copier la commande git clone"
          >
            <Copy size={13} />
            <span>git clone</span>
          </button>
          <button
            type="button"
            className="copy-chip-v3"
            onClick={() => copyText(githubUrl, 'Lien copié')}
            aria-label="Copier le lien GitHub"
          >
            <Link2 size={13} />
            <span>Lien</span>
          </button>
        </div>
      </header>

      {/* Main 2-column GitHub Layout */}
      <div className="gh-layout">
        {/* LEFT COLUMN: Quick Start + File Tree + README + Demos */}
        <div className="gh-main">
          {tree.data && (
            <QuickStartCard
              fullName={repo.full_name}
              name={repo.name}
              entries={tree.data.entries}
            />
          )}

          {tree.isPending ? (
            <section className="gh-card">
              <div className="gh-card-head">
                <span className="gh-branch-pill">
                  <GitBranch size={13} />
                  {repo.default_branch}
                </span>
              </div>
              <div style={{ padding: '12px 16px' }}>
                <ListSkeleton rows={3} label="Chargement des fichiers…" />
              </div>
            </section>
          ) : tree.error ? (
            <ErrorState error={tree.error} onRetry={() => void tree.refetch()} />
          ) : (
            tree.data && (
              <RepoFileTree
                entries={tree.data.entries}
                truncated={tree.data.truncated}
                githubUrl={githubUrl}
                branch={repo.default_branch}
                onSelectFile={setSelectedFile}
              />
            )
          )}

          {/* README Card */}
          <section className="gh-card" aria-label="Documentation README">
            <div className="gh-card-head">
              <div className="gh-card-head-left">
                <BookOpen size={14} className="gh-head-icon" />
                <strong>{readme.data?.path ?? 'README'}</strong>
              </div>
              {readme.data && (
                <div className="lang-select-v3">
                  <Languages size={13} />
                  <select
                    value={readmeLang}
                    onChange={(e) => setReadmeLang(e.target.value)}
                    aria-label="Choisir la langue de traduction"
                  >
                    {TRANSLATION_LANGUAGES.map((item) => (
                      <option key={item.code} value={item.code}>
                        {item.code === 'original' ? 'Original' : item.label}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
            <div className="gh-readme-body">
              {readme.isPending ? (
                <ReadmeSkeleton />
              ) : readme.error ? (
                <ErrorState
                  error={readme.error}
                  onRetry={() => void readme.refetch()}
                  action={
                    <Button variant="outline" className="btn-ghost-outline" asChild>
                      <a href={githubUrl} target="_blank" rel="noopener noreferrer">
                        Lire sur GitHub
                        <ExternalLink size={14} />
                      </a>
                    </Button>
                  }
                />
              ) : readme.data === null ? (
                <p className="muted-note" style={{ margin: 0 }}>
                  Aucun fichier README public dans ce dépôt.
                </p>
              ) : (
                readme.data && (
                  <Readme
                    content={readme.data.content}
                    path={readme.data.path}
                    repo={repo}
                    lang={readmeLang}
                    onLangChange={setReadmeLang}
                  />
                )
              )}
            </div>
          </section>

          {/* Demos (shown cleanly below README when present) */}
          {demos.length > 0 && (
            <section className="gh-card" aria-label="Démos et aperçus">
              <div className="gh-card-head">
                <div className="gh-card-head-left">
                  <Eye size={14} className="gh-head-icon" />
                  <strong>Démos & aperçus</strong>
                  <span className="gh-muted-meta">{demos.length}</span>
                </div>
              </div>
              <div className="gh-demos-body">
                {demos.map((url) => {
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
                        <img
                          src={url}
                          alt={`Démo de ${repo.name}`}
                          loading="lazy"
                          width="640"
                          height="360"
                        />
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
                            className="btn-solid"
                            onClick={() => setPreviewUrl(isPreviewing ? null : url)}
                          >
                            {isPreviewing ? <EyeOff size={14} /> : <Eye size={14} />}
                            {isPreviewing ? 'Fermer l’aperçu' : 'Prévisualiser ici'}
                          </Button>
                        )}
                        <Button variant="outline" className="btn-ghost-outline" asChild>
                          <a href={url} target="_blank" rel="noopener noreferrer">
                            {url === homepageUrl ? 'Site officiel' : 'Ouvrir'}
                            <ExternalLink size={13} />
                          </a>
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </div>

        {/* RIGHT SIDEBAR: About + Languages + Releases */}
        <aside className="gh-sidebar" aria-label="Informations du dépôt">
          {/* À propos */}
          <section className="gh-side-section">
            <h2>À propos</h2>
            {repo.description ? (
              <p className="gh-about-desc">{repo.description}</p>
            ) : (
              <p className="gh-about-desc is-empty">Aucune description renseignée.</p>
            )}

            {homepageUrl && (
              <a
                className="gh-homepage"
                href={homepageUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                <Link2 size={14} />
                <span>{new URL(homepageUrl).hostname}</span>
              </a>
            )}

            {repo.topics && repo.topics.length > 0 && (
              <div className="gh-topics">
                {repo.topics.map((t) => (
                  <Link key={t} to="/explorer" search={{ q: t }} className="gh-topic">
                    {t}
                  </Link>
                ))}
              </div>
            )}

            <ul className="gh-stats-list">
              <li>
                <Activity size={14} />
                <span className={`health-pill health-${healthStatus(repo).tone}`}>
                  {healthStatus(repo).label}
                </span>
              </li>
              <li>
                <Star size={14} className="gh-stat-star" />
                <span>
                  <strong>{new Intl.NumberFormat('fr-FR').format(repo.stargazers_count)}</strong>{' '}
                  étoiles
                </span>
              </li>
              <li>
                <ShieldCheck size={14} />
                <span>{hasLicense(repo) ? (repo.license?.spdx_id ?? 'Licence') : 'Sans licence'}</span>
              </li>
              <li>
                <HardDrive size={14} />
                <span>{fileSize((repo.size ?? 0) * 1024)}</span>
              </li>
              <li>
                <CircleDot size={14} />
                <span>{repo.open_issues_count ?? 0} issues ouvertes</span>
              </li>
              <li>
                <Calendar size={14} />
                <span title={dateText(repo.updated_at)}>
                  Mis à jour {relativeDateFr(repo.updated_at)}
                </span>
              </li>
              {homepageUrl && (
                <li>
                  <Globe size={14} />
                  <a href={homepageUrl} target="_blank" rel="noopener noreferrer">
                    Site web
                  </a>
                </li>
              )}
            </ul>
          </section>

          {/* OpenSSF Scorecard, fetched only on explicit demand */}
          <section className="gh-side-section" aria-label="OpenSSF Scorecard">
            <div className="gh-side-head">
              <h2>OpenSSF Scorecard</h2>
              {scorecard.data && <span className="gh-muted-meta">{scorecard.data.score.toFixed(1)}/10</span>}
            </div>
            {!loadScorecard ? (
              <button
                type="button"
                className="gh-more-btn"
                style={{ marginTop: 0 }}
                onClick={() => setLoadScorecard(true)}
              >
                Charger le score OpenSSF
              </button>
            ) : scorecard.isPending ? (
              <p className="gh-muted-meta">Chargement du score…</p>
            ) : scorecard.error ? (
              <div className="scorecard-error">
                <p className="gh-muted-meta">{scorecard.error.message}</p>
                <button type="button" className="gh-more-btn" onClick={() => void scorecard.refetch()}>
                  Réessayer
                </button>
              </div>
            ) : !scorecard.data ? (
              <p className="gh-muted-meta">Non évalué</p>
            ) : (
              <>
                <div className="scorecard-score" aria-label={`Score OpenSSF ${scorecard.data.score.toFixed(1)} sur 10`}>
                  <strong>{scorecard.data.score.toFixed(1)}</strong>
                  <span>/10</span>
                </div>
                {scorecardChecks.length > 0 ? (
                  <ul className="scorecard-checks">
                    {scorecardChecks.map((check) => (
                      <li key={check.name}>
                        <span>{check.name}</span>
                        <strong>{check.score}/10</strong>
                        {check.reason && <small>{check.reason}</small>}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="gh-muted-meta">Aucun détail de contrôle disponible.</p>
                )}
              </>
            )}
          </section>

          {/* Langages */}
          <section className="gh-side-section">
            <h2>Langages</h2>
            {!loadLanguages ? (
              <div className="gh-lazy-row">
                {repo.language && (
                  <span className="pc-lang" style={{ fontSize: '12.5px', color: 'var(--foreground)' }}>
                    <i className="lang-dot" style={{ background: languageColor(repo.language) }} />
                    {repo.language}
                  </span>
                )}
                <button
                  type="button"
                  className="gh-more-btn"
                  onClick={() => setLoadLanguages(true)}
                >
                  Afficher la répartition
                </button>
              </div>
            ) : languages.isPending ? (
              <p className="gh-muted-meta">Chargement…</p>
            ) : languages.error ? (
              <p className="gh-muted-meta">Répartition indisponible.</p>
            ) : !langEntries.length ? (
              <p className="gh-muted-meta">Aucun langage détecté.</p>
            ) : (
              <>
                <div className="gh-lang-bar" role="img" aria-label="Répartition des langages">
                  {langEntries.map(([lang, bytes]) => {
                    const pct = totalBytes > 0 ? (bytes / totalBytes) * 100 : 0;
                    return (
                      <span
                        key={lang}
                        title={`${lang} ${pct.toFixed(1)}%`}
                        style={{
                          width: `${Math.max(1, pct)}%`,
                          background: languageColor(lang),
                        }}
                      />
                    );
                  })}
                </div>
                <ul className="gh-lang-legend">
                  {langEntries.slice(0, 6).map(([lang, bytes]) => {
                    const pct = totalBytes > 0 ? (bytes / totalBytes) * 100 : 0;
                    return (
                      <li key={lang}>
                        <i className="lang-dot" style={{ background: languageColor(lang) }} />
                        <strong>{lang}</strong>
                        <span>{pct < 0.1 ? '<0.1' : pct.toFixed(1)}%</span>
                      </li>
                    );
                  })}
                </ul>
              </>
            )}
          </section>

          {/* Releases / Versions */}
          <section className="gh-side-section">
            <div className="gh-side-head">
              <h2>Versions</h2>
              {releases.data && releases.data.length > 0 && (
                <span className="gh-muted-meta">{releases.data.length}</span>
              )}
            </div>

            {!loadReleases ? (
              <button
                type="button"
                className="gh-more-btn"
                style={{ marginTop: 0 }}
                onClick={() => setLoadReleases(true)}
              >
                Charger les versions publiées
              </button>
            ) : releases.isPending ? (
              <p className="gh-muted-meta">Chargement…</p>
            ) : releases.error ? (
              <p className="gh-muted-meta">Versions indisponibles.</p>
            ) : !releases.data?.length ? (
              <p className="gh-muted-meta">Aucune version publiée.</p>
            ) : (
              <>
                <div className="gh-releases-list">
                  {visibleReleases.map((r) => (
                    <div className="gh-release-item" key={r.id}>
                      <div className="gh-release-head">
                        <Tag size={13} className="gh-release-icon" />
                        <a href={r.html_url} target="_blank" rel="noopener noreferrer">
                          {r.name || r.tag_name}
                        </a>
                      </div>
                      <span className="gh-release-meta">
                        {r.tag_name} · {dateText(r.published_at)}
                      </span>
                    </div>
                  ))}
                </div>
                {releases.data.length > 1 && (
                  <button
                    type="button"
                    className="gh-more-btn"
                    onClick={() => setShowAllReleases((v) => !v)}
                  >
                    {showAllReleases
                      ? 'Voir moins'
                      : `Voir les ${releases.data.length} versions`}
                  </button>
                )}
              </>
            )}
          </section>

          {/* Projets similaires (on-demand to preserve Search API quota) */}
          {similarSearchTerm && !loadSimilar && (
            <section className="gh-side-section">
              <button
                type="button"
                className="gh-more-btn"
                style={{ marginTop: 0 }}
                onClick={() => setLoadSimilar(true)}
              >
                Voir des projets similaires
              </button>
            </section>
          )}
        </aside>
      </div>

      {/* Similar repositories */}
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

      {/* In-app file preview modal */}
      <FilePreviewDialog
        owner={proprietaire}
        repo={depot}
        branch={repo.default_branch}
        file={selectedFile}
        githubUrl={githubUrl}
        onClose={() => setSelectedFile(null)}
      />
    </div>
  );
}
