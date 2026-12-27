import { useEffect, useState, useRef } from 'react';
import { marked } from 'marked';
import { toast } from 'sonner';
import { Languages, RotateCcw } from 'lucide-react';
import { type Repository } from '@/lib/catalogue';
import { safeUrl } from '@/lib/github';
import { ProgressBar } from './catalogue-ui';
import { Dialog, DialogContent, DialogTitle } from './ui/dialog';

export const TRANSLATION_LANGUAGES = [
  { code: 'original', label: 'Original' },
  { code: 'fr', label: 'Français' },
  { code: 'en', label: 'English' },
  { code: 'es', label: 'Español' },
  { code: 'de', label: 'Deutsch' },
  { code: 'pt', label: 'Português' },
  { code: 'it', label: 'Italiano' },
  { code: 'nl', label: 'Nederlands' },
  { code: 'ru', label: 'Русский' },
  { code: 'ar', label: 'العربية' },
  { code: 'zh-CN', label: '中文 (简体)' },
  { code: 'ja', label: '日本語' },
  { code: 'ko', label: '한국어' },
  { code: 'tr', label: 'Türkçe' },
  { code: 'pl', label: 'Polski' },
  { code: 'hi', label: 'हिन्दी' },
] as const;

export function resolveReadmeUrl(url: string, repo: Repository, path: string, image: boolean) {
  const trimmed = url.trim();
  if (!trimmed || trimmed.startsWith('data:')) return null;

  // Rewrite GitHub blob/raw URLs directly to raw.githubusercontent.com for images
  if (image) {
    const ghMatch = trimmed.match(/^https?:\/\/github\.com\/([^/]+\/[^/]+)\/(?:blob|raw)\/(.+)$/i);
    if (ghMatch) {
      return safeUrl(`https://raw.githubusercontent.com/${ghMatch[1]}/${ghMatch[2]}`);
    }
    const cleanRoot = `https://raw.githubusercontent.com/${repo.full_name}/${repo.default_branch}/`;
    // Root-relative paths like /assets/logo.png should resolve to the repo root, not domain root
    if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
      return safeUrl(new URL(trimmed.slice(1), cleanRoot).href);
    }
    const dir = path.includes('/') ? path.substring(0, path.lastIndexOf('/') + 1) : '';
    try {
      return safeUrl(new URL(trimmed, `${cleanRoot}${dir}`).href);
    } catch {
      return null;
    }
  }

  const cleanRoot = `https://github.com/${repo.full_name}/blob/${repo.default_branch}/`;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return safeUrl(new URL(trimmed.slice(1), cleanRoot).href);
  }
  const dir = path.includes('/') ? path.substring(0, path.lastIndexOf('/') + 1) : '';
  try {
    return safeUrl(new URL(trimmed, `${cleanRoot}${dir}`).href);
  } catch {
    return null;
  }
}

async function translateTextChunk(text: string, targetLang: string): Promise<string> {
  const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${encodeURIComponent(targetLang)}&dt=t&q=${encodeURIComponent(text)}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(12000) });
  if (!res.ok) throw new Error('Service de traduction indisponible.');
  const data = (await res.json()) as unknown[];
  const segments = Array.isArray(data[0]) ? (data[0] as unknown[]) : [];
  return segments
    .map((seg) => (Array.isArray(seg) && typeof seg[0] === 'string' ? seg[0] : ''))
    .join('');
}

