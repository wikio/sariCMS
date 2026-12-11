'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Download, Film, LoaderCircle } from 'lucide-react';

const THEMES: Record<string, { background: string; first: string; second: string; foreground: string }> = {
  aurora: { background: '#071B34', first: '#169EC9', second: '#0F9F6E', foreground: '#FFFFFF' },
  mint: { background: '#E7F4F1', first: '#0F9F6E', second: '#169EC9', foreground: '#102B3A' },
  midnight: { background: '#10172B', first: '#496BC8', second: '#19A77B', foreground: '#FFFFFF' },
  warm: { background: '#251A2D', first: '#F28D62', second: '#C6DA34', foreground: '#FFFFFF' },
};

export default function SocialAnimatedCanvas({
  width,
  height,
  title,
  description,
  theme = 'aurora',
  seconds = 6,
}: {
  width: number;
  height: number;
  title: string;
  description: string;
  theme?: string;
  seconds?: number;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState('');
  const palette = THEMES[theme] || THEMES.aurora;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) return;
    let frame = 0;
    let animation = 0;
    const w = canvas.width;
    const h = canvas.height;
    const short = Math.min(w, h);
    const titleSize = Math.max(28, Math.round(short * 0.085));
    const lines = (text: string, maxWidth: number, font: string, maxLines: number) => {
      context.font = font;
      const words = text.trim().split(/\s+/).filter(Boolean);
      const rows: string[] = [];
      let row = '';
      for (const word of words) {
        const test = row ? `${row} ${word}` : word;
        if (row && context.measureText(test).width > maxWidth) {
          rows.push(row);
          row = word;
          if (rows.length >= maxLines) break;
        } else row = test;
      }
      if (row && rows.length < maxLines) rows.push(row);
      return rows;
    };
    const render = (now: number) => {
      frame = now / 1000;
      context.clearRect(0, 0, w, h);
      const base = context.createLinearGradient(0, 0, w, h);
      base.addColorStop(0, palette.background);
      base.addColorStop(1, '#0B3447');
      context.fillStyle = base;
      context.fillRect(0, 0, w, h);

      const orb = (x: number, y: number, radius: number, color: string, alpha: number) => {
        const glow = context.createRadialGradient(x, y, 0, x, y, radius);
        glow.addColorStop(0, `${color}${Math.round(alpha * 255).toString(16).padStart(2, '0')}`);
        glow.addColorStop(1, `${color}00`);
        context.fillStyle = glow;
        context.beginPath();
        context.arc(x, y, radius, 0, Math.PI * 2);
        context.fill();
      };
      orb(w * (0.18 + Math.sin(frame * 0.55) * 0.08), h * (0.2 + Math.cos(frame * 0.45) * 0.06), short * 0.48, palette.first, 0.64);
      orb(w * (0.82 + Math.cos(frame * 0.37) * 0.07), h * (0.76 + Math.sin(frame * 0.5) * 0.08), short * 0.55, palette.second, 0.5);

      context.save();
      context.globalAlpha = 0.15;
      context.strokeStyle = palette.foreground;
      context.lineWidth = Math.max(1, short * 0.0012);
      const gridStep = Math.max(36, Math.round(short * 0.075));
      context.beginPath();
      for (let x = 0; x < w; x += gridStep) { context.moveTo(x, 0); context.lineTo(x, h); }
      for (let y = 0; y < h; y += gridStep) { context.moveTo(0, y); context.lineTo(w, y); }
      context.stroke();
      context.restore();

      const pad = Math.round(short * 0.085);
      const panelX = pad;
      const panelY = h * 0.39;
      const panelW = w - pad * 2;
      const panelH = h * 0.48;
      const radius = Math.max(22, short * 0.045);
      context.save();
      context.beginPath();
      context.roundRect(panelX, panelY, panelW, panelH, radius);
      context.fillStyle = 'rgba(255,255,255,0.13)';
      context.fill();
      context.strokeStyle = 'rgba(255,255,255,0.45)';
      context.lineWidth = Math.max(1, short * 0.002);
      context.stroke();
      context.restore();

      const titleRows = lines(title || 'Votre actualité', panelW * 0.82, `800 ${titleSize}px Inter, Arial, sans-serif`, h > w ? 3 : 2);
      const bodySize = Math.max(16, Math.round(titleSize * 0.38));
      const bodyRows = lines(description || 'Votre message adapté à chaque réseau social.', panelW * 0.82, `400 ${bodySize}px Inter, Arial, sans-serif`, 3);
      const textX = panelX + panelW * 0.09;
      const titleY = panelY + panelH * 0.2;
      context.fillStyle = palette.foreground;
      context.textBaseline = 'top';
      context.textAlign = 'left';
      context.font = `800 ${titleSize}px Inter, Arial, sans-serif`;
      titleRows.forEach((line, index) => context.fillText(line, textX, titleY + index * titleSize * 1.16, panelW * 0.82));
      context.globalAlpha = 0.82;
      context.font = `400 ${bodySize}px Inter, Arial, sans-serif`;
      bodyRows.forEach((line, index) => context.fillText(line, textX, titleY + titleRows.length * titleSize * 1.2 + bodySize * 0.7 + index * bodySize * 1.35, panelW * 0.82));
      context.globalAlpha = 1;

      context.fillStyle = palette.first;
      context.beginPath();
      context.arc(w - pad * 1.25, h * 0.16 + Math.sin(frame * 1.1) * short * 0.012, short * 0.028, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = palette.second;
      context.beginPath();
      context.arc(w - pad * 2.3, h * 0.16 + Math.cos(frame * 0.8) * short * 0.012, short * 0.012, 0, Math.PI * 2);
      context.fill();
      animation = requestAnimationFrame(render);
    };
    animation = requestAnimationFrame(render);
    return () => cancelAnimationFrame(animation);
  }, [width, height, title, description, palette]);

  const exportAnimation = useCallback(async () => {
    const canvas = canvasRef.current;
    if (!canvas || !('MediaRecorder' in window) || !canvas.captureStream) {
      setError('L’export vidéo WebM n’est pas pris en charge par ce navigateur.');
      return;
    }
    setError('');
    setExporting(true);
    const stream = canvas.captureStream(30);
    const mimeType = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].find((type) => MediaRecorder.isTypeSupported(type));
    if (!mimeType) {
      stream.getTracks().forEach((track) => track.stop());
      setExporting(false);
      setError('Aucun encodeur WebM disponible dans ce navigateur.');
      return;
    }
    const chunks: BlobPart[] = [];
    const recorder = new MediaRecorder(stream, { mimeType });
    recorder.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data); };
    recorder.onerror = () => {
      stream.getTracks().forEach((track) => track.stop());
      setExporting(false);
      setError('Échec de l’enregistrement du canvas.');
    };
    recorder.onstop = () => {
      stream.getTracks().forEach((track) => track.stop());
      const file = new Blob(chunks, { type: mimeType });
      const url = URL.createObjectURL(file);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `sari-social-${Date.now()}.webm`;
      anchor.click();
      URL.revokeObjectURL(url);
      setExporting(false);
    };
    recorder.start();
    window.setTimeout(() => { if (recorder.state === 'recording') recorder.stop(); }, Math.max(3, Math.min(12, seconds)) * 1000);
  }, [seconds]);

  return (
    <div className="space-y-2">
      <canvas ref={canvasRef} className="block w-full rounded-xl border border-[var(--ad-line)]" style={{ aspectRatio: `${width} / ${height}` }} aria-label="Aperçu du canvas social animé" />
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="ad-btn ad-btn-ghost" onClick={() => void exportAnimation()} disabled={exporting}>
          {exporting ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Film className="h-4 w-4" />}
          {exporting ? 'Enregistrement…' : <><Download className="h-4 w-4" /> Exporter WebM · {seconds} s</>}
        </button>
        <span className="text-xs opacity-70">Le fichier vidéo peut être joint manuellement aux plateformes qui acceptent la vidéo.</span>
      </div>
      {error && <p className="text-xs text-red-600" role="alert">{error}</p>}
    </div>
  );
}
