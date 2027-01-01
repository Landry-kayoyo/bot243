import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useNavigate, useRouterState } from '@tanstack/react-router';
import { Bookmark, Download, Compass, Shield, Sun, Moon, Search, Smartphone, TriangleAlert, Bell, Check, ArrowUpRight } from 'lucide-react';
import { toast, Toaster } from 'sonner';
import { archiveUrl, DOMAINS, hasLicense, type Repository } from '@/lib/catalogue';
import { safeUrl, fileSize, releasesQuery, getRateLimit, subscribeRateLimit, fetchLatestRelease, GithubApiError, type RateLimitState } from '@/lib/github';
import { useIsFetching, useQuery } from '@tanstack/react-query';
import { nextReleaseState, selectFavoritesForReleaseCheck, unreadFavoriteReleases, syncAppBadge, type AppBadgeTarget, type FavoriteReleaseState } from '@/lib/release-alerts';
import { Popover, PopoverContent, PopoverTrigger } from './ui/popover';
import { Button, ConfirmDialog, ErrorState, Badge, ListSkeleton, TopProgressBar } from './catalogue-ui';
import { CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList, CommandSeparator } from './ui/command';

export interface DownloadEntry {
  id: string;
  project: string;
  filename: string;
  version: string;
  date: string;
  size?: number;
  url: string;
  topics?: string[];
}

interface DismissedData {
  ids: number[];
  topics: Record<string, number>;
}

interface State {
  favorites: Repository[];
  history: DownloadEntry[];
  searchHistory: string[];
  viewedRepos: Repository[];
  dismissed: DismissedData;
  seenCounts: Record<number, number>;
  releaseAlerts: Record<string, FavoriteReleaseState>;
  ready: boolean;
  toggleFavorite: (r: Repository) => void;
  setDownload: (r: Repository | null) => void;
  removeDownload: (id: string) => void;
  clearHistory: () => void;
  launch: (r: DownloadEntry) => void;
  addSearchHistory: (q: string) => void;
  removeSearchHistory: (q: string) => void;
  clearSearchHistory: () => void;
  recordViewedRepo: (r: Repository) => void;
  dismissRepo: (r: Repository) => void;
  markSeen: (ids: number[]) => void;
  markReleaseSeen: (fullName: string) => void;
  lastSearch: string;
  setLastSearch: (s: string) => void;
}

const Context = createContext<State | null>(null);

export function useApp() {
  const s = useContext(Context);
  if (!s) throw new Error('Contexte indisponible');
  return s;
}