async function translateHtmlContent(
  html: string,
  targetLang: string,
  onProgress: (pct: number) => void,
  signal: { cancelled: boolean },
): Promise<string> {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const textNodes: Text[] = [];

  const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      const parent = node.parentElement;
      if (!parent) return NodeFilter.FILTER_REJECT;
      // Never translate code blocks, inline code, or scripts
      if (parent.closest('pre, code, kbd, samp, script, style')) {
        return NodeFilter.FILTER_REJECT;
      }
      const val = node.nodeValue?.trim() ?? '';
      if (!val || val.length < 2 || /^[\d\s\p{P}\p{S}]+$/u.test(val)) {
        return NodeFilter.FILTER_REJECT;
      }
      return NodeFilter.FILTER_ACCEPT;
    },
  });

  let current = walker.nextNode();
  while (current) {
    textNodes.push(current as Text);
    current = walker.nextNode();
  }

  if (!textNodes.length) {
    onProgress(100);
    return doc.body.innerHTML;
  }

  // Group text nodes into batches separated by a delimiter to minimize HTTP calls
  const SEP = '\n[[[SEP]]]\n';
  const batches: Text[][] = [];
  let batch: Text[] = [];
  let batchLen = 0;

  for (const node of textNodes) {
    const len = (node.nodeValue?.length ?? 0) + SEP.length;
    if (batch.length > 0 && batchLen + len > 2800) {
      batches.push(batch);
      batch = [];
      batchLen = 0;
    }
    batch.push(node);
    batchLen += len;
  }
  if (batch.length > 0) batches.push(batch);

  for (let i = 0; i < batches.length; i++) {
    if (signal.cancelled) return html;
    const currentBatch = batches[i]!;
    const joined = currentBatch.map((n) => n.nodeValue ?? '').join(SEP);
    const translated = await translateTextChunk(joined, targetLang);
    const parts = translated.split(/\s*\[\[\[SEP\]\]\]\s*/);

    if (parts.length === currentBatch.length) {
      currentBatch.forEach((n, idx) => {
        const leading = n.nodeValue?.match(/^\s*/)?.[0] ?? '';
        const trailing = n.nodeValue?.match(/\s*$/)?.[0] ?? '';
        n.nodeValue = `${leading}${(parts[idx] ?? '').trim()}${trailing}`;
      });
    } else {
      // Fallback: translate nodes individually if delimiter shifted
      for (const n of currentBatch) {
        if (signal.cancelled) return html;
        const orig = n.nodeValue ?? '';
        const t = await translateTextChunk(orig.trim(), targetLang);
        const leading = orig.match(/^\s*/)?.[0] ?? '';
        const trailing = orig.match(/\s*$/)?.[0] ?? '';
        n.nodeValue = `${leading}${t}${trailing}`;
      }
    }

    onProgress(Math.round(((i + 1) / batches.length) * 100));
  }

  return doc.body.innerHTML;
}

