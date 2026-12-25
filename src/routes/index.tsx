import { createFileRoute } from '@tanstack/react-router';
import { useSuspenseQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { ArrowDownToLine, ArrowRight, ArrowUpRight, Bookmark, Check, ChevronLeft, ChevronRight, CircleHelp, Code2, Compass, ExternalLink, Github, Globe, Heart, LoaderCircle, Network, Search, Shield, ShieldCheck, SlidersHorizontal, Star, Terminal, TriangleAlert, X } from 'lucide-react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { archiveUrl, csvFor, hasLicense, languages, repositoryQuery, type Repository } from '@/lib/catalogue';

export const Route = createFileRoute('/')({
  validateSearch: (s: Record<string, unknown>): { q?: string; language?: string; page?: number; view?: string } => ({
    ...(typeof s['q'] === 'string' && s['q'] ? { q: s['q'] } : {}),
    ...(typeof s['language'] === 'string' && languages.includes(s['language']) ? { language: s['language'] } : {}),
    ...(Number(s['page']) > 1 ? { page: Math.min(84, Math.floor(Number(s['page']))) } : {}),
    ...(s['view'] === 'favorites' ? { view: 'favorites' } : {}),
  }),
  loaderDeps: ({ search }) => ({ q: search.q ?? '', language: search.language ?? '', page: search.page ?? 1 }),
  loader: ({ context, deps }) => context.queryClient.ensureQueryData(repositoryQuery(deps.q, deps.language, deps.page)),
  head: () => ({ meta: [
    { title: 'KaliScope — Explorez la cybersécurité open source' },
    { name: 'description', content: 'Trouvez des projets de cybersécurité pour Kali Linux. Recherche GitHub, favoris et téléchargement direct, sans compte.' },
    { property: 'og:title', content: 'KaliScope — La cybersécurité en open source' },
    { property: 'og:description', content: 'Explorez, comparez et téléchargez des projets utiles pour Kali Linux.' },
    { property: 'og:type', content: 'website' }, { name: 'twitter:card', content: 'summary_large_image' },
  ] }),
  pendingComponent: () => <div className="loading-screen"><Shield size={40} /><p>Connexion au catalogue GitHub…</p></div>,
  errorComponent: () => <div className="loading-screen"><TriangleAlert /><p>Le catalogue n’a pas pu être chargé.</p><a href="/">Réessayer</a></div>,
  notFoundComponent: () => <div className="loading-screen">Page introuvable. <a href="/">Retour à l’exploration</a></div>,
  component: Catalogue,
});

const subjects = [ { name: 'osint', icon: Search }, { name: 'forensics', icon: ShieldCheck }, { name: 'réseau', icon: Network }, { name: 'web', icon: Globe }, { name: 'firewall', icon: Shield } ];
const subjectQuery: Record<string, string> = { réseau: 'network security', web: 'web security' };
const number = (n: number) => new Intl.NumberFormat('fr-FR', { notation: n >= 1000 ? 'compact' : 'standard', maximumFractionDigits: 1 }).format(n);
function Catalogue() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const q = search.q ?? ''; const language = search.language ?? ''; const page = search.page ?? 1;
  const { data, isFetching, refetch } = useSuspenseQuery(repositoryQuery(q, language, page));
  const [input, setInput] = useState(q);
  const [favorites, setFavorites] = useState<Repository[]>([]);
  const [ready, setReady] = useState(false);
  const [notice, setNotice] = useState('');
  const [help, setHelp] = useState(false);
  const [exported, setExported] = useState(false);
  const favoritesView = search.view === 'favorites';
  useEffect(() => { setInput(q); }, [q]);
  useEffect(() => {
    try {
      const stored: unknown = JSON.parse(localStorage.getItem('kaliscope-favorites') ?? '[]');
      if (Array.isArray(stored)) setFavorites(stored.filter((r): r is Repository => Boolean(r && typeof r === 'object' && typeof r.id === 'number' && typeof r.full_name === 'string' && typeof r.default_branch === 'string' && typeof r.html_url === 'string' && r.html_url.startsWith('https://github.com/') && typeof r.updated_at === 'string')));
    } catch { setNotice('Vos favoris n’ont pas pu être lus dans ce navigateur.'); }
    setReady(true);
  }, []);
  const update = (values: { q?: string | undefined; language?: string | undefined; page?: number | undefined; view?: string | undefined }) => {
    const merged = { ...search, ...values };
    return navigate({ to: '/', search: {
      ...(merged.q ? { q: merged.q } : {}),
      ...(merged.language ? { language: merged.language } : {}),
      ...(merged.page && merged.page > 1 ? { page: merged.page } : {}),
      ...(merged.view ? { view: merged.view } : {}),
    } });
  };
  const items = favoritesView ? favorites.filter(r => (!language || r.language === language) && (!q || `${r.full_name} ${r.description ?? ''}`.toLowerCase().includes(q.toLowerCase()))).sort((a,b) => b.stargazers_count - a.stargazers_count) : data.items;
  const toggleFavorite = (repo: Repository) => {
    const next = favorites.some(r => r.id === repo.id) ? favorites.filter(r => r.id !== repo.id) : [...favorites, repo];
    try { localStorage.setItem('kaliscope-favorites', JSON.stringify(next)); setFavorites(next); setNotice(''); }
    catch { setNotice('Le navigateur bloque l’enregistrement des favoris. Autorisez le stockage local pour les conserver.'); }
  };
  const exportCsv = () => {
    const url = URL.createObjectURL(new Blob([csvFor(items)], { type: 'text/csv;charset=utf-8;' }));
    const link = document.createElement('a'); link.href = url; link.download = 'kaliscope-projets.csv'; document.body.appendChild(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000); setExported(true);
  };
  return <div className="app-shell">
    <aside className="sidebar">
      <a href="/" className="brand" aria-label="KaliScope, accueil"><span className="brand-mark"><Shield size={23} strokeWidth={1.8} /><span /></span><span>Kali<span className="brand-accent">Scope</span><small>OPEN SOURCE EXPLORER</small></span></a>
      <div className="sidebar-label">VOTRE ESPACE</div>
      <nav aria-label="Navigation principale">
        <button className={`nav-item ${!favoritesView ? 'active' : ''}`} onClick={() => update({ view: undefined, q: undefined, page: undefined })}><Compass size={19} />Explorer<ChevronRight size={15} /></button>
        <button className={`nav-item ${favoritesView ? 'active' : ''}`} onClick={() => update({ view: 'favorites', q: undefined, page: undefined })}><Bookmark size={18} />Mes favoris<span className="nav-count">{favorites.length}</span></button>
      </nav>
      <div className="sidebar-label second-label">À PROPOS</div>
      <button className="nav-item" onClick={() => setHelp(true)}><CircleHelp size={18} />Comment ça marche<ArrowUpRight size={15} /></button>
      <div className="sidebar-bottom"><div className="local-note"><ShieldCheck size={22} /><strong>Votre exploration.<br />Vos données.</strong><p>Sans compte. Sans suivi.<br />Les favoris restent chez vous.</p><span><span className="status-dot" />100 % local pour vos favoris</span></div><div className="sidebar-version"><span>KaliScope</span><span>v1.0</span></div></div>
    </aside>
    <div className="workspace">
      <header className="topbar"><div className="breadcrumb"><span className="desktop-label">Espace de découverte</span><ChevronRight size={14} className="desktop-label" /><strong>{favoritesView ? 'Mes favoris' : 'Explorer'}</strong></div><div className="topbar-right"><span className="api-status"><span className="status-dot" />API publique GitHub</span><span className="kali-pill"><Terminal size={13} />KALI LINUX</span></div></header>
      <div className="mobile-nav"><a href="/" className="mobile-brand"><Shield size={20} />KaliScope</a><button className={favoritesView ? 'selected' : ''} onClick={() => update({ view: favoritesView ? undefined : 'favorites', q: undefined, page: undefined })}><Bookmark size={16} />{favoritesView ? 'Explorer' : `Favoris (${favorites.length})`}</button></div>
      <main>
        <section className="hero">
          <div className="hero-copy"><span className="eyebrow"><span />LE BON OUTIL, AU BON ENDROIT</span><h1>La cybersécurité.<br /><span>En open source.</span></h1><p>Découvrez les projets qui font avancer la sécurité.<br className="desktop-label" /> Trouvez votre prochain outil pour Kali Linux.</p><div className="hero-badges"><span><Github size={14} />Données GitHub en direct</span><i /><span><ShieldCheck size={14} />Dépôts non archivés</span></div></div>
          <div className="radar-art" aria-hidden="true"><div className="radar-grid" /><div className="radar-ring ring-1" /><div className="radar-ring ring-2" /><div className="radar-ring ring-3" /><div className="radar-cross" /><span className="radar-node node-1" /><span className="radar-node node-2" /><span className="radar-node node-3" /><span className="radar-code code-1">&lt; / &gt;</span><span className="radar-code code-2">{ '{ }' }</span><div className="radar-core"><ShieldCheck size={42} strokeWidth={1.3} /></div><span className="radar-caption">SCAN. EXPLORE. DISCOVER.</span></div>
        </section>
        <section className="search-panel" aria-label="Recherche de projets">
          <form className="search-form" onSubmit={e => { e.preventDefault(); setExported(false); if (input.trim() === q && page === 1) void refetch(); else void update({ q: input.trim() || undefined, page: undefined }); }}>
            <div className="search-input-wrap"><Search size={21} /><input style={{}} aria-label="Rechercher un sujet" placeholder="Un sujet, un outil, une idée…" value={input} onChange={e => setInput(e.target.value)} maxLength={200} />{input && <button type="button" aria-label="Effacer la recherche" onClick={() => setInput('')}><X size={16} /></button>}<kbd>/</kbd></div>
            <button className="primary-button search-button" type="submit" disabled={isFetching}>{isFetching ? <LoaderCircle size={17} className="spin" /> : <Search size={17} />}Rechercher<ArrowRight size={16} /></button>
          </form>
          <div className="quick-search"><span>À explorer</span>{subjects.map(({ name, icon: Icon }) => <button key={name} className={q === (subjectQuery[name] ?? name) ? 'chosen' : ''} onClick={() => { setExported(false); void update({ q: subjectQuery[name] ?? name, page: undefined }); }}><Icon size={13} />{name}</button>)}</div>
        </section>
        <div className="safety-note"><ShieldCheck size={20} /><p><strong>Explorez librement. Installez prudemment.</strong> Vérifiez le code, la licence et la fiabilité d’un projet avant de l’installer.</p><span>RESTEZ VIGILANT</span></div>
        <section className="results-section" aria-label="Résultats">
          <div className="results-heading"><div><h2>{favoritesView ? 'Mes favoris' : q ? 'Résultats de recherche' : 'À découvrir'}<span className="result-count">{favoritesView ? items.length : number(data.total)}</span></h2><p>{favoritesView ? 'Vos projets enregistrés dans ce navigateur.' : q ? `Projets pour « ${q} » · classés par étoiles` : 'Les projets les plus appréciés de la communauté.'}</p></div><button className="outline-button export-button" onClick={exportCsv} disabled={!items.length}>{exported ? <Check size={16} /> : <ArrowDownToLine size={16} />}{exported ? 'CSV exporté' : 'Exporter en CSV'}</button></div>
          <div className="filter-bar"><div className="language-filter"><SlidersHorizontal size={16} /><span>Langage</span><Select value={language || 'all'} onValueChange={value => { setExported(false); void update({ language: value === 'all' ? undefined : value, page: undefined }); }}><SelectTrigger aria-label="Filtrer par langage" className="language-select"><SelectValue>{language || 'Tous les langages'}</SelectValue></SelectTrigger><SelectContent><SelectItem value="all">Tous les langages</SelectItem>{languages.map(l => <SelectItem key={l} value={l}>{l}</SelectItem>)}</SelectContent></Select></div><span className="sort-note"><Star size={14} />Étoiles décroissantes</span></div>
          <div aria-live="polite">{notice && <div className="error-note" role="alert">{notice}</div>}{!favoritesView && data.error && <div className="empty-state error-state" role="alert"><TriangleAlert size={30} /><h3>Une petite pause dans l’exploration</h3><p>{data.error}</p><button className="outline-button" onClick={() => void refetch()} disabled={isFetching}>{isFetching ? 'Connexion…' : 'Réessayer'}</button></div>}{(!data.error || favoritesView) && !items.length && <div className="empty-state"><Search size={32} /><h3>{favoritesView ? 'Votre collection commence ici' : 'Aucun projet trouvé'}</h3><p>{favoritesView ? 'Ajoutez des projets avec le marque-page sur chaque carte. Modifiez les filtres si vos favoris sont masqués.' : 'Essayez un autre sujet ou choisissez tous les langages.'}</p><button className="outline-button" onClick={() => update({ q: undefined, language: undefined, view: undefined, page: undefined })}>Explorer les projets<ArrowRight size={16} /></button></div>}</div>
          <div className={`project-grid ${isFetching ? 'fetching' : ''}`} aria-busy={isFetching}>{items.map(repo => <ProjectCard key={repo.id} repo={repo} saved={favorites.some(r => r.id === repo.id)} onFavorite={() => toggleFavorite(repo)} ready={ready} />)}</div>
          {!favoritesView && !data.error && data.total > 12 && <div className="pagination"><span>{items.length} projets affichés · page {page}</span><div><button className="outline-button" disabled={page === 1 || isFetching} aria-label="Page précédente" onClick={() => update({ page: page - 1 })}><ChevronLeft size={16} /></button><button className="outline-button" disabled={page * 12 >= Math.min(data.total, 1000) || isFetching} onClick={() => update({ page: page + 1 })}>Page suivante<ChevronRight size={16} /></button></div></div>}
        </section>
        <footer><span><Shield size={14} />Conçu pour les curieux. Utilisé avec responsabilité.</span><span>Open source, esprit ouvert.<span className="footer-dot"> ● </span>KaliScope</span></footer>
      </main>
    </div>
    {help && <div className="modal-backdrop" onClick={() => setHelp(false)}><section className="help-dialog" role="dialog" aria-modal="true" aria-labelledby="help-title" onClick={e => e.stopPropagation()}><button className="dialog-close" aria-label="Fermer l’aide" onClick={() => setHelp(false)}><X size={20} /></button><ShieldCheck size={30} /><h2 id="help-title">Explorez en toute connaissance</h2><p>Recherchez un sujet ou utilisez les boutons rapides. Les dépôts publics non archivés sont classés par étoiles ; leur compatibilité avec Kali Linux n’est pas garantie.</p><p><strong>Télécharger ZIP</strong> récupère directement le code de la branche par défaut. Ce n’est ni une installation ni un programme prêt à exécuter.</p><p>Vérifiez la licence, le code, les dépendances et les instructions officielles. Sans licence détectée, les droits de réutilisation ne sont pas garantis. Utilisez ces outils uniquement sur des systèmes autorisés.</p><p>Les favoris sont conservés uniquement dans ce navigateur. GitHub limite les recherches sans authentification ; une erreur vous indique quand réessayer.</p><button className="primary-button" onClick={() => setHelp(false)}>J’ai compris<Check size={16} /></button></section></div>}
  </div>;
}
function ProjectCard({ repo, saved, onFavorite, ready }: { repo: Repository; saved: boolean; onFavorite: () => void; ready: boolean }) {
  const licensed = hasLicense(repo);
  const owner = repo.full_name.split('/')[0] ?? '';
  const date = new Date(repo.updated_at).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  return <article className="project-card" aria-label={repo.full_name}>
    <div className="card-top"><div className="repo-icon"><Code2 size={22} strokeWidth={1.7} /></div><span className="repo-owner">{owner}</span><button className={`favorite-button ${saved ? 'saved' : ''}`} aria-label={`${saved ? 'Retirer' : 'Ajouter'} ${repo.name} ${saved ? 'des' : 'aux'} favoris`} aria-pressed={saved} disabled={!ready} onClick={onFavorite}><Bookmark size={19} fill={saved ? 'currentColor' : 'none'} /></button></div>
    <h3><a href={repo.html_url} target="_blank" rel="noopener noreferrer">{repo.name}<ArrowUpRight size={16} /></a></h3>
    <p className="repo-description">{repo.description ?? 'Aucune description fournie par le propriétaire du projet.'}</p>
    <div className="repo-tags"><span className="star-tag"><Star size={13} />{number(repo.stargazers_count)}</span><span className="language-tag"><i data-language={repo.language ?? ''} />{repo.language ?? 'Non précisé'}</span><span className={licensed ? 'license-tag' : 'license-tag warning'}>{licensed ? <ShieldCheck size={12} /> : <TriangleAlert size={12} />}{licensed ? repo.license?.spdx_id : 'Licence non détectée'}</span></div>
    <div className="repo-updated"><span className="update-dot" />Mis à jour le {date}</div>
    {!licensed && <p className="license-warning">Vérifiez les droits d’utilisation avant de télécharger.</p>}
    <div className="card-actions"><a className="download-button" href={archiveUrl(repo)}><ArrowDownToLine size={15} />Télécharger ZIP</a><a className="github-link" href={repo.html_url} target="_blank" rel="noopener noreferrer" aria-label={`Voir ${repo.name} sur GitHub`}><Github size={15} />GitHub<ExternalLink size={12} /></a></div>
  </article>;
}