function safeRead<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [favorites, setFavorites] = useState<Repository[]>([]);
  const [history, setHistory] = useState<DownloadEntry[]>([]);
  const [searchHistory, setSearchHistory] = useState<string[]>([]);
  const [viewedRepos, setViewedRepos] = useState<Repository[]>([]);
  const [dismissed, setDismissed] = useState<DismissedData>({ ids: [], topics: {} });
  const [seenCounts, setSeenCounts] = useState<Record<number, number>>({});
  const [releaseAlerts, setReleaseAlerts] = useState<Record<string, FavoriteReleaseState>>({});
  const [ready, setReady] = useState(false);
  const releaseCheckRunning = useRef(false);
  const [download, setDownload] = useState<Repository | null>(null);
  const [lastSearch, setLastSearch] = useState('/');

  useEffect(() => {
    try {
      const f = safeRead<unknown>('kaliscope-favorites', []);
      const h = safeRead<unknown>('kaliscope-downloads', []);
      const sh = safeRead<unknown>('kaliscope-search-history', []);
      const vr = safeRead<unknown>('kaliscope-viewed', []);
      const dm = safeRead<unknown>('kaliscope-dismissed', { ids: [], topics: {} });
      const sc = safeRead<unknown>('kaliscope-seen', {});
      const ra = safeRead<unknown>('kaliscope-release-alerts', {});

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
      if (Array.isArray(sh)) {
        setSearchHistory(sh.filter((x): x is string => typeof x === 'string' && x.trim().length > 0).slice(0, 8));
      }
      if (Array.isArray(vr)) {
        setViewedRepos(
          vr.filter(
            (r) => r && typeof r.id === 'number' && typeof r.full_name === 'string',
          ).slice(0, 20),
        );
      }
      if (dm && typeof dm === 'object' && Array.isArray((dm as DismissedData).ids)) {
        setDismissed({
          ids: (dm as DismissedData).ids.filter((id): id is number => typeof id === 'number'),
          topics:
            (dm as DismissedData).topics && typeof (dm as DismissedData).topics === 'object'
              ? (dm as DismissedData).topics
              : {},
        });
      }
      if (sc && typeof sc === 'object') {
        setSeenCounts(sc as Record<number, number>);
      }
      if (ra && typeof ra === 'object' && !Array.isArray(ra)) {
        const valid = Object.entries(ra as Record<string, unknown>).flatMap(([key, value]) => {
          if (!value || typeof value !== 'object') return [];
          const state = value as Partial<FavoriteReleaseState>;
          if (typeof state.checkedAt !== 'string' || (state.tag !== null && typeof state.tag !== 'string')) return [];
          return [[key, { tag: state.tag ?? null, checkedAt: state.checkedAt, hasNew: Boolean(state.hasNew) }]];
        });
        setReleaseAlerts(Object.fromEntries(valid));
      }
    } catch {
      toast.error('Impossible de lire vos données locales.');
    }
    setReady(true);
  }, []);

  const save = useCallback((key: string, value: unknown) => {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch {
      toast.error('Le navigateur bloque le stockage local.');
      return false;
    }
  }, []);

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

  const addSearchHistory = useCallback(
    (raw: string) => {
      const q = raw.trim();
      if (!q) return;
      setSearchHistory((prev) => {
        const next = [q, ...prev.filter((item) => item.toLowerCase() !== q.toLowerCase())].slice(0, 8);
        save('kaliscope-search-history', next);
        return next;
      });
    },
    [save],
  );

  const removeSearchHistory = useCallback(
    (q: string) => {
      setSearchHistory((prev) => {
        const next = prev.filter((item) => item !== q);
        save('kaliscope-search-history', next);
        return next;
      });
    },
    [save],
  );

  const clearSearchHistory = useCallback(() => {
    setSearchHistory([]);
    save('kaliscope-search-history', []);
    toast.success('Historique de recherche effacé');
  }, [save]);

  const recordViewedRepo = useCallback(
    (r: Repository) => {
      setViewedRepos((prev) => {
        const next = [r, ...prev.filter((item) => item.id !== r.id)].slice(0, 20);
        try {
          localStorage.setItem('kaliscope-viewed', JSON.stringify(next));
        } catch {
          /* ignore quota errors */
        }
        return next;
      });
    },
    [],
  );

  const dismissRepo = useCallback(
    (r: Repository) => {
      setDismissed((prev) => {
        const ids = prev.ids.includes(r.id) ? prev.ids : [...prev.ids, r.id];
        const topics = { ...prev.topics };
        for (const t of r.topics ?? []) {
          const key = t.toLowerCase();
          topics[key] = (topics[key] ?? 0) + 1;
        }
        const next = { ids: ids.slice(-100), topics };
        try {
          localStorage.setItem('kaliscope-dismissed', JSON.stringify(next));
        } catch {
          /* ignore quota errors */
        }
        return next;
      });
      toast.success('Projet masqué des recommandations');
    },
    [],
  );

  const markSeen = useCallback((ids: number[]) => {
    if (!ids.length) return;
    setSeenCounts((prev) => {
      const next = { ...prev };
      for (const id of ids) {
        next[id] = (next[id] ?? 0) + 1;
      }
      try {
        localStorage.setItem('kaliscope-seen', JSON.stringify(next));
      } catch {
        /* ignore quota errors */
      }
      return next;
    });
  }, []);

  const markReleaseSeen = useCallback((fullName: string) => {
    const key = fullName.toLowerCase();
    setReleaseAlerts((prev) => {
      const current = prev[key];
      if (!current?.hasNew) return prev;
      const next = { ...prev, [key]: { ...current, hasNew: false } };
      save('kaliscope-release-alerts', next);
      return next;
    });
    toast.success('Nouvelle version marquée comme vue');
  }, [save]);

  useEffect(() => {
    if (!ready || !favorites.length || releaseCheckRunning.current) return;
    const lastCheckAt = safeRead<string>('kaliscope-release-last-check', '');
    const candidates = selectFavoritesForReleaseCheck(favorites, releaseAlerts, lastCheckAt || null);
    if (!candidates.length) return;

    releaseCheckRunning.current = true;
    save('kaliscope-release-last-check', new Date().toISOString());
    void (async () => {
      for (const favorite of candidates) {
        const [owner = '', name = ''] = favorite.full_name.split('/');
        if (!owner || !name) continue;
        try {
          const latest = await fetchLatestRelease(owner, name);
          const checkedAt = new Date().toISOString();
          const key = favorite.full_name.toLowerCase();
          setReleaseAlerts((prev) => {
            const next = { ...prev, [key]: nextReleaseState(prev[key], latest?.tag_name ?? null, checkedAt) };
            save('kaliscope-release-alerts', next);
            return next;
          });
        } catch (error) {
          if (error instanceof GithubApiError && error.isRateLimit) break;
        }
      }
      releaseCheckRunning.current = false;
    })();
  }, [ready, favorites, releaseAlerts, save]);

  return (
    <Context.Provider
      value={{
        favorites,
        history,
        searchHistory,
        viewedRepos,
        dismissed,
        seenCounts,
        releaseAlerts,
        ready,
        toggleFavorite,
        setDownload,
        launch,
        removeDownload,
        clearHistory,
        addSearchHistory,
        removeSearchHistory,
        clearSearchHistory,
        recordViewedRepo,
        dismissRepo,
        markSeen,
        markReleaseSeen,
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

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

function AppChrome({ children }: { children: ReactNode }) {
  const { favorites, history, ready, releaseAlerts, markReleaseSeen } = useApp();
  const notifications = unreadFavoriteReleases(favorites, releaseAlerts);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [badgeSupported, setBadgeSupported] = useState(false);
  useEffect(() => {
    setBadgeSupported('setAppBadge' in navigator);
    if (ready) void syncAppBadge(navigator as AppBadgeTarget, notifications.length);
  }, [ready, notifications.length]);
  const navigate = useNavigate();
  const path = useRouterState({ select: (s) => s.location.pathname });
  const isNavigating = useRouterState({ select: (s) => s.status === 'pending' });
  const isFetching = useIsFetching();
  const [light, setLight] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [rateLimit, setRateLimit] = useState<RateLimitState>(() => getRateLimit());

  useEffect(() => {
    try {
      const l = localStorage.getItem('kaliscope-theme') === 'light';
      setLight(l);
      document.documentElement.dataset['theme'] = l ? 'light' : 'dark';
      document.documentElement.style.colorScheme = l ? 'light' : 'dark';
    } catch {
      /* Default dark remains available. */
    }
  }, []);

  useEffect(() => subscribeRateLimit(() => setRateLimit(getRateLimit())), []);

  useEffect(() => {
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => setInstallPrompt(null);
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((open) => !open);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const triggerInstall = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const { outcome } = await installPrompt.userChoice;
    if (outcome === 'accepted') setInstallPrompt(null);
  };

  const switchTheme = () => {
    const next = !light;
    setLight(next);
    document.documentElement.dataset['theme'] = next ? 'light' : 'dark';
    document.documentElement.style.colorScheme = next ? 'light' : 'dark';
    try {
      localStorage.setItem('kaliscope-theme', next ? 'light' : 'dark');
    } catch {
      toast.error('Le thème ne peut pas être conservé.');
    }
  };

  const links = [
    { to: '/explorer' as const, label: 'Explorer', icon: Compass, count: null },
    { to: '/favoris' as const, label: 'Favoris', icon: Bookmark, count: favorites.length },
    { to: '/telechargements' as const, label: 'Téléchargements', icon: Download, count: history.length },
  ];

  const lowQuota = rateLimit.remaining !== null && rateLimit.remaining <= 10;

  return (
    <>
      <header className="app-header">
        <div className="header-inner">
          <Link to="/" className="brand" aria-label="Vector, accueil">
            <span className="brand-mark brand-mark-v2" aria-hidden="true">
              <svg viewBox="0 0 32 32" fill="none">
                <path
                  d="M7.5 9.5L16 24L24.5 9.5"
                  stroke="currentColor"
                  strokeWidth="3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <circle cx="16" cy="11.5" r="2.4" fill="var(--primary)" />
              </svg>
            </span>
            <span>Vector</span>
          </Link>
          <nav className="app-navigation" aria-label="Navigation principale">
            {links.map(({ to, label, icon: Icon, count }) => (
              <Link key={to} to={to} className={path === to ? 'active' : ''}>
                <Icon size={16} />
                <span>{label}</span>
                {count !== null && count > 0 && <span className="nav-count">{count}</span>}
              </Link>
            ))}
          </nav>
          <div className="flex items-center gap-1">
            <Popover open={notificationsOpen} onOpenChange={setNotificationsOpen}>
              <PopoverTrigger asChild>
                <Button size="icon" variant="ghost" className="notification-trigger" aria-label={`Notifications, ${notifications.length} non lues`} disabled={!ready}>
                  <Bell size={19} strokeWidth={1.5} />
                  {notifications.length > 0 && <span className="notification-count" aria-hidden="true">{notifications.length > 99 ? '99+' : notifications.length}</span>}
                </Button>
              </PopoverTrigger>
              <PopoverContent align="end" className="notification-panel" aria-label="Centre de notifications">
                <div className="notification-heading"><h2>Notifications</h2><span>{notifications.length} non lues</span></div>
                {notifications.length > 0 ? <ul className="notification-list">{notifications.map(repo => {
                  const [owner = '', depot = ''] = repo.full_name.split('/');
                  return <li key={repo.id}>
                    <span className="notification-release-icon" aria-hidden="true"><Download size={18} /></span>
                    <div><span className="notification-label">Nouvelle version</span><Link to="/projet/$proprietaire/$depot" params={{ proprietaire: owner, depot }} onClick={() => setNotificationsOpen(false)}>{repo.full_name}<ArrowUpRight size={14} /></Link><small>{releaseAlerts[repo.full_name.toLowerCase()]?.tag}</small></div>
                    <Button variant="ghost" size="icon" aria-label={`Marquer ${repo.full_name} comme vu`} onClick={() => markReleaseSeen(repo.full_name)}><Check size={18} /></Button>
                  </li>;
                })}</ul> : <div className="notification-empty"><Bell size={26} strokeWidth={1.5} /><p>Vous êtes à jour.</p><span>Les nouvelles versions de vos favoris apparaîtront ici.</span></div>}
                {notifications.length > 0 && <Button variant="secondary" className="notification-read-all" onClick={() => notifications.forEach(repo => markReleaseSeen(repo.full_name))}>Tout marquer comme vu</Button>}
                <p className="notification-note">Vérification à l’ouverture, au plus une fois par 24 h pour 15 favoris. Aucune nouvelle alerte reçue lorsque l’application est fermée.</p>
                <p className="notification-note">{badgeSupported ? 'Le compteur est transmis au badge de Vector installé, selon la prise en charge de votre appareil.' : 'Ce navigateur ne propose pas de badge sur l’icône installée. Le compteur reste visible ici.'}</p>
              </PopoverContent>
            </Popover>
            {lowQuota && (
              <span
                className="inline-flex items-center gap-1 rounded-full border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-500"
                title={
                  rateLimit.resetAt
                    ? `Quota API GitHub faible (${rateLimit.remaining}${rateLimit.limit ? `/${rateLimit.limit}` : ''}) · Reset à ${rateLimit.resetAt}`
                    : `Quota API GitHub faible (${rateLimit.remaining})`
                }
              >
                <TriangleAlert size={12} />
                {rateLimit.remaining}
                {rateLimit.limit ? `/${rateLimit.limit}` : ''}
              </span>
            )}
            <Button
              size="icon"
              variant="ghost"
              aria-label="Recherche rapide (Ctrl+K)"
              title="Ctrl+K"
              onClick={() => setPaletteOpen(true)}
            >
              <Search size={16} />
            </Button>
            {installPrompt && (
              <Button
                size="icon"
                variant="ghost"
                aria-label="Installer l’application"
                title="Installer l’application"
                onClick={() => void triggerInstall()}
              >
                <Smartphone size={16} />
              </Button>
            )}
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
      <CommandDialog open={paletteOpen} onOpenChange={setPaletteOpen}>
        <CommandInput placeholder="Navigation, domaine ou favori…" />
        <CommandList>
          <CommandEmpty>Aucun résultat.</CommandEmpty>
          <CommandGroup heading="Navigation">
            {links.map(({ to, label, icon: Icon }) => (
              <CommandItem
                key={to}
                onSelect={() => {
                  setPaletteOpen(false);
                  void navigate({ to });
                }}
              >
                <Icon size={14} />
                <span>{label}</span>
              </CommandItem>
            ))}
          </CommandGroup>
          <CommandSeparator />
          <CommandGroup heading="Domaines">
            {DOMAINS.map((d) => (
              <CommandItem
                key={d.id}
                onSelect={() => {
                  setPaletteOpen(false);
                  void navigate({ to: '/explorer', search: { domain: d.id } });
                }}
              >
                <Compass size={14} />
                <span>{d.label}</span>
              </CommandItem>
            ))}
          </CommandGroup>
          {favorites.length > 0 && (
            <>
              <CommandSeparator />
              <CommandGroup heading="Favoris">
                {favorites.slice(0, 8).map((repo) => {
                  const [owner = '', depot = ''] = repo.full_name.split('/');
                  return (
                    <CommandItem
                      key={repo.id}
                      onSelect={() => {
                        setPaletteOpen(false);
                        void navigate({
                          to: '/projet/$proprietaire/$depot',
                          params: { proprietaire: owner, depot },
                        });
                      }}
                    >
                      <Bookmark size={14} />
                      <span>{repo.full_name}</span>
                    </CommandItem>
                  );
                })}
              </CommandGroup>
            </>
          )}
        </CommandList>
      </CommandDialog>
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
  const source: DownloadEntry = {
    id: '',
    project: repo.full_name,
    filename: `${repo.name}-${repo.default_branch}.zip`,
    version: repo.default_branch,
    date: '',
    url: archiveUrl(repo),
    ...(repo.topics ? { topics: repo.topics } : {}),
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
        <span className="download-choice-text">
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
              <span className="download-choice-text">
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
