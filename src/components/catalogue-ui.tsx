import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from '@tanstack/react-router';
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
} from 'lucide-react';
import { Button as BaseButton, type ButtonProps } from './ui/button';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from './ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select';
import { hasLicense, type Repository, languages } from '@/lib/catalogue';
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
  const { searchHistory, removeSearchHistory, clearSearchHistory } = useApp();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const showDropdown = enableHistory && open && searchHistory.length > 0;

  return (
    <div className="searchbar-wrap" ref={wrapRef}>
      <form
        className="searchbar"
        onSubmit={(e) => {
          e.preventDefault();
          setOpen(false);
          onSubmit();
        }}
      >
        <Search size={20} className="search-icon" />
        <input
          aria-label={label}
          value={value}
          onFocus={() => enableHistory && setOpen(true)}
          onClick={() => enableHistory && setOpen(true)}
          onChange={(e) => onChange(e.target.value)}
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
        <div className="search-history-dropdown" role="listbox" aria-label="Recherches récentes">
          <div className="search-history-head">
            <span>Recherches récentes</span>
            <button
              type="button"
              className="search-history-clear"
              onClick={() => {
                clearSearchHistory();
                setOpen(false);
              }}
            >
              <Trash2 size={12} />
              Tout effacer
            </button>
          </div>
          <ul>
            {searchHistory.slice(0, 8).map((item) => (
              <li key={item} className="search-history-item">
                <button
                  type="button"
                  className="search-history-run"
                  onClick={() => {
                    onChange(item);
                    setOpen(false);
                    onSubmit(item);
                  }}
                >
                  <Clock size={14} />
                  <span>{item}</span>
                </button>
                <button
                  type="button"
                  className="search-history-del"
                  aria-label={`Supprimer « ${item} » de l’historique`}
                  onClick={(e) => {
                    e.stopPropagation();
                    removeSearchHistory(item);
                  }}
                >
                  <X size={14} />
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

export function Filters({
  language,
  sort,
  onLanguage,
  onSort,
}: {
  language: string;
  sort: string;
  onLanguage: (v: string) => void;
  onSort: (v: string) => void;
}) {
  return (
    <div className="filters">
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
      <div>
        <span className="field-label">Trier par</span>
        <Select value={sort} onValueChange={onSort}>
          <SelectTrigger aria-label="Trier les projets">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="stars">Étoiles</SelectItem>
            <SelectItem value="updated">Date de mise à jour</SelectItem>
            <SelectItem value="relevance">Pertinence</SelectItem>
          </SelectContent>
        </Select>
      </div>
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

export function ProjectCard({
  repo,
  reason,
  isDiscovery = false,
  onDismiss,
}: {
  repo: Repository;
  reason?: string;
  isDiscovery?: boolean;
  onDismiss?: () => void;
}) {
  const { setDownload } = useApp();
  const [owner = '', depot = ''] = repo.full_name.split('/');
  return (
    <article className={`project-card ${isDiscovery ? 'project-card-discovery' : ''}`} aria-label={repo.full_name}>
      <div className="card-heading">
        <div className="project-symbol">
          <ShieldCheck size={18} />
        </div>
        <span className="owner">{owner}</span>
        <FavoriteButton repo={repo} />
      </div>
      <h2>
        <Link to="/projet/$proprietaire/$depot" params={{ proprietaire: owner, depot }}>
          {repo.name}
          <ArrowUpRight size={16} />
        </Link>
      </h2>
      {reason && (
        <div className={`card-reason ${isDiscovery ? 'is-discovery' : ''}`}>
          <span>{reason}</span>
        </div>
      )}
      {repo.description && <p className="card-desc">{repo.description}</p>}
      <div className="card-badges">
        <Badge variant="accent">
          <Star size={13} />
          {new Intl.NumberFormat('fr-FR').format(repo.stargazers_count)}
        </Badge>
        <Badge>
          <i className="lang-dot" style={{ background: languageColor(repo.language) }} />
          {repo.language ?? 'Non précisé'}
        </Badge>
        <Badge variant={hasLicense(repo) ? 'default' : 'warning'}>
          {hasLicense(repo) ? repo.license?.spdx_id : 'Sans licence'}
        </Badge>
      </div>
      <div className="card-date">Mis à jour le {dateText(repo.updated_at)}</div>
      <div className="card-footer">
        <Link
          className="detail-link"
          to="/projet/$proprietaire/$depot"
          params={{ proprietaire: owner, depot }}
        >
          Voir détails
          <ArrowUpRight size={15} />
        </Link>
        <div className="card-footer-actions">
          {onDismiss && (
            <Button
              variant="ghost"
              size="icon"
              className="dismiss-btn"
              title="Pas intéressé"
              aria-label={`Pas intéressé par ${repo.name}`}
              onClick={onDismiss}
            >
              <EyeOff size={15} />
            </Button>
          )}
          <Button
            variant="secondary"
            size="icon"
            aria-label={`Télécharger ${repo.name}`}
            onClick={() => setDownload(repo)}
          >
            <Download />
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

export function TopProgressBar({ active }: { active: boolean }) {
  return (
    <div className={`top-progress ${active ? 'is-active' : ''}`} aria-hidden={!active}>
      <div className="top-progress-bar" />
    </div>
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
  return (
    <div className="project-grid" aria-label="Chargement en cours" aria-busy="true">
      {[1, 2, 3, 4, 5, 6].map((i) => (
        <div className="skeleton-card" key={i}>
          <div className="sk-row">
            <div className="sk-box sk-icon" />
            <div className="sk-box sk-line sk-w40" />
          </div>
          <div className="sk-box sk-title" />
          <div className="sk-box sk-line sk-w85" />
          <div className="sk-box sk-line sk-w60" />
          <div className="sk-row sk-badges">
            <div className="sk-box sk-pill" />
            <div className="sk-box sk-pill" />
          </div>
          <div className="sk-box sk-footer" />
        </div>
      ))}
    </div>
  );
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
