import { createFileRoute, Link } from '@tanstack/react-router';
import { Suspense, useEffect, useRef, useState } from 'react';
import { queryOptions, useSuspenseQuery } from '@tanstack/react-query';
import { ArrowRight, ArrowUpRight, Search, ShieldCheck, ChartNoAxesCombined, UserRoundCheck, Download, Check, Star, Code2, Scale, Box, Globe, Smartphone, Network } from 'lucide-react';
import { isLink, metadata } from '@/lib/github';
import { searchRepositories, qualityScore, hasLicense, type Repository } from '@/lib/catalogue';
import { translateFrenchQuery } from '@/lib/french-search';
import { useApp } from '@/components/catalogue-state';
import { Button, SearchBar, FavoriteButton, compactNumber, Skeleton, EmptyState, ErrorState } from '@/components/catalogue-ui';

const discoveryQuery = () => queryOptions({
  queryKey: ['search', 'landing-discovery'],
  queryFn: () => {
    const since = new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10);
    return searchRepositories(`stars:>1000 pushed:>${since}`, '', 1, 'quality');
  },
  staleTime: 30 * 60 * 1000,
  retry: false,
  refetchOnWindowFocus: false,
});

export const Route = createFileRoute('/')({
  loader: ({ context }) => context.queryClient.ensureQueryData(discoveryQuery()),
  pendingComponent: Skeleton,
  errorComponent: ({ error }) => <ErrorState error={error} />,
  notFoundComponent: () => <EmptyState>Revenez à l’accueil de Vector.</EmptyState>,
  head: () =>
    metadata(
      'Projets open source GitHub',
      'Trouvez des projets open source sur GitHub avec Vector : recherche en français, tri par qualité, fiches détaillées et téléchargement ZIP direct, sans compte.',
    ),
  component: Landing,
});

function AnimatedNetworkBg() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let rafId = 0;
    let width = 0;
    let height = 0;

    interface Node {
      x: number;
      y: number;
      vx: number;
      vy: number;
      r: number;
    }

    let nodes: Node[] = [];

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const count = Math.min(40, Math.max(16, Math.floor((width * height) / 36000)));
      nodes = Array.from({ length: count }, () => ({
        x: Math.random() * width,
        y: Math.random() * height,
        vx: (Math.random() - 0.5) * 0.18,
        vy: (Math.random() - 0.5) * 0.18,
        r: Math.random() * 1.4 + 1.1,
      }));
    };

    const drawFrame = () => {
      const isLight = document.documentElement.dataset['theme'] === 'light';
      const accent = getComputedStyle(document.documentElement).getPropertyValue('--primary').trim();
      ctx.clearRect(0, 0, width, height);

      const linkDist = width < 640 ? 115 : 155;

      for (let i = 0; i < nodes.length; i++) {
        const a = nodes[i]!;
        if (!reduceMotion) {
          a.x += a.vx;
          a.y += a.vy;
          if (a.x < 0 || a.x > width) a.vx *= -1;
          if (a.y < 0 || a.y > height) a.vy *= -1;
        }

        for (let j = i + 1; j < nodes.length; j++) {
          const b = nodes[j]!;
          const dx = a.x - b.x;
          const dy = a.y - b.y;
          const dist = Math.hypot(dx, dy);
          if (dist < linkDist) {
            const alpha = (1 - dist / linkDist) * (isLight ? 0.1 : 0.14);
            ctx.strokeStyle = accent;
            ctx.globalAlpha = alpha;
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
            ctx.stroke();
          }
        }

        ctx.fillStyle = accent;
        ctx.globalAlpha = isLight ? 0.25 : 0.35;
        ctx.beginPath();
        ctx.arc(a.x, a.y, a.r, 0, Math.PI * 2);
        ctx.fill();
      }

      if (!reduceMotion) {
        rafId = window.requestAnimationFrame(drawFrame);
      }
    };

    resize();
    drawFrame();
    window.addEventListener('resize', resize);

    return () => {
      window.removeEventListener('resize', resize);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, []);

  return <canvas ref={canvasRef} className="landing-canvas" aria-hidden="true" />;
}