export function Readme({
  content,
  path = '',
  repo,
  translatable = false,
  lang: controlledLang,
  onLangChange,
}: {
  content: string;
  path?: string;
  repo: Repository;
  translatable?: boolean;
  lang?: string;
  onLangChange?: (code: string) => void;
}) {
  const [baseHtml, setBaseHtml] = useState('');
  const [displayHtml, setDisplayHtml] = useState('');
  const [internalLang, setInternalLang] = useState('original');
  const lang = controlledLang ?? internalLang;
  const setLang = onLangChange ?? setInternalLang;
  const [translating, setTranslating] = useState(false);
  const [progress, setProgress] = useState(0);
  const [translateError, setTranslateError] = useState<string | null>(null);
  const cacheRef = useRef<Map<string, string>>(new Map());
  const root = useRef<HTMLDivElement>(null);
  const [selectedMedia, setSelectedMedia] = useState<{
    src: string;
    alt: string;
    type: 'image' | 'video';
  } | null>(null);

  useEffect(() => {
    let active = true;
    setSelectedMedia(null);
    cacheRef.current.clear();
    if (!controlledLang) setInternalLang('original');
    setTranslateError(null);
    setProgress(0);

    void import('dompurify').then(({ default: purify }) => {
      const raw = marked.parse(content, { async: false, gfm: true });
      const clean = purify.sanitize(raw, {
        USE_PROFILES: { html: true },
        ADD_TAGS: ['picture', 'source', 'video'],
        ADD_ATTR: ['srcset', 'media', 'type', 'loading', 'referrerpolicy', 'controls', 'preload', 'playsinline'],
        FORBID_TAGS: ['iframe', 'audio', 'form', 'input', 'button', 'style'],
        FORBID_ATTR: ['style', 'autoplay'],
      });
      const doc = new DOMParser().parseFromString(clean, 'text/html');

      doc.querySelectorAll('a').forEach((a) => {
        const href = a.getAttribute('href') ?? '';
        if (href.startsWith('#')) return;
        const url = resolveReadmeUrl(href, repo, path, false);
        if (url) {
          a.setAttribute('href', url);
          a.setAttribute('target', '_blank');
          a.setAttribute('rel', 'noopener noreferrer');
        } else {
          a.removeAttribute('href');
        }
      });

      doc.querySelectorAll('img').forEach((img) => {
        const src = img.getAttribute('src') ?? '';
        const url = resolveReadmeUrl(src, repo, path, true);
        if (url) {
          img.setAttribute('src', url);
          img.setAttribute('loading', 'lazy');
          img.setAttribute('referrerpolicy', 'no-referrer');
          img.setAttribute('role', 'button');
          img.setAttribute('tabindex', '0');
          img.setAttribute('aria-label', `Agrandir : ${img.getAttribute('alt') || 'image du README'}`);
        } else {
          img.remove();
        }
      });

      doc.querySelectorAll('video').forEach((video) => {
        const src = video.getAttribute('src');
        if (src) {
          const url = resolveReadmeUrl(src, repo, path, true);
          if (url) video.setAttribute('src', url);
          else video.removeAttribute('src');
        }
        const poster = video.getAttribute('poster');
        if (poster) {
          const url = resolveReadmeUrl(poster, repo, path, true);
          if (url) video.setAttribute('poster', url);
          else video.removeAttribute('poster');
        }
        video.querySelectorAll('source').forEach((source) => {
          const sourceUrl = source.getAttribute('src') ?? '';
          const url = resolveReadmeUrl(sourceUrl, repo, path, true);
          if (url) source.setAttribute('src', url);
          else source.remove();
        });
        video.setAttribute('controls', '');
        video.setAttribute('preload', 'metadata');
        video.setAttribute('playsinline', '');
        if (!video.getAttribute('src') && !video.querySelector('source[src]')) video.remove();
        else {
          const expandButton = doc.createElement('button');
          expandButton.type = 'button';
          expandButton.className = 'readme-media-expand';
          expandButton.dataset['previewVideo'] = 'true';
          expandButton.setAttribute('aria-label', 'Ouvrir la vidéo dans un aperçu agrandi');
          expandButton.textContent = 'Agrandir la vidéo';
          video.after(expandButton);
        }
      });

      doc.querySelectorAll('source').forEach((source) => {
        if (source.closest('video')) return;
        const srcset = source.getAttribute('srcset') ?? '';
        if (!srcset) return;
        const first = srcset.split(',')[0]?.trim().split(/\s+/)[0] ?? '';
        const url = resolveReadmeUrl(first, repo, path, true);
        if (url) {
          source.setAttribute('srcset', url);
        } else {
          source.remove();
        }
      });

      const finalHtml = purify.sanitize(doc.body.innerHTML, {
        ADD_TAGS: ['picture', 'source', 'video', 'button'],
        ADD_ATTR: [
          'target',
          'rel',
          'class',
          'type',
          'data-preview-video',
          'srcset',
          'media',
          'loading',
          'referrerpolicy',
          'controls',
          'preload',
          'playsinline',
          'role',
          'tabindex',
          'aria-label',
        ],
        FORBID_ATTR: ['autoplay'],
      });
      if (active) {
        setBaseHtml(finalHtml);
        setDisplayHtml(finalHtml);
      }
    });

    return () => {
      active = false;
    };
  }, [content, path, repo]);

  useEffect(() => {
    if (!baseHtml) return;
    if (lang === 'original') {
      setDisplayHtml(baseHtml);
      setTranslating(false);
      setTranslateError(null);
      setProgress(0);
      return;
    }

    const cached = cacheRef.current.get(lang);
    if (cached) {
      setDisplayHtml(cached);
      setTranslating(false);
      setTranslateError(null);
      setProgress(100);
      return;
    }

    const signal = { cancelled: false };
    setTranslating(true);
    setTranslateError(null);
    setProgress(8);

    void translateHtmlContent(baseHtml, lang, setProgress, signal)
      .then((result) => {
        if (signal.cancelled) return;
        cacheRef.current.set(lang, result);
        setDisplayHtml(result);
        setTranslating(false);
        toast.success(
          `Documentation traduite en ${TRANSLATION_LANGUAGES.find((l) => l.code === lang)?.label ?? lang}`,
        );
      })
      .catch(() => {
        if (signal.cancelled) return;
        setTranslating(false);
        setTranslateError('La traduction est momentanément indisponible. Réessayez.');
      });

    return () => {
      signal.cancelled = true;
    };
  }, [lang, baseHtml]);

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    el.querySelectorAll('pre').forEach((pre) => {
      const button = document.createElement('button');
      button.className = 'copy-code';
      button.textContent = 'Copier';
      button.setAttribute('aria-label', 'Copier ce code');
      button.onclick = () => {
        void navigator.clipboard
          .writeText(pre.querySelector('code')?.textContent ?? '')
          .then(() => toast.success('Code copié'))
          .catch(() => toast.error('Copie bloquée par le navigateur.'));
      };
      pre.append(button);
    });
    return () => {
      el.querySelectorAll('.copy-code').forEach((b) => b.remove());
    };
  }, [displayHtml]);

  return (
    <div className="readme-wrapper">
      {translatable && (
        <div className="readme-translate-bar">
          <label className="translate-label" htmlFor="readme-lang-select">
            <Languages size={15} />
            <span>Traduire</span>
          </label>
          <select
            id="readme-lang-select"
            className="translate-select"
            value={lang}
            disabled={translating}
            onChange={(e) => setLang(e.target.value)}
            aria-label="Choisir la langue de traduction de la documentation"
          >
            {TRANSLATION_LANGUAGES.map((item) => (
              <option key={item.code} value={item.code}>
                {item.label}
              </option>
            ))}
          </select>
          {lang !== 'original' && !translating && (
            <button
              type="button"
              className="translate-reset"
              onClick={() => setLang('original')}
              aria-label="Revenir au texte original"
            >
              <RotateCcw size={13} />
              <span>Original</span>
            </button>
          )}
        </div>
      )}

      {translating && (
        <div className="translate-progress">
          <ProgressBar
            value={progress}
            label={`Traduction en ${TRANSLATION_LANGUAGES.find((l) => l.code === lang)?.label ?? lang}…`}
          />
        </div>
      )}

      {translateError && (
        <div className="translate-error" role="alert">
          <span>{translateError}</span>
          <button type="button" onClick={() => setLang('original')}>
            Revenir à l’original
          </button>
        </div>
      )}

      <div
        className="readme"
        ref={root}
        dir={lang === 'ar' ? 'rtl' : 'ltr'}
        onClick={(event) => {
          const target = event.target;
          if (!(target instanceof Element)) return;
          const expandButton = target.closest<HTMLButtonElement>('button[data-preview-video]');
          if (expandButton) {
            const video = expandButton.previousElementSibling;
            if (video instanceof HTMLVideoElement) {
              const source = video.getAttribute('src') ?? video.querySelector('source')?.getAttribute('src') ?? '';
              setSelectedMedia({ src: source, alt: 'Aperçu vidéo du README', type: 'video' });
            }
            return;
          }
          const image = target.closest('img');
          if (!image || !root.current?.contains(image)) return;
          event.preventDefault();
          setSelectedMedia({
            src: image.getAttribute('src') ?? '',
            alt: image.getAttribute('alt') || 'Image du README',
            type: 'image',
          });
        }}
        onKeyDown={(event) => {
          if (event.key !== 'Enter' && event.key !== ' ') return;
          const target = event.target;
          if (!(target instanceof HTMLImageElement)) return;
          event.preventDefault();
          setSelectedMedia({
            src: target.getAttribute('src') ?? '',
            alt: target.getAttribute('alt') || 'Image du README',
            type: 'image',
          });
        }}
        dangerouslySetInnerHTML={{ __html: displayHtml }}
      />
      <Dialog open={Boolean(selectedMedia)} onOpenChange={(open) => !open && setSelectedMedia(null)}>
        <DialogContent className="media-lightbox">
          <DialogTitle>{selectedMedia?.alt ?? 'Aperçu du média'}</DialogTitle>
          {selectedMedia?.type === 'image' && <img src={selectedMedia.src} alt={selectedMedia.alt} />}
          {selectedMedia?.type === 'video' && (
            <video src={selectedMedia.src} controls playsInline preload="metadata" />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

export function getEmbedUrl(url: string): string | null {
  try {
    const u = new URL(url);
    if (u.hostname === 'youtu.be') {
      const id = u.pathname.replace('/', '');
      return id ? `https://www.youtube.com/embed/${encodeURIComponent(id)}` : null;
    }
    if (u.hostname.endsWith('youtube.com')) {
      const id = u.searchParams.get('v');
      return id ? `https://www.youtube.com/embed/${encodeURIComponent(id)}` : null;
    }
    if (u.hostname.endsWith('vimeo.com')) {
      const id = u.pathname.split('/').filter(Boolean).pop();
      return id && /^\d+$/.test(id) ? `https://player.vimeo.com/video/${id}` : null;
    }
    return null;
  } catch {
    return null;
  }
}

export function findDemos(content: string, repo: Repository) {
  const urls = content.match(/https?:\/\/[^\s<>"')\]]+/g) ?? [];
  const home = safeUrl(repo.homepage);
  return [
    ...new Set([
      ...(home ? [home] : []),
      ...urls
        .filter((u) => /\.(gif|mp4|webm)(\?|$)|youtu\.be\/|youtube\.com\/watch|vimeo\.com\//i.test(u))
        .map((u) => resolveReadmeUrl(u, repo, '', true))
        .filter((u): u is string => Boolean(u)),
    ]),
  ].slice(0, 16);
}
