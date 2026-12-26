import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { Link, useRouterState } from '@tanstack/react-router';
import { Bookmark, Download, Search, Shield, Sun, Moon } from 'lucide-react';
import { toast, Toaster } from 'sonner';
import { archiveUrl, hasLicense, type Repository } from '@/lib/catalogue';
import { safeUrl, fileSize, releasesQuery } from '@/lib/github';
import { useIsFetching, useQuery } from '@tanstack/react-query';
import { Button, ConfirmDialog, ErrorState, Badge, ListSkeleton, TopProgressBar } from './catalogue-ui';

export interface DownloadEntry {
  id: string;
  project: string;
  filename: string;
  version: string;
  date: string;
  size?: number;
  url: string;
}

interface State {
  favorites: Repository[];
  history: DownloadEntry[];
  ready: boolean;
  toggleFavorite: (r: Repository) => void;
  setDownload: (r: Repository | null) => void;
  removeDownload: (id: string) => void;
  clearHistory: () => void;
  launch: (r: DownloadEntry) => void;
  lastSearch: string;
  setLastSearch: (s: string) => void;
}

const Context = createContext<State | null>(null);

export function useApp() {
  const s = useContext(Context);
  if (!s) throw new Error('Contexte indisponible');
  return s;
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [favorites, setFavorites] = useState<Repository[]>([]);
  const [history, setHistory] = useState<DownloadEntry[]>([]);
  const [ready, setReady] = useState(false);
  const [download, setDownload] = useState<Repository | null>(null);
  const [lastSearch, setLastSearch] = useState('/');

  useEffect(() => {
    try {
      const f: unknown = JSON.parse(localStorage.getItem('kaliscope-favorites') ?? '[]');
      const h: unknown = JSON.parse(localStorage.getItem('kaliscope-downloads') ?? '[]');
      if (Array.isArray(f)) {
        setFavorites(
          f.filter(
            (r) =>
              r &&
              typeof r.id === 'number' &&
              typeof r.name === 'string' &&
              typeof r.full_name === 'string' &&
              typeof r.default_branch === 'string' &&
              typeof r.updated_at === 'string' &&
              safeUrl(r.html_url)?.startsWith('https://github.com/'),
          ),
        );
      }
      if (Array.isArray(h)) {
        setHistory(
          h.filter(
            (r) =>
              r &&
              typeof r.id === 'string' &&
              typeof r.project === 'string' &&
              typeof r.filename === 'string' &&
              typeof r.version === 'string' &&
              typeof r.date === 'string' &&
              safeDownload(r.url),
          ),
        );
      }
    } catch {
      toast.error('Impossible de lire vos données locales.');
    }
    setReady(true);
  }, []);

  const save = (key: string, value: unknown) => {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch {
      toast.error('Le navigateur bloque le stockage local.');
      return false;
    }
  };

  const toggleFavorite = (r: Repository) => {
    const exists = favorites.some((f) => f.id === r.id);
    const next = exists ? favorites.filter((f) => f.id !== r.id) : [...favorites, r];
    if (save('kaliscope-favorites', next)) {
      setFavorites(next);
      toast.success(exists ? 'Favori retiré' : 'Projet ajouté aux favoris');
    }
  };

  const launch = (entry: DownloadEntry) => {
    if (!safeDownload(entry.url)) {
      toast.error('Lien de téléchargement invalide.');
      return;
    }
    const next = [{ ...entry, id: crypto.randomUUID(), date: new Date().toISOString() }, ...history];
    if (save('kaliscope-downloads', next)) setHistory(next);
    const a = document.createElement('a');
    a.href = entry.url;
    a.download = entry.filename;
    a.rel = 'noopener noreferrer';
    a.style.display = 'none';
    document.body.append(a);
    a.click();
    a.remove();
    toast.success('Téléchargement lancé');
    setDownload(null);
  };

  const removeDownload = (id: string) => {
    const next = history.filter((h) => h.id !== id);
    if (save('kaliscope-downloads', next)) setHistory(next);
  };

  const clearHistory = () => {
    if (save('kaliscope-downloads', [])) {
      setHistory([]);
      toast.success('Historique vidé');
    }
  };

  return (
    <Context.Provider
      value={{
        favorites,
        history,
        ready,
        toggleFavorite,
        setDownload,
        launch,
        removeDownload,
        clearHistory,
        lastSearch,
        setLastSearch,
      }}
    >
      <AppChrome>{children}</AppChrome>
      {download && <DownloadDialog repo={download} onClose={() => setDownload(null)} />}
      <Toast />
    </Context.Provider>
  );
}

export function safeDownload(url: unknown) {
  if (typeof url !== 'string') return false;
  const safe = safeUrl(url);
  if (!safe) return false;
  const host = new URL(safe).hostname;
  return host === 'github.com' || host === 'codeload.github.com';
}

export function Toast() {
  return <Toaster position="top-center" toastOptions={{ className: 'app-toast' }} />;
}