const ESSENTIAL_DOMAINS = [
  { id: 'cybersecurite', label: 'Cybersécurité', icon: ShieldCheck },
  { id: 'web', label: 'Web', icon: Globe },
  { id: 'mobile', label: 'Mobile', icon: Smartphone },
  { id: 'reseaux', label: 'Réseaux', icon: Network },
];

const BENEFITS = [
  { icon: ChartNoAxesCombined, title: 'La qualité, pas seulement les étoiles', text: 'Un classement qui combine popularité, activité, licence et issues ouvertes.' },
  { icon: ShieldCheck, title: 'Un regard sur la sécurité', text: 'Consultez les contrôles OpenSSF Scorecard sur la fiche, quand le dépôt est évalué. Une note ne garantit pas la sécurité.' },
  { icon: UserRoundCheck, title: 'Sans compte', text: 'Cherchez librement. Vos favoris et votre historique restent dans votre navigateur.' },
  { icon: Download, title: 'Le ZIP, directement', text: 'Téléchargez le code source depuis la fiche, sans détour et sans exécution automatique.' },
];

function LandingProjectCard({ repo }: { repo: Repository }) {
  const { setDownload } = useApp();
  const [owner = '', depot = ''] = repo.full_name.split('/');
  const quality = qualityScore(repo);
  return (
    <article className="home-project-card" aria-label={repo.full_name}>
      <div className="home-project-top">
        <span className="home-icon-tile" aria-hidden="true"><Box size={22} strokeWidth={1.5} /></span>
        <FavoriteButton repo={repo} />
      </div>
      <div className="home-project-identity">
        <span className="home-project-owner">{owner}</span>
        <h3><Link to="/projet/$proprietaire/$depot" params={{ proprietaire: owner, depot }}>{repo.name}</Link></h3>
      </div>
      <div className="home-project-score" title="Score de qualité : popularité, activité, licence et issues. Ce n’est pas une note de sécurité.">
        <div><span className="home-project-label">Qualité du projet</span><span className="home-project-score-value">{quality}<small>/100</small></span></div>
        <span className="home-project-score-icon" aria-hidden="true"><ChartNoAxesCombined size={24} strokeWidth={1.5} /></span>
      </div>
      <div className="home-project-facts">
        <span><Star size={15} strokeWidth={1.5} />{compactNumber(repo.stargazers_count)} étoiles</span>
        <span><Code2 size={15} strokeWidth={1.5} />{repo.language || 'Non précisé'}</span>
        <span className={!hasLicense(repo) ? 'home-license-missing' : ''}><Scale size={15} strokeWidth={1.5} />{hasLicense(repo) ? repo.license?.spdx_id : 'Sans licence'}</span>
      </div>
      <div className="home-project-actions">
        <Link className="home-project-detail" to="/projet/$proprietaire/$depot" params={{ proprietaire: owner, depot }}>Voir la fiche<ArrowUpRight size={17} /></Link>
        <Button variant="ghost" size="icon" aria-label={`Télécharger ${repo.name}`} onClick={() => setDownload(repo)}><Download size={18} strokeWidth={1.5} /></Button>
      </div>
    </article>
  );
}

function DiscoverProjects() {
  const { data, refetch } = useSuspenseQuery(discoveryQuery());
  if (data.error) return <div className="home-discovery-error"><p>{data.error}</p><Button variant="secondary" onClick={() => void refetch()}>Réessayer les découvertes</Button></div>;
  if (!data.items.length) return <EmptyState>Aucun projet à découvrir pour le moment. Lancez votre propre recherche.</EmptyState>;
  return <div className="home-projects">{data.items.slice(0, 6).map(repo => <LandingProjectCard key={repo.id} repo={repo} />)}</div>;
}

