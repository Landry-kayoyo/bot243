import { createFileRoute, Link } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { useApp } from '@/components/catalogue-state';
import { Button, SearchBar, ProjectCard, EmptyState, Filters } from '@/components/catalogue-ui';
import { metadata } from '@/lib/github';
import { rankRepositoriesByQuality } from '@/lib/catalogue';

export const Route = createFileRoute('/favoris')({
  validateSearch: (
    s: Record<string, unknown>,
  ): { q?: string | undefined; language?: string | undefined; sort?: string | undefined } => ({
    ...(typeof s['q'] === 'string' && s['q'] ? { q: s['q'] } : {}),
    ...(typeof s['language'] === 'string' && s['language'] ? { language: s['language'] } : {}),
    ...(typeof s['sort'] === 'string' && s['sort'] ? { sort: s['sort'] } : {}),
  }),
  head: () => metadata('Favoris', 'Vos projets enregistrés.'),
  component: Favorites,
});

function Favorites() {
  const { favorites, releaseAlerts, markReleaseSeen } = useApp();
  const s = Route.useSearch();
  const navigate = Route.useNavigate();
  const [input, setInput] = useState(s.q ?? '');

  useEffect(() => setInput(s.q ?? ''), [s.q]);

  const update = (v: { q?: string | undefined; language?: string | undefined; sort?: string | undefined }) =>
    navigate({ to: '/favoris', search: { ...s, ...v }, resetScroll: false });

  const filtered = favorites.filter(
    (r) =>
      (!s.language || r.language === s.language) &&
      (!s.q || r.full_name.toLowerCase().includes(s.q.toLowerCase())),
  );
  const items = s.sort === 'updated'
    ? filtered.sort((a, b) => b.updated_at.localeCompare(a.updated_at))
    : s.sort === 'stars'
      ? filtered.sort((a, b) => b.stargazers_count - a.stargazers_count)
      : s.sort === 'relevance'
        ? filtered
        : rankRepositoriesByQuality(filtered);

  return (
    <>
      <section className="home-hero" aria-label="Favoris">
        <h1>Favoris</h1>
      </section>

      <section className="home-search" aria-label="Rechercher dans vos favoris">
        <SearchBar
          value={input}
          onChange={setInput}
          onSubmit={(val) => void update({ q: (val ?? input).trim() || undefined })}
          placeholder="Rechercher dans vos favoris…"
        />
      </section>

      <div className="toolbar-v3">
        <div className="toolbar-v3-top">
          <h2 className="toolbar-v3-title">
            {items.length} {items.length > 1 ? 'projets' : 'projet'}
          </h2>
        </div>
        <div className="toolbar-v3-filters">
          <Filters
            language={s.language ?? ''}
            sort={s.sort ?? 'quality'}
            onLanguage={(v) => void update({ language: v || undefined })}
            onSort={(v) => void update({ sort: v === 'quality' ? undefined : v })}
          />
        </div>
      </div>

      {!items.length && (
        <EmptyState
          title="Aucun favori"
          action={
            <Button asChild className="btn-solid">
              <Link to="/explorer">Explorer</Link>
            </Button>
          }
        >
          {favorites.length ? 'Aucun résultat pour ces filtres.' : 'Enregistrez des projets depuis Explorer.'}
        </EmptyState>
      )}

      {items.length > 0 && (
        <div className="project-grid">
          {items.map((r) => (
            <ProjectCard
              key={r.id}
              repo={r}
              releaseAlert={releaseAlerts[r.full_name.toLowerCase()]}
              onMarkReleaseSeen={() => markReleaseSeen(r.full_name)}
            />
          ))}
        </div>
      )}
    </>
  );
}
