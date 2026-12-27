import { createFileRoute, Link } from '@tanstack/react-router';
import { useEffect, useRef } from 'react';
import { ArrowRight } from 'lucide-react';
import { metadata } from '@/lib/github';
import { Button } from '@/components/catalogue-ui';

export const Route = createFileRoute('/')({
  head: () =>
    metadata(
      'Projets open source GitHub',
      'Explorez des projets open source GitHub par domaine, langage et catégorie, inspectez le code et téléchargez directement.',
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

      const count = Math.min(68, Math.max(26, Math.floor((width * height) / 22000)));
      nodes = Array.from({ length: count }, () => ({
        x: Math.random() * width,
        y: Math.random() * height,
        vx: (Math.random() - 0.5) * 0.35,
        vy: (Math.random() - 0.5) * 0.35,
        r: Math.random() * 1.4 + 1.1,
      }));
    };

    const drawFrame = () => {
      const isLight = document.documentElement.dataset['theme'] === 'light';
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
            const alpha = (1 - dist / linkDist) * (isLight ? 0.2 : 0.28);
            ctx.strokeStyle = isLight
              ? `rgba(5, 150, 105, ${alpha})`
              : `rgba(16, 185, 129, ${alpha})`;
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
            ctx.stroke();
          }
        }

        ctx.fillStyle = isLight
          ? 'rgba(5, 150, 105, 0.5)'
          : 'rgba(52, 211, 153, 0.65)';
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

function Landing() {
  return (
    <div className="landing-minimal">
      <div className="landing-bg" aria-hidden="true">
        <AnimatedNetworkBg />
        <div className="landing-orb landing-orb-1" />
        <div className="landing-orb landing-orb-2" />
      </div>

      <section className="landing-center" aria-label="Vector">
        <h1>
          Trouvez les bons outils.
          <span>En un regard.</span>
        </h1>
        <Button asChild className="btn-solid landing-cta-primary">
          <Link to="/explorer">
            Explorer
            <ArrowRight size={16} />
          </Link>
        </Button>
      </section>
    </div>
  );
}