function Landing() {
  const [input, setInput] = useState('');
  const homeRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const root = homeRef.current;
    if (!root || window.matchMedia('(prefers-reduced-motion: reduce)').matches || !('IntersectionObserver' in window)) return;
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          entry.target.classList.add('home-revealed');
          observer.unobserve(entry.target);
        }
      }
    }, { threshold: 0.08 });
    root.querySelectorAll('.home-section, .home-reminder').forEach(section => observer.observe(section));
    return () => observer.disconnect();
  }, []);
  const navigate = Route.useNavigate();
  const { addSearchHistory } = useApp();
  const translated = input.trim() && !isLink(input) ? translateFrenchQuery(input) : '';
  const submit = (override?: string) => {
    const q = (override ?? input).trim();
    if (!q) return;
    if (!isLink(q)) addSearchHistory(q);
    void navigate({ to: '/explorer', search: { q } });
  };
  return (
    <div className="home-vector" ref={homeRef}>
      <div className="home-network" aria-hidden="true"><AnimatedNetworkBg /></div>
      <section className="home-intro" aria-label="Vector">
        <div className="home-kicker landing-anim landing-anim-1">Vector <span>·</span> Open source</div>
        <h1 className="landing-anim landing-anim-2">Trouvez les bons outils.<span>En un regard.</span></h1>
        <div className="home-search landing-anim landing-anim-3">
          <SearchBar value={input} onChange={setInput} onSubmit={submit} enableHistory placeholder="Un sujet, un outil ou un lien GitHub…" />
          <p className="home-search-hint">{translated ? <>Recherche : <code>{translated}</code></> : 'Cherchez en français. Découvrez sur GitHub.'}</p>
        </div>
        <nav aria-label="Domaines" className="home-domains landing-anim landing-anim-4">
          {ESSENTIAL_DOMAINS.map(({ id, label, icon: Icon }) => <Link key={id} to="/explorer" search={{ domain: id }}><Icon size={17} strokeWidth={1.5} />{label}<ArrowRight size={14} /></Link>)}
        </nav>
      </section>

      <section className="home-section" aria-labelledby="discover-title">
        <div className="home-section-heading"><div><span className="home-eyebrow">À découvrir</span><h2 id="discover-title">Des projets qui bougent.</h2><p>Populaires sur GitHub, actifs ces 30 derniers jours, classés par qualité (score sur 100). Tous domaines confondus.</p></div><Link to="/explorer" search={{ q: 'stars:>1000' }} className="home-more">Voir les projets<ArrowRight size={16} /></Link></div>
        <Suspense fallback={<Skeleton />}><DiscoverProjects /></Suspense>
      </section>

      <section className="home-section" aria-labelledby="benefits-title">
        <div className="home-section-heading"><div><span className="home-eyebrow">Pourquoi Vector</span><h2 id="benefits-title">Moins de bruit. Plus de repères.</h2></div></div>
        <div className="home-benefits">{BENEFITS.map(({ icon: Icon, title, text }) => <article key={title}><span className="home-icon-tile"><Icon size={22} strokeWidth={1.5} /></span><h3>{title}</h3><p>{text}</p></article>)}</div>
      </section>

      <section className="home-section" aria-labelledby="steps-title">
        <div className="home-section-heading"><div><span className="home-eyebrow">Comment ça marche</span><h2 id="steps-title">Du sujet au projet, en trois étapes.</h2></div></div>
        <ol className="home-steps">
          <li><span className="home-step-number">01</span><Search size={20} /><h3>Cherchez</h3><p>Entrez un sujet en français ou collez un lien GitHub.</p></li>
          <li><span className="home-step-number">02</span><ShieldCheck size={20} /><h3>Vérifiez la fiche</h3><p>Lisez le README, la licence, les versions et les contrôles disponibles.</p></li>
          <li><span className="home-step-number">03</span><Download size={20} /><h3>Téléchargez</h3><p>Choisissez le code source en ZIP ou un fichier de version, puis confirmez.</p></li>
        </ol>
      </section>
      <div className="home-reminder"><Check size={18} /><p>Vérifiez chaque projet avant de l’installer.</p></div>
    </div>
  );
}
