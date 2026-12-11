'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Download, Film, Image as ImageIcon, LoaderCircle } from 'lucide-react';

const THEMES: Record<string, { background: string; first: string; second: string; foreground: string }> = {
  aurora: { background: '#071B34', first: '#169EC9', second: '#0F9F6E', foreground: '#FFFFFF' },
  mint: { background: '#E7F4F1', first: '#0F9F6E', second: '#169EC9', foreground: '#102B3A' },
  midnight: { background: '#10172B', first: '#496BC8', second: '#19A77B', foreground: '#FFFFFF' },
  warm: { background: '#251A2D', first: '#F28D62', second: '#C6DA34', foreground: '#FFFFFF' },
};

export type SocialSlide = { imageUrl?: string; title?: string; description?: string };
export type SocialTransition = 'slide' | 'cube' | 'grid' | 'pixel' | 'fade' | 'zoom';
const TRANSITION_LABELS: Record<SocialTransition, string> = {
  slide: 'Glissement', cube: 'Cube', grid: 'Grille', pixel: 'Pixel', fade: 'Fondu', zoom: 'Zoom',
};

export default function SocialAnimatedCanvas({
  width, height, title, description, theme = 'aurora', seconds = 6, slides = [], transition = 'slide', onVideoReady,
}: {
  width: number;
  height: number;
  title: string;
  description: string;
  theme?: string;
  seconds?: number;
  slides?: SocialSlide[];
  transition?: SocialTransition;
  onVideoReady?: (file: File) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const posterRef = useRef<() => void>(() => undefined);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState('');
  const palette = THEMES[theme] || THEMES.aurora;
  const frames = useMemo<SocialSlide[]>(() => slides.length ? slides.slice(0, 12) : [{ title, description }], [slides, title, description]);
  const frameKey = frames.map((slide) => slide.imageUrl || '').join('|');

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.width = width;
    canvas.height = height;
    const images = frames.map((slide) => {
      if (!slide.imageUrl || typeof Image === 'undefined') return null;
      const image = new Image();
      image.crossOrigin = 'anonymous';
      image.src = slide.imageUrl;
      return image;
    });
    const frameCanvases = [document.createElement('canvas'), document.createElement('canvas')];
    frameCanvases.forEach((item) => { item.width = width; item.height = height; });
    const contexts = frameCanvases.map((item) => item.getContext('2d'));
    const context = canvas.getContext('2d');
    if (!context || contexts.some((item) => !item)) return;
    const offscreen = contexts as CanvasRenderingContext2D[];
    const w = width;
    const h = height;
    const short = Math.min(w, h);
    const maxTextLines = (ctx: CanvasRenderingContext2D, text: string, maxWidth: number, font: string, maxLines: number) => {
      ctx.font = font;
      const words = text.trim().split(/\s+/).filter(Boolean);
      const rows: string[] = [];
      let row = '';
      for (const word of words) {
        const test = row ? `${row} ${word}` : word;
        if (row && ctx.measureText(test).width > maxWidth) {
          rows.push(row);
          row = word;
          if (rows.length >= maxLines) break;
        } else row = test;
      }
      if (row && rows.length < maxLines) rows.push(row);
      return rows;
    };
    const drawFrame = (ctx: CanvasRenderingContext2D, index: number, time: number) => {
      const frame = frames[index] || frames[0];
      const gradient = ctx.createLinearGradient(0, 0, w, h);
      gradient.addColorStop(0, palette.background);
      gradient.addColorStop(1, '#0B3447');
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, w, h);
      const image = images[index];
      if (image?.complete && image.naturalWidth > 0) {
        const scale = Math.max(w / image.naturalWidth, h / image.naturalHeight);
        const imageW = image.naturalWidth * scale;
        const imageH = image.naturalHeight * scale;
        ctx.globalAlpha = 0.72;
        ctx.drawImage(image, (w - imageW) / 2, (h - imageH) / 2, imageW, imageH);
        ctx.globalAlpha = 1;
        const shade = ctx.createLinearGradient(0, h * 0.24, 0, h);
        shade.addColorStop(0, 'rgba(4,16,30,0.12)');
        shade.addColorStop(1, 'rgba(4,16,30,0.86)');
        ctx.fillStyle = shade;
        ctx.fillRect(0, 0, w, h);
      }
      const orb = (x: number, y: number, radius: number, color: string, alpha: number) => {
        const glow = ctx.createRadialGradient(x, y, 0, x, y, radius);
        glow.addColorStop(0, `${color}${Math.round(alpha * 255).toString(16).padStart(2, '0')}`);
        glow.addColorStop(1, `${color}00`);
        ctx.fillStyle = glow;
        ctx.beginPath(); ctx.arc(x, y, radius, 0, Math.PI * 2); ctx.fill();
      };
      orb(w * (0.18 + Math.sin(time * 0.55) * 0.08), h * 0.2, short * 0.48, palette.first, image?.complete && image.naturalWidth ? 0.16 : 0.56);
      orb(w * (0.82 + Math.cos(time * 0.37) * 0.07), h * 0.76, short * 0.55, palette.second, image?.complete && image.naturalWidth ? 0.12 : 0.42);
      const pad = Math.round(short * 0.085);
      const panelY = h * 0.43;
      const panelH = h * 0.45;
      const panelW = w - pad * 2;
      ctx.beginPath(); ctx.roundRect(pad, panelY, panelW, panelH, Math.max(22, short * 0.045));
      ctx.fillStyle = 'rgba(4,16,30,0.55)'; ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.4)'; ctx.lineWidth = Math.max(1, short * 0.002); ctx.stroke();
      const titleText = String(frame.title || title || 'Votre actualité');
      const bodyText = String(frame.description || description || 'Votre message adapté à chaque réseau social.');
      const titleSize = Math.max(28, Math.round(short * 0.078));
      const bodySize = Math.max(16, Math.round(titleSize * 0.38));
      const x = pad + panelW * 0.09;
      const maxW = panelW * 0.82;
      const titleRows = maxTextLines(ctx, titleText, maxW, `800 ${titleSize}px Inter, Arial, sans-serif`, h > w ? 3 : 2);
      const bodyRows = maxTextLines(ctx, bodyText, maxW, `400 ${bodySize}px Inter, Arial, sans-serif`, 3);
      ctx.fillStyle = palette.foreground; ctx.textBaseline = 'top'; ctx.textAlign = 'left';
      ctx.font = `800 ${titleSize}px Inter, Arial, sans-serif`;
      titleRows.forEach((line, lineIndex) => ctx.fillText(line, x, panelY + panelH * 0.16 + lineIndex * titleSize * 1.16, maxW));
      ctx.globalAlpha = 0.86; ctx.font = `400 ${bodySize}px Inter, Arial, sans-serif`;
      bodyRows.forEach((line, lineIndex) => ctx.fillText(line, x, panelY + panelH * 0.16 + titleRows.length * titleSize * 1.2 + bodySize * 0.7 + lineIndex * bodySize * 1.35, maxW));
      ctx.globalAlpha = 1;
      ctx.fillStyle = palette.first; ctx.beginPath(); ctx.arc(w - pad * 1.25, h * 0.16, short * 0.028, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = palette.second; ctx.beginPath(); ctx.arc(w - pad * 2.3, h * 0.16, short * 0.012, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.78)';
      const dotGap = short * 0.025;
      const dotStart = w / 2 - ((frames.length - 1) * dotGap) / 2;
      frames.forEach((_, dotIndex) => {
        ctx.beginPath(); ctx.arc(dotStart + dotIndex * dotGap, h - pad * 0.42, short * (dotIndex === index ? 0.009 : 0.005), 0, Math.PI * 2); ctx.fill();
      });
    };
    const drawAt = (elapsedSeconds: number) => {
      const count = frames.length;
      const perSlide = Math.max(1.2, seconds / count);
      const phase = Math.max(0, elapsedSeconds) % (perSlide * count);
      const active = Math.floor(phase / perSlide) % count;
      const next = (active + 1) % count;
      const local = phase % perSlide;
      const windowSize = Math.min(0.9, perSlide * 0.36);
      const progress = local > perSlide - windowSize ? Math.min(1, (local - (perSlide - windowSize)) / windowSize) : 0;
      drawFrame(offscreen[0], active, elapsedSeconds);
      if (!progress || count === 1) {
        context.clearRect(0, 0, w, h); context.drawImage(frameCanvases[0], 0, 0); return;
      }
      drawFrame(offscreen[1], next, elapsedSeconds);
      context.clearRect(0, 0, w, h);
      if (transition === 'slide') {
        context.drawImage(frameCanvases[0], -progress * w, 0);
        context.drawImage(frameCanvases[1], (1 - progress) * w, 0);
      } else if (transition === 'cube') {
        context.save(); context.globalAlpha = 1 - progress; context.translate(w / 2, h / 2); context.scale(Math.max(0.02, 1 - progress), 1); context.translate(-w / 2, -h / 2); context.drawImage(frameCanvases[0], 0, 0); context.restore();
        context.save(); context.globalAlpha = progress; context.translate(w / 2, h / 2); context.scale(Math.max(0.02, progress), 1); context.translate(-w / 2, -h / 2); context.drawImage(frameCanvases[1], 0, 0); context.restore();
      } else if (transition === 'zoom') {
        context.save(); context.globalAlpha = 1 - progress; context.translate(w / 2, h / 2); context.scale(1 + progress * 0.08, 1 + progress * 0.08); context.drawImage(frameCanvases[0], -w / 2, -h / 2); context.restore();
        context.save(); context.globalAlpha = progress; context.translate(w / 2, h / 2); context.scale(0.92 + progress * 0.08, 0.92 + progress * 0.08); context.drawImage(frameCanvases[1], -w / 2, -h / 2); context.restore();
      } else if (transition === 'grid' || transition === 'pixel') {
        context.drawImage(frameCanvases[0], 0, 0);
        const cols = transition === 'grid' ? 8 : 24;
        const rows = transition === 'grid' ? 5 : 14;
        const cellW = w / cols; const cellH = h / rows;
        const countCells = Math.ceil(cols * rows * progress);
        for (let cell = 0; cell < countCells; cell += 1) {
          const index = (cell * 37) % (cols * rows);
          const x = (index % cols) * cellW; const y = Math.floor(index / cols) * cellH;
          context.drawImage(frameCanvases[1], x, y, cellW, cellH, x, y, cellW, cellH);
        }
      } else {
        context.drawImage(frameCanvases[0], 0, 0);
        context.save(); context.globalAlpha = progress; context.drawImage(frameCanvases[1], 0, 0); context.restore();
      }
    };
    posterRef.current = () => drawAt(0);
    const start = performance.now();
    let animation = 0;
    const render = (now: number) => { drawAt((now - start) / 1000); animation = requestAnimationFrame(render); };
    animation = requestAnimationFrame(render);
    return () => { cancelAnimationFrame(animation); posterRef.current = () => undefined; };
  }, [width, height, frames, frameKey, palette, seconds, transition, title, description]);

  const exportPoster = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    setError(''); posterRef.current();
    try {
      canvas.toBlob((blob) => {
        if (!blob) { setError('Impossible de créer le PNG; vérifiez que les images autorisent le rendu inter-origine.'); return; }
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement('a'); anchor.href = url; anchor.download = `sari-social-diaporama-${Date.now()}.png`; anchor.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      }, 'image/png');
    } catch { setError('Image non exportable: son serveur doit autoriser l’accès inter-origine pour le rendu Canvas.'); }
  }, []);

  const exportAnimation = useCallback(async () => {
    const canvas = canvasRef.current;
    if (!canvas || !('MediaRecorder' in window) || !canvas.captureStream) {
      setError('L’export vidéo WebM n’est pas pris en charge par ce navigateur.'); return;
    }
    setError(''); setExporting(true);
    let stream: MediaStream;
    try { stream = canvas.captureStream(30); }
    catch { setExporting(false); setError('Les images du diaporama empêchent la capture vidéo; utilisez des médias autorisés pour le rendu Canvas.'); return; }
    const mimeType = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].find((type) => MediaRecorder.isTypeSupported(type));
    if (!mimeType) { stream.getTracks().forEach((track) => track.stop()); setExporting(false); setError('Aucun encodeur WebM disponible dans ce navigateur.'); return; }
    const chunks: BlobPart[] = [];
    const recorder = new MediaRecorder(stream, { mimeType });
    recorder.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data); };
    recorder.onerror = () => { stream.getTracks().forEach((track) => track.stop()); setExporting(false); setError('Échec de l’enregistrement du canvas.'); };
    recorder.onstop = () => {
      stream.getTracks().forEach((track) => track.stop());
      const file = new File(chunks, `sari-social-diaporama-${Date.now()}.webm`, { type: mimeType });
      const url = URL.createObjectURL(file); const anchor = document.createElement('a'); anchor.href = url; anchor.download = file.name; anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      onVideoReady?.(file);
      setExporting(false);
    };
    recorder.start();
    window.setTimeout(() => { if (recorder.state === 'recording') recorder.stop(); }, Math.max(3, Math.min(30, seconds)) * 1000);
  }, [seconds, onVideoReady]);

  return (
    <div className="space-y-2">
      <canvas ref={canvasRef} className="block w-full rounded-xl border border-[var(--ad-line)]" style={{ aspectRatio: `${width} / ${height}` }} aria-label={`Aperçu diaporama animé · transition ${TRANSITION_LABELS[transition]}`} />
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="ad-btn ad-btn-ghost" onClick={exportPoster}><ImageIcon className="h-4 w-4" /><Download className="h-4 w-4" /> PNG</button>
        <button type="button" className="ad-btn ad-btn-ghost" onClick={() => void exportAnimation()} disabled={exporting}>
          {exporting ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <><Film className="h-4 w-4" /><Download className="h-4 w-4" /> WebM · {seconds} s</>}
          {exporting && 'Enregistrement…'}
        </button>
        <span className="text-xs opacity-70">{frames.length} diapo(s) · transition {TRANSITION_LABELS[transition]}. Vidéo WebM générée dans le navigateur.</span>
      </div>
      {error && <p className="text-xs text-red-600" role="alert">{error}</p>}
    </div>
  );
}
