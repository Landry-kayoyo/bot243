import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from 'react';
import { Link, useNavigate } from '@tanstack/react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Bookmark,
  Download,
  Search,
  Star,
  X,
  TriangleAlert,
  LoaderCircle,
  ArrowUpRight,
  ShieldCheck,
  RefreshCw,
  Clock,
  Trash2,
  EyeOff,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { Button as BaseButton, type ButtonProps } from './ui/button';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from './ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select';
import { DOMAINS, getDomainOption, hasLicense, qualityScore, type Repository, type SearchResult, languages } from '@/lib/catalogue';
import type { FavoriteReleaseState } from '@/lib/release-alerts';
import { isLink, repositorySuggestionsQuery } from '@/lib/github';
import { buildSearchSuggestions, type MatchRange, type SearchSuggestion } from '@/lib/suggestions';
import { useApp } from './catalogue-state';

const LANGUAGE_COLORS: Record<string, string> = {
  Python: '#3572A5',
  Go: '#00ADD8',
  Rust: '#DEA584',
  C: '#555555',
  'C++': '#F34B7D',
  JavaScript: '#F1E05A',
  TypeScript: '#3178C6',
  Shell: '#89E051',
  Java: '#B07219',
  Ruby: '#CC342D',
  HTML: '#E34C26',
  CSS: '#563D7C',
  PowerShell: '#012456',
  PHP: '#4F5D95',
};

export function languageColor(lang: string | null | undefined) {
  if (!lang) return 'var(--muted-foreground)';
  return LANGUAGE_COLORS[lang] ?? 'var(--primary)';
}

export function Button({
  loading = false,
  children,
  disabled,
  asChild,
  ...props
}: ButtonProps & { loading?: boolean }) {
  if (asChild) {
    return (
      <BaseButton {...props} asChild disabled={disabled || loading} aria-busy={loading}>
        {children}
      </BaseButton>
    );
  }
  return (
    <BaseButton {...props} disabled={disabled || loading} aria-busy={loading}>
      {loading && <LoaderCircle className="spin" />}
      {children}
    </BaseButton>
  );
}

export function Badge({
  children,
  variant = 'default',
}: {
  children: ReactNode;
  variant?: 'default' | 'accent' | 'warning';
}) {
  return <span className={`badge badge-${variant}`}>{children}</span>;
}

export function FilterChip({
  children,
  active,
  onClick,
}: {
  children: ReactNode;
  active?: boolean;
  onClick: () => void;
}) {
  return (
    <Button
      variant="outline"
      className={`filter-chip ${active ? 'chosen' : ''}`}
      aria-pressed={Boolean(active)}
      onClick={onClick}
    >
      {children}
    </Button>
  );
}

function HighlightedText({ text, ranges }: { text: string; ranges: MatchRange[] }) {
  if (!ranges.length) return <>{text}</>;
  const merged: MatchRange[] = [];
  for (const [start, end] of [...ranges].sort((a, b) => a[0] - b[0])) {
    const previous = merged[merged.length - 1];
    if (previous && start <= previous[1] + 1) previous[1] = Math.max(previous[1], end);
    else merged.push([start, end]);
  }
  const parts: ReactNode[] = [];
  let cursor = 0;
  for (const [start, end] of merged) {
    if (start > cursor) parts.push(text.slice(cursor, start));
    parts.push(<mark key={`${start}-${end}`}>{text.slice(start, end + 1)}</mark>);
    cursor = end + 1;
  }
  if (cursor < text.length) parts.push(text.slice(cursor));
  return <>{parts}</>;
}