function AppChrome({ children }: { children: ReactNode }) {
  const { favorites, history, ready } = useApp();
  const path = useRouterState({ select: (s) => s.location.pathname });
  const isNavigating = useRouterState({ select: (s) => s.status === 'pending' });
  const isFetching = useIsFetching();
  const [light, setLight] = useState(false);

  useEffect(() => {
    try {
      const l = localStorage.getItem('kaliscope-theme') === 'light';
      setLight(l);
      document.documentElement.dataset['theme'] = l ? 'light' : 'dark';
    } catch {
      /* Default dark remains available. */
    }
  }, []);

  const switchTheme = () => {
    const next = !light;
    setLight(next);
    document.documentElement.dataset['theme'] = next ? 'light' : 'dark';
    try {
      localStorage.setItem('kaliscope-theme', next ? 'light' : 'dark');
    } catch {
      toast.error('Le thème ne peut pas être conservé.');
    }
  };

  const links = [
    { to: '/' as const, label: 'Recherche', icon: Search, count: null },
    { to: '/favoris' as const, label: 'Favoris', icon: Bookmark, count: favorites.length },
    { to: '/telechargements' as const, label: 'Téléchargements', icon: Download, count: history.length },
  ];

  return (
    <>
      <header className="app-header">
        <div className="header-inner">
          <Link to="/" className="brand" aria-label="KaliScope, accueil">
            <span className="brand-mark">
              <Shield size={20} />
            </span>
            <span>
              Kali<span>Scope</span>
            </span>
          </Link>
          <nav className="app-navigation" aria-label="Navigation principale">
            {links.map(({ to, label, icon: Icon, count }) => (
              <Link key={to} to={to} className={path === to ? 'active' : ''}>
                <Icon size={17} />
                <span>{label}</span>
                {count !== null && count > 0 && <span className="nav-count">{count}</span>}
              </Link>
            ))}
          </nav>
          <Button
            size="icon"
            variant="ghost"
            aria-label={light ? 'Activer le thème sombre' : 'Activer le thème clair'}
            disabled={!ready}
            onClick={switchTheme}
          >
            {light ? <Moon /> : <Sun />}
          </Button>
        </div>
        <TopProgressBar active={isNavigating || isFetching > 0} />
      </header>
      <main className="main-content">{children}</main>
      <footer className="app-footer">
        <span>
          <Shield size={14} />
          Utilisez ces outils uniquement sur des systèmes autorisés.
        </span>
        <span>API publique GitHub · Sans compte · Favoris locaux</span>
      </footer>
    </>
  );
}

function DownloadDialog({ repo, onClose }: { repo: Repository; onClose: () => void }) {
  const { launch } = useApp();
  const [selection, setSelection] = useState('source');
  const [showReleases, setShowReleases] = useState(false);
  const [owner = '', name = ''] = repo.full_name.split('/');
  const releases = useQuery({ ...releasesQuery(owner, name), enabled: showReleases });
  const assets = releases.data?.flatMap((r) => r.assets.map((a) => ({ ...a, version: r.tag_name }))) ?? [];
  const source = {
    id: '',
    project: repo.full_name,
    filename: `${repo.name}-${repo.default_branch}.zip`,
    version: repo.default_branch,
    date: '',
    url: archiveUrl(repo),
  };
  const selected = assets.find((a) => String(a.id) === selection);

  return (
    <ConfirmDialog
      open
      onClose={onClose}
      title={`Télécharger ${repo.name}`}
      description="Vérifiez le code, la fiabilité et la compatibilité du projet avant toute installation. Rien ne sera exécuté automatiquement."
    >
      <div className="download-warning">
        {repo.archived && <p>Attention : ce dépôt est archivé et n’est plus maintenu.</p>}
        {!hasLicense(repo) && <p>Sans licence détectée : vérifiez vos droits d’utilisation.</p>}
      </div>
      <label className="download-choice">
        <input
          type="radio"
          name="file"
          checked={selection === 'source'}
          onChange={() => setSelection('source')}
        />
        <span>
          <strong>Code source ZIP</strong>
          <small>Branche {repo.default_branch} · Archive GitHub codeload</small>
        </span>
        <Badge variant="accent">Source</Badge>
      </label>
      {!showReleases && (
        <Button variant="outline" onClick={() => setShowReleases(true)}>
          Choisir un fichier de release
        </Button>
      )}
      {showReleases && (
        <div className="asset-list">
          {releases.isPending && <ListSkeleton rows={2} label="Chargement des releases…" />}
          {releases.error && <ErrorState error={releases.error} onRetry={() => void releases.refetch()} />}
          {releases.data && !assets.length && (
            <p className="muted-note">Aucun fichier binaire de release disponible.</p>
          )}
          {assets.map((a) => (
            <label className="download-choice" key={a.id}>
              <input
                type="radio"
                name="file"
                checked={selection === String(a.id)}
                onChange={() => setSelection(String(a.id))}
              />
              <span>
                <strong>{a.name}</strong>
                <small>
                  {a.version} · {fileSize(a.size)}
                </small>
              </span>
            </label>
          ))}
        </div>
      )}
      <div className="dialog-actions">
        <Button variant="outline" onClick={onClose}>
          Annuler
        </Button>
        <Button
          disabled={selection !== 'source' && !selected}
          onClick={() =>
            launch(
              selected
                ? {
                    ...source,
                    filename: selected.name,
                    version: selected.version,
                    size: selected.size,
                    url: selected.browser_download_url,
                  }
                : source,
            )
          }
        >
          <Download />
          Confirmer le téléchargement
        </Button>
      </div>
    </ConfirmDialog>
  );
}