export function SearchBar({
  value,
  onChange,
  onSubmit,
  loading = false,
  placeholder = 'Mot-clé ou lien GitHub…',
  label = 'Rechercher un projet',
  enableHistory = false,
}: {
  value: string;
  onChange: (s: string) => void;
  onSubmit: (overrideQuery?: string) => void;
  loading?: boolean;
  placeholder?: string;
  label?: string;
  enableHistory?: boolean;
}) {
  const {
    favorites,
    viewedRepos,
    searchHistory,
    removeSearchHistory,
    clearSearchHistory,
  } = useApp();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [debouncedTerm, setDebouncedTerm] = useState('');
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!enableHistory) return;
    // Cancel immediately on every keystroke, not only when the debounce expires.
    void queryClient.cancelQueries({ queryKey: ['repository-suggestions'] });
    const term = value.trim();
    setDebouncedTerm('');
    if (term.length < 3 || isLink(term)) return;
    const timeout = window.setTimeout(() => setDebouncedTerm(term), 500);
    return () => window.clearTimeout(timeout);
  }, [value, enableHistory, queryClient]);

  const remote = useQuery({
    ...repositorySuggestionsQuery(debouncedTerm),
    enabled: enableHistory && debouncedTerm.length >= 3 && !isLink(value),
  });

  const cachedRepositories = [
    ...favorites,
    ...viewedRepos,
    ...queryClient
      .getQueriesData<SearchResult>({ queryKey: ['search'] })
      .flatMap(([, result]) => result?.items ?? []),
    ...queryClient
      .getQueriesData<Repository>({ queryKey: ['project'] })
      .flatMap(([, repo]) => (repo ? [repo] : [])),
    ...queryClient
      .getQueriesData<Repository[]>({ queryKey: ['repository-suggestions'] })
      .flatMap(([, repos]) => repos ?? []),
  ];
  const remoteRepositories = debouncedTerm === value.trim() ? (remote.data ?? []) : [];
  const suggestions = buildSearchSuggestions(value, searchHistory, cachedRepositories, remoteRepositories);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
        setActiveIndex(-1);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        setActiveIndex(-1);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const showDropdown = enableHistory && open && suggestions.length > 0;

  const chooseSuggestion = (suggestion: SearchSuggestion) => {
    setOpen(false);
    setActiveIndex(-1);
    if (suggestion.kind === 'project' && suggestion.repo) {
      const [owner = '', depot = ''] = suggestion.repo.full_name.split('/');
      void navigate({ to: '/projet/$proprietaire/$depot', params: { proprietaire: owner, depot } });
      return;
    }
    onChange(suggestion.query);
    onSubmit(suggestion.query);
  };

  const handleSearchKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape') {
      setOpen(false);
      setActiveIndex(-1);
      return;
    }
    if (!enableHistory || !showDropdown || suggestions.length === 0) return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex((index) => (index + 1) % suggestions.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((index) => (index <= 0 ? suggestions.length - 1 : index - 1));
    } else if (event.key === 'Enter' && activeIndex >= 0) {
      event.preventDefault();
      const suggestion = suggestions[activeIndex];
      if (suggestion) chooseSuggestion(suggestion);
    }
  };

  return (
    <div className="searchbar-wrap" ref={wrapRef}>
      <form
        className="searchbar"
        onSubmit={(e) => {
          e.preventDefault();
          setOpen(false);
          setActiveIndex(-1);
          onSubmit();
        }}
      >
        <Search size={20} className="search-icon" />
        <input
          aria-label={label}
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={showDropdown}
          aria-controls={showDropdown ? 'search-suggestion-list' : undefined}
          aria-activedescendant={showDropdown && activeIndex >= 0 ? `search-suggestion-${activeIndex}` : undefined}
          aria-busy={remote.isFetching}
          value={value}
          onFocus={() => enableHistory && setOpen(true)}
          onClick={() => enableHistory && setOpen(true)}
          onKeyDown={handleSearchKeyDown}
          onChange={(e) => {
            onChange(e.target.value);
            setOpen(true);
            setActiveIndex(-1);
          }}
          placeholder={placeholder}
          maxLength={300}
        />
        {value && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Effacer la recherche"
            onClick={() => onChange('')}
          >
            <X />
          </Button>
        )}
        <Button type="submit" loading={loading} className="search-submit">
          {!loading && <Search />}
          <span>Rechercher</span>
        </Button>
      </form>

      {showDropdown && (
        <div className="search-history-dropdown">
          <div className="search-history-head">
            <span>{value.trim() ? 'Suggestions' : '8 dernières recherches'}</span>
            {!value.trim() && searchHistory.length > 0 && (
              <button
                type="button"
                className="search-history-clear"
                onClick={() => {
                  clearSearchHistory();
                  setOpen(false);
                }}
              >
                <Trash2 size={12} />
                Effacer l’historique
              </button>
            )}
          </div>
          <ul id="search-suggestion-list" role="listbox" aria-label="Suggestions de recherche">
            {suggestions.map((item, index) => (
              <li
                key={item.id}
                className={`search-history-item ${activeIndex === index ? 'is-active' : ''}`}
              >
                <button
                  type="button"
                  id={`search-suggestion-${index}`}
                  role="option"
                  aria-selected={activeIndex === index}
                  className="search-history-run"
                  onMouseEnter={() => setActiveIndex(index)}
                  onClick={() => chooseSuggestion(item)}
                >
                  {item.kind === 'project' ? <Star size={14} /> : item.kind === 'history' ? <Clock size={14} /> : <Search size={14} />}
                  <span className="suggestion-copy">
                    <span className="suggestion-title">
                      <HighlightedText text={item.name} ranges={item.nameMatches} />
                    </span>
                    {item.kind === 'project' ? (
                      <span className="suggestion-owner">
                        <HighlightedText text={item.owner} ranges={item.ownerMatches} />
                      </span>
                    ) : item.kind === 'category' ? (
                      <span className="suggestion-keywords">
                        <HighlightedText text={item.query} ranges={item.keywordsMatches} />
                      </span>
                    ) : (
                      <span className="suggestion-keywords">Recherche récente</span>
                    )}
                  </span>
                  {item.kind === 'project' && (
                    <span className="suggestion-stars">
                      <Star size={12} />
                      {compactNumber(item.stars ?? 0)}
                    </span>
                  )}
                </button>
                {item.kind === 'history' && (
                  <button
                    type="button"
                    className="search-history-del"
                    aria-label={`Supprimer « ${item.name} » de l’historique`}
                    onClick={(event) => {
                      event.stopPropagation();
                      removeSearchHistory(item.name);
                    }}
                  >
                    <X size={14} />
                  </button>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

export function Filters({
  domain = '',
  language,
  sort,
  onDomain,
  onLanguage,
  onSort,
}: {
  domain?: string;
  language: string;
  sort?: string;
  onDomain?: (v: string) => void;
  onLanguage: (v: string) => void;
  onSort?: (v: string) => void;
}) {
  const activeDomain = getDomainOption(domain);
  return (
    <div className="filters">
      {onDomain && (
        <div>
          <span className="field-label">Domaine</span>
          <Select value={domain || 'all'} onValueChange={(v) => onDomain(v === 'all' ? '' : v)}>
            <SelectTrigger aria-label="Filtrer par domaine">
              <SelectValue>{activeDomain?.label ?? 'Tous les domaines'}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Tous les domaines</SelectItem>
              {DOMAINS.map((d) => (
                <SelectItem key={d.id} value={d.id}>
                  {d.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}
      <div>
        <span className="field-label">Langage</span>
        <Select value={language || 'all'} onValueChange={(v) => onLanguage(v === 'all' ? '' : v)}>
          <SelectTrigger aria-label="Filtrer par langage">
            <SelectValue>{language || 'Tous les langages'}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Tous les langages</SelectItem>
            {languages.map((l) => (
              <SelectItem key={l} value={l}>
                <span className="select-lang-item">
                  <i className="lang-dot" style={{ background: languageColor(l) }} />
                  {l}
                </span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      {onSort && (
        <div>
          <span className="field-label">Trier par</span>
          <Select value={sort ?? 'quality'} onValueChange={onSort}>
            <SelectTrigger aria-label="Trier les projets">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="quality">Qualité</SelectItem>
              <SelectItem value="stars">Étoiles</SelectItem>
              <SelectItem value="updated">Date de mise à jour</SelectItem>
              <SelectItem value="relevance">Pertinence</SelectItem>
            </SelectContent>
          </Select>
        </div>
      )}
    </div>
  );
}

export const dateText = (date: string) =>
  new Date(date).toLocaleDateString('fr-FR', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });

export function FavoriteButton({ repo }: { repo: Repository }) {
  const { favorites, toggleFavorite, ready } = useApp();
  const saved = favorites.some((r) => r.id === repo.id);
  return (
    <Button
      size="icon"
      variant="ghost"
      className={`fav-btn ${saved ? 'saved' : ''}`}
      disabled={!ready}
      aria-pressed={saved}
      aria-label={`${saved ? 'Retirer' : 'Ajouter'} ${repo.name} ${saved ? 'des' : 'aux'} favoris`}
      onClick={() => toggleFavorite(repo)}
    >
      <Bookmark fill={saved ? 'currentColor' : 'none'} />
    </Button>
  );
}

export function compactNumber(n: number) {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1).replace(/\.0$/, '')}k`;
  return String(n);
}

function OwnerAvatar({
  repo,
  fallbackOwner,
  size = 20,
}: {
  repo: Repository;
  fallbackOwner: string;
  size?: number;
}) {
  const [failed, setFailed] = useState(false);
  const login = repo.owner?.login || fallbackOwner;
  const avatarUrl = repo.owner?.avatar_url;
  const isOrg = repo.owner?.type === 'Organization';
  const radiusClass = isOrg ? 'rounded-md' : 'rounded-full';
  const initial = (login[0] || '?').toUpperCase();

  return (
    <Link
      to="/profil/$utilisateur"
      params={{ utilisateur: login }}
      onClick={(e) => e.stopPropagation()}
      aria-label={`Voir le profil de ${login}`}
      title={`Profil de ${login}`}
      className={`relative z-[2] inline-flex shrink-0 items-center justify-center overflow-hidden border border-border/70 bg-emerald-500/10 text-[10px] font-semibold text-emerald-400 transition-transform duration-150 hover:scale-105 hover:border-emerald-500/50 ${radiusClass}`}
      style={{ width: size, height: size }}
    >
      {avatarUrl && !failed ? (
        <img
          src={avatarUrl}
          alt={login}
          width={size}
          height={size}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          className="h-full w-full object-cover"
          onError={() => setFailed(true)}
        />
      ) : (
        <span aria-hidden="true">{initial}</span>
      )}
    </Link>
  );
}

export function ProjectCard({
  repo,
  reason,
  isDiscovery = false,
  onDismiss,
  releaseAlert,
  onMarkReleaseSeen,
}: {
  repo: Repository;
  reason?: string;
  isDiscovery?: boolean;
  onDismiss?: () => void;
  releaseAlert?: FavoriteReleaseState | undefined;
  onMarkReleaseSeen?: () => void;
}) {
  const { setDownload } = useApp();
  const [owner = '', depot = ''] = repo.full_name.split('/');
  const ownerLogin = repo.owner?.login || owner;
  const quality = qualityScore(repo);
  return (
    <article
      className={`project-card ${isDiscovery ? 'project-card-discovery' : ''}`}
      aria-label={repo.full_name}
    >
      <Link
        className="project-card-hitarea"
        to="/projet/$proprietaire/$depot"
        params={{ proprietaire: owner, depot }}
        aria-label={`Ouvrir les détails de ${repo.full_name}`}
      />
      <div className="pc-top">
        <div className="pc-title flex items-center gap-2">
          <OwnerAvatar repo={repo} fallbackOwner={owner} size={22} />
          <div className="min-w-0 truncate">
            <Link
              to="/profil/$utilisateur"
              params={{ utilisateur: ownerLogin }}
              onClick={(e) => e.stopPropagation()}
              className="pc-owner relative z-[2] transition-colors hover:text-emerald-400"
            >
              {ownerLogin}
            </Link>
            <span className="pc-sep">/</span>
            <Link to="/projet/$proprietaire/$depot" params={{ proprietaire: owner, depot }}>
              {repo.name}
            </Link>
          </div>
        </div>
        <FavoriteButton repo={repo} />
      </div>

      {reason && (
        <div className={`card-reason ${isDiscovery ? 'is-discovery' : ''}`}>
          <span>{reason}</span>
        </div>
      )}

      {releaseAlert?.hasNew && (
        <div className="release-alert">
          <Badge variant="accent">Nouvelle version{releaseAlert.tag ? ` · ${releaseAlert.tag}` : ''}</Badge>
          {onMarkReleaseSeen && (
            <button type="button" className="release-alert-seen" onClick={onMarkReleaseSeen}>
              Marquer comme vu
            </button>
          )}
        </div>
      )}

      {repo.description ? (
        <p className="pc-desc">{repo.description}</p>
      ) : (
        <p className="pc-desc pc-desc-empty">Aucune description fournie.</p>
      )}

      <div className="pc-footer">
        <div className="pc-meta">
          <span className="pc-stars">
            <Star size={12} />
            {compactNumber(repo.stargazers_count)}
          </span>
          <span className="quality-score" title={`Qualité ${quality}/100 : étoiles par mois, dernier commit, licence et issues`}>
            <ShieldCheck size={12} />
            {quality}
          </span>
          {repo.language && (
            <span className="pc-lang">
              <i className="lang-dot" style={{ background: languageColor(repo.language) }} />
              {repo.language}
            </span>
          )}
          <span className={`pc-license ${hasLicense(repo) ? '' : 'is-missing'}`}>
            {hasLicense(repo) ? repo.license?.spdx_id : 'Sans licence'}
          </span>
        </div>
        <div className="pc-actions">
          {onDismiss && (
            <Button
              variant="ghost"
              size="icon"
              className="pc-icon-btn"
              title="Pas intéressé"
              aria-label={`Pas intéressé par ${repo.name}`}
              onClick={onDismiss}
            >
              <EyeOff size={14} />
            </Button>
          )}
          <Button
            variant="ghost"
            size="icon"
            className="pc-icon-btn pc-dl-btn"
            aria-label={`Télécharger ${repo.name}`}
            onClick={() => setDownload(repo)}
          >
            <Download size={14} />
          </Button>
        </div>
      </div>
    </article>
  );
}

export function Tabs({
  tabs,
  value,
  onChange,
}: {
  tabs: { id: string; label: string; count?: number }[];
  value: string;
  onChange: (id: string) => void;
}) {
  return (
    <div className="tabs" role="tablist">
      {tabs.map((t) => (
        <button
          key={t.id}
          role="tab"
          aria-selected={value === t.id}
          aria-controls={`panel-${t.id}`}
          id={`tab-${t.id}`}
          onClick={() => onChange(t.id)}
        >
          {t.label}
          {t.count !== undefined && <span className="tab-count">{t.count}</span>}
        </button>
      ))}
    </div>
  );
}

export function ListItem({ children }: { children: ReactNode }) {
  return <div className="list-item">{children}</div>;
}

export function ProgressBar({
  value,
  label,
  indeterminate = false,
}: {
  value?: number;
  label?: string;
  indeterminate?: boolean;
}) {
  const clamped = Math.max(0, Math.min(100, value ?? 0));
  return (
    <div className="progress-wrap" role="progressbar" aria-label={label ?? 'Progression'} aria-valuenow={indeterminate ? undefined : clamped} aria-valuemin={0} aria-valuemax={100}>
      <div className="progress-track">
        <div
          className={`progress-fill ${indeterminate ? 'indeterminate' : ''}`}
          style={indeterminate ? undefined : { width: `${clamped}%` }}
        />
      </div>
      {label && (
        <span className="progress-label">
          {label}
          {!indeterminate && <strong>{Math.round(clamped)}%</strong>}
        </span>
      )}
    </div>
  );
}

export function VectorLoader({
  title = 'Recherche sur',
  highlight = 'GitHub…',
  subtitle = 'Trouvons les meilleurs projets pour vous',
  showSkeleton = false,
}: {
  title?: string;
  highlight?: string;
  subtitle?: string;
  showSkeleton?: boolean;
}) {
  return (
    <div className="vector-loader-panel" role="status" aria-live="polite" aria-busy="true">
      <div className="vector-orb" aria-hidden="true">
        <span className="vector-orb-aura" />
        <span className="vector-orb-ring-outer" />
        <span className="vector-orb-arc" />
        <span className="vector-orb-dot vector-orb-dot-1" />
        <span className="vector-orb-dot vector-orb-dot-2" />
        <span className="vector-orb-dot vector-orb-dot-3" />
        <span className="vector-orb-core">
          <svg width="32" height="32" viewBox="0 0 32 32" fill="none">
            <path
              d="M7.5 9.5L16 24L24.5 9.5"
              stroke="currentColor"
              strokeWidth="3.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </span>
      </div>
      <p className="vector-loader-title">
        {title} <span className="vector-loader-highlight">{highlight}</span>
      </p>
      {subtitle && <p className="vector-loader-subtitle">{subtitle}</p>}
      <div className="vector-progress-track" aria-hidden="true">
        <span className="vector-progress-bar" />
      </div>
      {showSkeleton && (
        <div className="vector-loader-skeleton" aria-hidden="true">
          <span />
          <span />
        </div>
      )}
    </div>
  );
}

export function TopProgressBar({ active, label = 'Recherche sur GitHub…' }: { active: boolean; label?: string }) {
  return (
    <>
      <div className={`top-progress ${active ? 'is-active' : ''}`} aria-hidden={!active}>
        <div className="top-progress-bar" />
      </div>
      {active && (
        <div role="status" aria-live="polite" className="vector-floating-pill">
          <span className="vector-mini-ring" aria-hidden="true" />
          <div className="vector-floating-copy">
            <span className="vector-floating-label">{label}</span>
            <div className="vector-floating-track" aria-hidden="true">
              <span className="vector-progress-bar" />
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export function EmptyState({
  title = 'Aucun projet trouvé',
  children,
  action,
}: {
  title?: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="empty-state">
      <div className="state-icon">
        <Search size={24} />
      </div>
      <h2>{title}</h2>
      <p>{children}</p>
      {action && <div className="state-actions">{action}</div>}
    </div>
  );
}

export function ErrorState({
  error,
  onRetry,
  action,
}: {
  error: unknown;
  onRetry?: () => void;
  action?: ReactNode;
}) {
  return (
    <div className="empty-state error-state" role="alert">
      <div className="state-icon state-icon-error">
        <TriangleAlert size={24} />
      </div>
      <h2>Impossible de charger ces données</h2>
      <p>{error instanceof Error ? error.message : String(error)}</p>
      {(onRetry || action) && (
        <div className="state-actions">
          {onRetry && (
            <Button variant="outline" onClick={onRetry}>
              <RefreshCw size={15} />
              Réessayer
            </Button>
          )}
          {action}
        </div>
      )}
    </div>
  );
}

export function Skeleton() {
  return <VectorLoader title="Recherche sur" highlight="GitHub…" showSkeleton />;
}

export function ReadmeSkeleton() {
  return (
    <div className="readme-skeleton" aria-label="Chargement du README" aria-busy="true">
      <ProgressBar indeterminate label="Chargement de la documentation…" />
      <div className="sk-box sk-title sk-w40" />
      <div className="sk-box sk-line" />
      <div className="sk-box sk-line sk-w85" />
      <div className="sk-box sk-line sk-w70" />
      <div className="sk-box sk-block" />
      <div className="sk-box sk-line sk-w85" />
      <div className="sk-box sk-line sk-w60" />
    </div>
  );
}

export function ListSkeleton({ rows = 3, label = 'Chargement en cours…' }: { rows?: number; label?: string }) {
  return (
    <div className="list-skeleton" aria-label={label} aria-busy="true">
      <ProgressBar indeterminate label={label} />
      {Array.from({ length: rows }).map((_, i) => (
        <div className="skeleton-list-item" key={i}>
          <div className="sk-box sk-title sk-w40" />
          <div className="sk-box sk-line sk-w85" />
          <div className="sk-box sk-line sk-w60" />
        </div>
      ))}
    </div>
  );
}

export function DetailSkeleton() {
  return (
    <div className="detail-skeleton" aria-label="Chargement du projet" aria-busy="true">
      <ProgressBar indeterminate label="Récupération des informations du dépôt…" />
      <div className="sk-box sk-line sk-w20" />
      <div className="sk-box sk-hero-title" />
      <div className="sk-box sk-line sk-w70" />
      <div className="sk-row sk-badges">
        <div className="sk-box sk-pill" />
        <div className="sk-box sk-pill" />
        <div className="sk-box sk-pill" />
      </div>
      <div className="sk-row">
        <div className="sk-box sk-btn" />
        <div className="sk-box sk-btn" />
      </div>
      <div className="sk-panel">
        <div className="sk-box sk-line sk-w40" />
        <div className="sk-box sk-line" />
        <div className="sk-box sk-line sk-w85" />
        <div className="sk-box sk-block" />
      </div>
    </div>
  );
}

export function ConfirmDialog({
  open,
  onClose,
  title,
  description,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        if (!v) onClose();
      }}
    >
      <DialogContent className="confirm-dialog">
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>{description}</DialogDescription>
        {children}
      </DialogContent>
    </Dialog>
  );
}

export function ProjectListRow({ repo }: { repo: Repository }) {
  const { setDownload } = useApp();
  const [owner = '', depot = ''] = repo.full_name.split('/');
  const quality = qualityScore(repo);
  return (
    <article className="project-list-row" aria-label={repo.full_name}>
      <Link
        className="project-card-hitarea"
        to="/projet/$proprietaire/$depot"
        params={{ proprietaire: owner, depot }}
        aria-label={`Ouvrir les détails de ${repo.full_name}`}
      />
      <div className="project-list-body">
        <div className="project-list-title flex items-center gap-2">
          <OwnerAvatar repo={repo} fallbackOwner={owner} size={18} />
          <div className="min-w-0 truncate">
            <Link
              to="/profil/$utilisateur"
              params={{ utilisateur: repo.owner?.login || owner }}
              onClick={(e) => e.stopPropagation()}
              className="project-list-owner relative z-[2] transition-colors hover:text-emerald-400"
            >
              {repo.owner?.login || owner}
            </Link>
            <span className="project-list-owner">/</span>
            <Link to="/projet/$proprietaire/$depot" params={{ proprietaire: owner, depot }}>
              {repo.name}
            </Link>
          </div>
        </div>
        {repo.description && <p className="project-list-desc">{repo.description}</p>}
        <div className="project-list-meta">
          <span className="pc-stars">
            <Star size={11} />
            {compactNumber(repo.stargazers_count)}
          </span>
          <span className="quality-score" title={`Qualité ${quality}/100 : étoiles par mois, dernier commit, licence et issues`}>
            <ShieldCheck size={11} />
            {quality}
          </span>
          {repo.language && (
            <span>
              <i className="lang-dot" style={{ background: languageColor(repo.language) }} />
              {repo.language}
            </span>
          )}
          <span>{hasLicense(repo) ? repo.license?.spdx_id : 'Sans licence'}</span>
        </div>
      </div>
      <div className="project-list-actions">
        <FavoriteButton repo={repo} />
        <Button
          variant="ghost"
          size="icon"
          className="pc-icon-btn pc-dl-btn"
          aria-label={`Télécharger ${repo.name}`}
          onClick={() => setDownload(repo)}
        >
          <Download size={14} />
        </Button>
      </div>
    </article>
  );
}

export interface CarouselItem {
  repo: Repository;
  reason?: string;
  isDiscovery?: boolean;
}

export function RecommendationCarousel({
  items,
  onDismiss,
}: {
  items: CarouselItem[];
  onDismiss?: (repo: Repository) => void;
}) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [paused, setPaused] = useState(false);

  const scrollToSlide = (index: number) => {
    const track = trackRef.current;
    if (!track || !items.length) return;
    const bounded = ((index % items.length) + items.length) % items.length;
    const child = track.children[bounded] as HTMLElement | undefined;
    if (child) {
      track.scrollTo({ left: child.offsetLeft, behavior: 'smooth' });
      setActiveIndex(bounded);
    }
  };

  useEffect(() => {
    if (items.length <= 1 || paused) return;
    if (typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      return;
    }
    const timer = window.setInterval(() => {
      setActiveIndex((prev) => {
        const next = (prev + 1) % items.length;
        const track = trackRef.current;
        const child = track?.children[next] as HTMLElement | undefined;
        if (track && child) {
          track.scrollTo({ left: child.offsetLeft, behavior: 'smooth' });
        }
        return next;
      });
    }, 5200);
    return () => window.clearInterval(timer);
  }, [items.length, paused]);

  const handleScroll = () => {
    const track = trackRef.current;
    if (!track || !track.children.length) return;
    const first = track.children[0] as HTMLElement;
    const step = first.offsetWidth + 14;
    if (step > 0) {
      const idx = Math.round(track.scrollLeft / step);
      setActiveIndex(Math.max(0, Math.min(items.length - 1, idx)));
    }
  };

  if (!items.length) return null;

  return (
    <div
      className="carousel-root"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onTouchStart={() => setPaused(true)}
      onTouchEnd={() => setPaused(false)}
      onFocusCapture={() => setPaused(true)}
      onBlurCapture={() => setPaused(false)}
    >
      <div className="home-section-head">
        <h2>
          Recommandé pour vous
          <span className="home-section-count">{items.length}</span>
        </h2>
        <div className="carousel-controls">
          <button
            type="button"
            className="carousel-btn"
            aria-label="Recommandation précédente"
            onClick={() => scrollToSlide(activeIndex - 1)}
          >
            <ChevronLeft size={16} />
          </button>
          <button
            type="button"
            className="carousel-btn"
            aria-label="Recommandation suivante"
            onClick={() => scrollToSlide(activeIndex + 1)}
          >
            <ChevronRight size={16} />
          </button>
        </div>
      </div>

      <div
        className="carousel-track"
        ref={trackRef}
        onScroll={handleScroll}
        role="region"
        aria-label="Carrousel des recommandations"
      >
        {items.map(({ repo, reason, isDiscovery }) => {
          const [owner = '', depot = ''] = repo.full_name.split('/');
          return (
            <article className="carousel-slide" key={repo.id}>
              <div className="carousel-slide-head">
                <div className="carousel-slide-meta">
                  <div className="carousel-slide-icon">
                    <ShieldCheck size={15} />
                  </div>
                  <span className="carousel-slide-owner">{owner}</span>
                </div>
                {onDismiss && (
                  <Button
                    variant="ghost"
                    size="icon"
                    className="dismiss-btn"
                    title="Pas intéressé"
                    aria-label={`Pas intéressé par ${repo.name}`}
                    onClick={() => onDismiss(repo)}
                  >
                    <EyeOff size={14} />
                  </Button>
                )}
              </div>

              <h3>
                <Link to="/projet/$proprietaire/$depot" params={{ proprietaire: owner, depot }}>
                  {repo.name}
                </Link>
              </h3>

              {reason && (
                <div className={`card-reason ${isDiscovery ? 'is-discovery' : ''}`}>
                  <span>{reason}</span>
                </div>
              )}

              <p className="carousel-slide-desc">
                {repo.description ?? 'Outil open source disponible sur GitHub.'}
              </p>

              <div className="carousel-slide-footer">
                <div className="carousel-slide-tags">
                  <i className="lang-dot" style={{ background: languageColor(repo.language) }} />
                  <span>{repo.language ?? 'Autre'}</span>
                  <span>·</span>
                  <Star size={11} />
                  <span>{new Intl.NumberFormat('fr-FR').format(repo.stargazers_count)}</span>
                </div>
                <Link
                  className="detail-link"
                  to="/projet/$proprietaire/$depot"
                  params={{ proprietaire: owner, depot }}
                >
                  Détails
                  <ArrowUpRight size={14} />
                </Link>
              </div>
            </article>
          );
        })}
      </div>

      {items.length > 1 && (
        <div className="carousel-dots" aria-label="Indicateurs du carrousel">
          {items.map((item, idx) => (
            <button
              key={item.repo.id}
              type="button"
              className={`carousel-dot ${idx === activeIndex ? 'is-active' : ''}`}
              aria-label={`Aller à la recommandation ${idx + 1}`}
              onClick={() => scrollToSlide(idx)}
            />
          ))}
        </div>
      )}
    </div>
  );
}
