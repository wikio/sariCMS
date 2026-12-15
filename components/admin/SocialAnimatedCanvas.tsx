'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Download, Film, Image as ImageIcon, LoaderCircle } from 'lucide-react';
import type { SocialVisualLayout } from '@/lib/social-publishing';
import type { CanvasMotionEffect, CanvasMotionSpec } from '@/lib/canvas/types';

const THEMES: Record<string, { background: string; first: string; second: string; foreground: string }> = {
  aurora: { background: '#071B34', first: '#169EC9', second: '#0F9F6E', foreground: '#FFFFFF' },
  mint: { background: '#E7F4F1', first: '#0F9F6E', second: '#169EC9', foreground: '#102B3A' },
  midnight: { background: '#10172B', first: '#496BC8', second: '#19A77B', foreground: '#FFFFFF' },
  warm: { background: '#251A2D', first: '#F28D62', second: '#C6DA34', foreground: '#FFFFFF' },
};

export type SocialSlide = { imageUrl?: string; title?: string; description?: string; topic?: string; date?: string; location?: string };
export type SocialTransition = 'slide' | 'cube' | 'grid' | 'pixel' | 'fade' | 'zoom' | 'wipe' | 'flip' | 'rotate' | 'blur' | 'diagonal' | 'bars';
export type SocialTextEffect = 'fade' | 'rise' | 'zoom' | 'blur' | 'typewriter' | 'drop';
type CanvasLayer = {
  type?: string; left?: number; top?: number; width?: number; height?: number; scaleX?: number; scaleY?: number;
  angle?: number; opacity?: number; visible?: boolean; fill?: unknown; stroke?: unknown; strokeWidth?: number;
  rx?: number; ry?: number; text?: string; fontSize?: number; fontFamily?: string; fontWeight?: string | number;
  textAlign?: string; lineHeight?: number; slotId?: string; src?: string; fit?: string; points?: { x: number; y: number }[];
  sariMotion?: CanvasMotionSpec;
};
type CanvasDocument = { objects?: CanvasLayer[]; width?: number; height?: number; backgroundColor?: string; sariStudio?: { width?: number; height?: number; background?: { mode?: string; color?: string; src?: string; fit?: string; opacity?: number; gradient?: { type?: string; angle?: number; radialX?: number; radialY?: number; radialR?: number; stops?: { offset: number; color: string }[] } } } };

const TRANSITION_LABELS: Record<SocialTransition, string> = {
  slide: 'Glissement', cube: 'Cube', grid: 'Grille', pixel: 'Pixel', fade: 'Fondu', zoom: 'Zoom',
  wipe: 'Balayage', flip: 'Retournement 3D', rotate: 'Rotation', blur: 'Flou dynamique', diagonal: 'Diagonale', bars: 'Volets',
};

export default function SocialAnimatedCanvas({
  width, height, title, description, theme = 'aurora', seconds = 6, slides = [], transition = 'slide',
  titleEffect = 'rise', descriptionEffect = 'fade', exitEffect = 'fade', template = 'glass-article-simple', visualLayout,
  gradientStart, gradientMiddle, gradientEnd, audioUrl, effectUrl, audioLoop = true, audioVolume = 0.65,
  effectVolume = 0.8, outputFormat = 'webm', randomTransitions = false, randomAmbiance = false, transitionDelay = 3, transitionDuration = 0.8, randomSeed = 0, canvasTemplateId, onVideoReady,
}: {
  width: number;
  height: number;
  title: string;
  description: string;
  theme?: string;
  seconds?: number;
  slides?: SocialSlide[];
  transition?: SocialTransition;
  titleEffect?: SocialTextEffect;
  descriptionEffect?: SocialTextEffect;
  exitEffect?: SocialTextEffect;
  template?: string;
  visualLayout?: SocialVisualLayout;
  gradientStart?: string;
  gradientMiddle?: string;
  gradientEnd?: string;
  audioUrl?: string;
  effectUrl?: string;
  audioLoop?: boolean;
  audioVolume?: number;
  effectVolume?: number;
  outputFormat?: 'webm' | 'mp4';
  randomTransitions?: boolean;
  randomAmbiance?: boolean;
  transitionDelay?: number;
  transitionDuration?: number;
  randomSeed?: number;
  canvasTemplateId?: string;
  onVideoReady?: (file: File) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const posterRef = useRef<() => void>(() => undefined);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState('');
  const [loadedCanvasTemplate, setLoadedCanvasTemplate] = useState<{ id: string; document: CanvasDocument } | null>(null);
  const canvasDocument = loadedCanvasTemplate && loadedCanvasTemplate.id === canvasTemplateId ? loadedCanvasTemplate.document : null;
  const palette = THEMES[theme] || THEMES.aurora;
  const frames = useMemo<SocialSlide[]>(() => slides.length ? slides.slice(0, 12) : [{ title, description }], [slides, title, description]);
  const frameKey = frames.map((slide) => `${slide.imageUrl || ''}|${slide.title || ''}`).join('|');
  const frameTransitions = useMemo(() => frames.map((slide, index) => {
    if (!randomTransitions) return transition;
    const key = `${randomSeed}|${slide.imageUrl || ''}|${slide.title || ''}|${index}`;
    const hash = [...key].reduce((value, character) => (value * 31 + character.charCodeAt(0)) >>> 0, 7);
    return Object.keys(TRANSITION_LABELS)[hash % Object.keys(TRANSITION_LABELS).length] as SocialTransition;
  }), [frames, randomTransitions, transition, randomSeed]);
  const frameThemes = useMemo(() => frames.map((slide, index) => {
    if (!randomAmbiance) return theme;
    const keys = Object.keys(THEMES);
    const key = `${randomSeed}|${slide.imageUrl || ''}|${slide.title || ''}|${index}|ambiance`;
    const hash = [...key].reduce((value, character) => (value * 33 + character.charCodeAt(0)) >>> 0, 11);
    return keys[hash % keys.length];
  }), [frames, randomAmbiance, theme, randomSeed]);

  useEffect(() => {
    if (!canvasTemplateId || !/^[a-z0-9][a-z0-9-]{1,63}$/.test(canvasTemplateId)) return;
    let active = true;
    void fetch(`/canvas/templates/${encodeURIComponent(canvasTemplateId)}.json`, { cache: 'no-store' })
      .then((response) => response.ok ? response.json() : null)
      .then((document: CanvasDocument | null) => {
        if (active && document && Array.isArray(document.objects)) setLoadedCanvasTemplate({ id: canvasTemplateId, document });
      })
      .catch(() => undefined);
    return () => { active = false; };
  }, [canvasTemplateId]);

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
    const drawText = (ctx: CanvasRenderingContext2D, rows: string[], x: number, y: number, font: string, lineHeight: number, maxWidth: number, color: string, effect: SocialTextEffect, progress: number, align: 'start' | 'center' | 'end' = 'start') => {
      const entering = Math.min(1, Math.max(0, progress / 0.22));
      const exiting = Math.min(1, Math.max(0, (progress - 0.8) / 0.2));
      const activeEffect = exiting > 0 ? exitEffect : effect;
      const amount = exiting > 0 ? 1 - exiting : entering;
      const eased = amount * amount * (3 - 2 * amount);
      ctx.save();
      ctx.globalAlpha *= eased;
      if (activeEffect === 'rise') ctx.translate(0, (1 - eased) * short * 0.07);
      if (activeEffect === 'drop') ctx.translate(0, -(1 - eased) * short * 0.07);
      if (activeEffect === 'zoom') { ctx.translate(x, y); ctx.scale(0.82 + eased * 0.18, 0.82 + eased * 0.18); ctx.translate(-x, -y); }
      if (activeEffect === 'blur') ctx.filter = `blur(${(1 - eased) * short * 0.018}px)`;
      ctx.fillStyle = color; ctx.font = font; ctx.textBaseline = 'top'; ctx.textAlign = align === 'center' ? 'center' : align === 'end' ? 'right' : 'left';
      const textX = align === 'center' ? x + maxWidth / 2 : align === 'end' ? x + maxWidth : x;
      let remaining = activeEffect === 'typewriter' ? Math.ceil(rows.join(' ').length * eased) : Infinity;
      for (let rowIndex = 0; rowIndex < rows.length; rowIndex += 1) {
        let row = rows[rowIndex];
        if (activeEffect === 'typewriter') {
          if (remaining <= 0) break;
          row = row.slice(0, remaining); remaining -= row.length;
        }
        ctx.fillText(row, textX, y + rowIndex * lineHeight, maxWidth);
      }
      ctx.restore();
    };
    const imageCache = new Map<string, HTMLImageElement>();
    const getCanvasImage = (source: string) => {
      if (!source || typeof Image === 'undefined') return null;
      if (!/^\/(?:uploads|canvas)\/[A-Za-z0-9._/-]{1,400}$/.test(source) || source.split('/').some((part) => part === '.' || part === '..')) return null;
      const cached = imageCache.get(source);
      if (cached) return cached;
      const image = new Image();
      image.crossOrigin = 'anonymous';
      image.src = source;
      imageCache.set(source, image);
      return image;
    };
    const clampMotion = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
    const drawCanvasTemplate = (ctx: CanvasRenderingContext2D, frameIndex: number, frame: SocialSlide, progress: number, framePalette: typeof palette) => {
      const doc = canvasDocument;
      if (!doc || !Array.isArray(doc.objects) || doc.objects.length > 500) return false;
      const studio = doc.sariStudio || {};
      const sourceWidth = Math.max(1, Number(doc.width) || Number(studio.width) || w);
      const sourceHeight = Math.max(1, Number(doc.height) || Number(studio.height) || h);
      const scaleX = w / sourceWidth;
      const scaleY = h / sourceHeight;
      const background = studio.background;
      ctx.save();
      ctx.clearRect(0, 0, w, h);
      ctx.scale(scaleX, scaleY);
      if (typeof doc.backgroundColor === 'string') {
        ctx.fillStyle = doc.backgroundColor;
        ctx.fillRect(0, 0, sourceWidth, sourceHeight);
      } else if (background?.mode === 'solid' && background.color) {
        ctx.fillStyle = background.color;
        ctx.fillRect(0, 0, sourceWidth, sourceHeight);
      } else if (background?.mode === 'gradient' && background.gradient?.stops?.length) {
        const angle = ((Number(background.gradient.angle) || 0) - 90) * Math.PI / 180;
        const half = Math.hypot(sourceWidth, sourceHeight) / 2;
        const gradient = ctx.createLinearGradient(sourceWidth / 2 - Math.cos(angle) * half, sourceHeight / 2 - Math.sin(angle) * half, sourceWidth / 2 + Math.cos(angle) * half, sourceHeight / 2 + Math.sin(angle) * half);
        background.gradient.stops.slice(0, 12).forEach((stop) => { try { gradient.addColorStop(clampMotion(Number(stop.offset) / 100, 0, 1), stop.color); } catch { /* Ignore invalid stop. */ } });
        ctx.fillStyle = gradient;
        ctx.fillRect(0, 0, sourceWidth, sourceHeight);
      } else if (background?.mode === 'image' && background.src) {
        const image = getCanvasImage(background.src);
        if (image?.complete && image.naturalWidth > 0) {
          ctx.globalAlpha = clampMotion(Number(background.opacity ?? 1), 0, 1);
          if (background.fit === 'contain') {
            const ratio = Math.min(sourceWidth / image.naturalWidth, sourceHeight / image.naturalHeight);
            const drawWidth = image.naturalWidth * ratio;
            const drawHeight = image.naturalHeight * ratio;
            ctx.drawImage(image, (sourceWidth - drawWidth) / 2, (sourceHeight - drawHeight) / 2, drawWidth, drawHeight);
          } else if (background.fit === 'stretch') ctx.drawImage(image, 0, 0, sourceWidth, sourceHeight);
          else {
            const ratio = Math.max(sourceWidth / image.naturalWidth, sourceHeight / image.naturalHeight);
            const drawWidth = image.naturalWidth * ratio;
            const drawHeight = image.naturalHeight * ratio;
            ctx.drawImage(image, (sourceWidth - drawWidth) / 2, (sourceHeight - drawHeight) / 2, drawWidth, drawHeight);
          }
        }
      } else {
        ctx.fillStyle = framePalette.background;
        ctx.fillRect(0, 0, sourceWidth, sourceHeight);
      }
      const cycleMs = (Math.max(0.5, transitionDelay) + Math.max(0.2, transitionDuration)) * 1000;
      const slideTime = clampMotion(progress, 0, 1) * cycleMs;
      const dynamic = (slotId: string) => ({
        title: frame.title || title,
        summary: frame.description || description,
        topic: frame.topic || '',
        date: frame.date || '',
        location: frame.location || '',
        brand: 'SARI',
        primary: framePalette.first,
        secondary: framePalette.second,
        accent: framePalette.second,
        foreground: framePalette.foreground,
        background: framePalette.background,
      } as Record<string, string>)[slotId];
      doc.objects.forEach((object) => {
        if (!object || object.visible === false) return;
        const type = String(object.type || '').toLowerCase();
        const left = Number(object.left) || 0;
        const top = Number(object.top) || 0;
        const objectWidth = clampMotion(Number(object.width) || 0, 0, 10000);
        const objectHeight = clampMotion(Number(object.height) || 0, 0, 10000);
        if ((!objectWidth || !objectHeight) && type !== 'line') return;
        const baseScaleX = clampMotion(Number(object.scaleX) || 1, 0.01, 20);
        const baseScaleY = clampMotion(Number(object.scaleY) || 1, 0.01, 20);
        const motion: CanvasMotionSpec = object.sariMotion || { enter: 'none', exit: 'none', delay: 0, duration: 600, easing: 'ease-out' };
        const motionDuration = clampMotion(Number(motion.duration) || 600, 100, Math.min(10000, cycleMs));
        const motionDelay = clampMotion(Number(motion.delay) || 0, 0, Math.max(0, cycleMs - motionDuration));
        const enterProgress = motion.enter === 'none' ? 1 : clampMotion((slideTime - motionDelay) / motionDuration, 0, 1);
        const exitStart = Math.max(0, cycleMs - motionDuration);
        const exiting = motion.exit !== 'none' && slideTime >= exitStart;
        const effect: CanvasMotionEffect = exiting ? motion.exit : motion.enter;
        let amount = exiting ? clampMotion((cycleMs - slideTime) / motionDuration, 0, 1) : enterProgress;
        if (motion.easing === 'ease-in') amount *= amount;
        else if (motion.easing === 'ease-out') amount = 1 - (1 - amount) * (1 - amount);
        else if (motion.easing === 'ease-in-out') amount = amount < 0.5 ? 2 * amount * amount : 1 - Math.pow(-2 * amount + 2, 2) / 2;
        let translateX = 0;
        let translateY = 0;
        let animatedScale = 1;
        let rotation = 0;
        let alpha = clampMotion(Number(object.opacity ?? 1), 0, 1);
        if (effect === 'fade') alpha *= amount;
        if (effect === 'rise') translateY = (exiting ? -1 : 1) * (1 - amount) * sourceHeight * 0.08;
        if (effect === 'drop') translateY = (exiting ? 1 : -1) * (1 - amount) * sourceHeight * 0.08;
        if (effect === 'slide-left') translateX = (exiting ? -1 : 1) * (1 - amount) * sourceWidth * 0.16;
        if (effect === 'slide-right') translateX = (exiting ? 1 : -1) * (1 - amount) * sourceWidth * 0.16;
        if (effect === 'zoom') animatedScale = 0.72 + amount * 0.28;
        if (effect === 'rotate') rotation = (exiting ? 1 : -1) * (1 - amount) * 0.4;
        ctx.save();
        ctx.globalAlpha = alpha;
        if (effect === 'blur') ctx.filter = `blur(${(1 - amount) * Math.min(sourceWidth, sourceHeight) * 0.02}px)`;
        ctx.translate(left + objectWidth * baseScaleX / 2 + translateX, top + objectHeight * baseScaleY / 2 + translateY);
        ctx.rotate(((Number(object.angle) || 0) * Math.PI / 180) + rotation);
        ctx.scale(baseScaleX * animatedScale, baseScaleY * animatedScale);
        const x = -objectWidth / 2;
        const y = -objectHeight / 2;
        const slot = String(object.slotId || '');
        const slotValue = dynamic(slot);
        if (type === 'image') {
          const image = slot === 'image' && images[frameIndex] ? images[frameIndex] : getCanvasImage(String(object.src || ''));
          if (image?.complete && image.naturalWidth > 0) {
            ctx.beginPath(); ctx.rect(x, y, objectWidth, objectHeight); ctx.clip();
            if (object.fit === 'cover') {
              const ratio = Math.max(objectWidth / image.naturalWidth, objectHeight / image.naturalHeight);
              const dw = image.naturalWidth * ratio; const dh = image.naturalHeight * ratio;
              ctx.drawImage(image, -dw / 2, -dh / 2, dw, dh);
            } else ctx.drawImage(image, x, y, objectWidth, objectHeight);
          }
        } else if (['textbox', 'i-text', 'text'].includes(type)) {
          const content = slotValue ?? String(object.text || '');
          if (content) {
            const fontSize = clampMotion(Number(object.fontSize) || 24, 8, 400);
            ctx.font = `${object.fontWeight === 'bold' ? 700 : Number(object.fontWeight) || 400} ${fontSize}px ${object.fontFamily || 'Arial, sans-serif'}`;
            ctx.textAlign = object.textAlign === 'center' || object.textAlign === 'right' ? object.textAlign : 'left';
            ctx.textBaseline = 'top';
            ctx.fillStyle = typeof object.fill === 'string' ? object.fill : framePalette.foreground;
            const rows = content.split(/\r?\n/).slice(0, 30);
            const lineHeight = clampMotion(Number(object.lineHeight) || 1.16, 0.8, 2.5) * fontSize;
            const anchor = ctx.textAlign === 'right' ? x + objectWidth : ctx.textAlign === 'center' ? 0 : x;
            rows.forEach((row, rowIndex) => ctx.fillText(row.slice(0, 500), anchor, y + rowIndex * lineHeight, objectWidth));
          }
        } else if (type === 'rect') {
          ctx.beginPath();
          const radius = clampMotion(Number(object.rx || object.ry) || 0, 0, Math.min(objectWidth, objectHeight) / 2);
          if (radius) ctx.roundRect(x, y, objectWidth, objectHeight, radius); else ctx.rect(x, y, objectWidth, objectHeight);
          ctx.fillStyle = slotValue || (typeof object.fill === 'string' ? object.fill : 'transparent');
          if (ctx.fillStyle !== 'transparent') ctx.fill();
          if (typeof object.stroke === 'string' && object.strokeWidth) { ctx.strokeStyle = object.stroke; ctx.lineWidth = Number(object.strokeWidth) || 1; ctx.stroke(); }
        } else if (type === 'circle' || type === 'ellipse') {
          ctx.beginPath(); ctx.ellipse(0, 0, objectWidth / 2, objectHeight / 2, 0, 0, Math.PI * 2);
          ctx.fillStyle = slotValue || (typeof object.fill === 'string' ? object.fill : 'transparent');
          if (ctx.fillStyle !== 'transparent') ctx.fill();
          if (typeof object.stroke === 'string' && object.strokeWidth) { ctx.strokeStyle = object.stroke; ctx.lineWidth = Number(object.strokeWidth) || 1; ctx.stroke(); }
        } else if (type === 'triangle') {
          ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(x + objectWidth, y + objectHeight); ctx.lineTo(x, y + objectHeight); ctx.closePath();
          ctx.fillStyle = slotValue || (typeof object.fill === 'string' ? object.fill : 'transparent');
          if (ctx.fillStyle !== 'transparent') ctx.fill();
        } else if (type === 'polygon' && Array.isArray(object.points) && object.points.length >= 3 && object.points.length <= 1000) {
          const points = object.points.filter((point) => Number.isFinite(Number(point.x)) && Number.isFinite(Number(point.y)));
          if (points.length >= 3) {
            const minX = Math.min(...points.map((point) => Number(point.x)));
            const maxX = Math.max(...points.map((point) => Number(point.x)));
            const minY = Math.min(...points.map((point) => Number(point.y)));
            const maxY = Math.max(...points.map((point) => Number(point.y)));
            ctx.beginPath();
            points.forEach((point, pointIndex) => {
              const px = x + ((Number(point.x) - minX) / Math.max(1, maxX - minX)) * objectWidth;
              const py = y + ((Number(point.y) - minY) / Math.max(1, maxY - minY)) * objectHeight;
              if (pointIndex === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
            });
            ctx.closePath();
            ctx.fillStyle = slotValue || (typeof object.fill === 'string' ? object.fill : 'transparent');
            if (ctx.fillStyle !== 'transparent') ctx.fill();
            if (typeof object.stroke === 'string' && object.strokeWidth) { ctx.strokeStyle = object.stroke; ctx.lineWidth = Number(object.strokeWidth) || 1; ctx.stroke(); }
          }
        } else if (type === 'line') {
          ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + objectWidth, y + objectHeight);
          ctx.strokeStyle = typeof object.stroke === 'string' ? object.stroke : '#FFFFFF';
          ctx.lineWidth = clampMotion(Number(object.strokeWidth) || 2, 1, 100); ctx.stroke();
        }
        ctx.restore();
      });
      ctx.restore();
      return true;
    };
    const drawFrame = (ctx: CanvasRenderingContext2D, index: number, time: number, slideProgress = 0, framePalette = palette) => {
      const frame = frames[index] || frames[0];
      if (canvasDocument && drawCanvasTemplate(ctx, index, frame, slideProgress, framePalette)) return;
      const gradient = ctx.createLinearGradient(0, 0, w, h);
      gradient.addColorStop(0, randomAmbiance ? framePalette.background : gradientStart || framePalette.background);
      gradient.addColorStop(0.52, randomAmbiance ? framePalette.first : gradientMiddle || framePalette.first);
      gradient.addColorStop(1, randomAmbiance ? framePalette.second : gradientEnd || '#0B3447');
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, w, h);
      const visibleBlocks = visualLayout?.blocks;
      const image = visibleBlocks?.image === false ? null : images[index];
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
      orb(w * (0.18 + Math.sin(time * 0.55) * 0.08), h * 0.2, short * 0.48, framePalette.first, image?.complete && image.naturalWidth ? 0.16 : 0.56);
      orb(w * (0.82 + Math.cos(time * 0.37) * 0.07), h * 0.76, short * 0.55, framePalette.second, image?.complete && image.naturalWidth ? 0.12 : 0.42);
      const pad = Math.round(short * 0.085);
      const editorial = template === 'carte-editoriale';
      const immersive = template === 'couverture-immersive';
      const eventCard = template === 'glass-event';
      const productCard = template.includes('product');
      const collageCard = template === 'glass-collage';
      const defaultPanelY = immersive ? h * 0.52 : editorial ? h * 0.36 : eventCard ? h * 0.35 : productCard ? h * 0.49 : h * 0.43;
      const panelH = immersive ? h * 0.38 : editorial ? h * 0.5 : eventCard ? h * 0.47 : productCard ? h * 0.39 : h * 0.45;
      const panelW = (w - pad * 2) * 0.84;
      const panelPosition = visualLayout?.panelPosition;
      const panelX = panelPosition?.endsWith('right') ? w - pad - panelW : panelPosition === 'center' ? (w - panelW) / 2 : pad;
      const panelY = panelPosition?.startsWith('top') ? pad : panelPosition === 'center' ? (h - panelH) / 2 : panelPosition?.startsWith('bottom') ? h - pad - panelH : defaultPanelY;
      const radius = visualLayout?.panelShape === 'square' ? 0 : visualLayout?.panelShape === 'pill' ? Math.min(panelW, panelH) / 2 : editorial ? Math.max(4, short * 0.012) : collageCard ? Math.max(30, short * 0.08) : Math.max(22, short * 0.045);
      ctx.beginPath(); ctx.roundRect(panelX, panelY, panelW, panelH, radius);
      ctx.fillStyle = editorial ? 'rgba(250,246,235,0.94)' : immersive ? 'rgba(4,16,30,0.34)' : collageCard ? 'rgba(4,16,30,0.38)' : eventCard ? 'rgba(4,16,30,0.7)' : productCard ? 'rgba(4,16,30,0.64)' : 'rgba(4,16,30,0.58)'; ctx.globalAlpha = visualLayout?.panelOpacity ?? 0.58; ctx.fill(); ctx.globalAlpha = 1;
      ctx.strokeStyle = editorial ? 'rgba(10,30,45,0.24)' : eventCard ? `${framePalette.first}CC` : 'rgba(255,255,255,0.4)'; ctx.lineWidth = Math.max(1, short * 0.002); ctx.stroke();
      if (collageCard || productCard) { ctx.fillStyle = framePalette.first; ctx.beginPath(); ctx.roundRect(panelX, panelY, Math.max(7, short * 0.018), panelH, short * 0.01); ctx.fill(); }
      if (eventCard) { ctx.fillStyle = framePalette.second; ctx.beginPath(); ctx.roundRect(panelX + short * 0.04, panelY - short * 0.018, short * 0.19, short * 0.045, short * 0.02); ctx.fill(); ctx.fillStyle = '#FFFFFF'; ctx.font = `700 ${Math.max(12, short * 0.018)}px Arial, sans-serif`; ctx.textBaseline = 'middle'; ctx.fillText('ÉVÉNEMENT', panelX + short * 0.055, panelY + short * 0.004); }
      const blocks = visualLayout?.blocks;
      const titleText = blocks?.title === false ? '' : String(frame.title || title || 'Votre actualité');
      const bodyText = blocks?.summary === false ? '' : String(frame.description || description || 'Votre message adapté à chaque réseau social.');
      const titleSize = Math.max(28, Math.round(short * 0.078 * (visualLayout?.titleScale ?? 1)));
      const bodySize = Math.max(16, Math.round(titleSize * 0.38 * (visualLayout?.summaryScale ?? 1)));
      const x = panelX + panelW * 0.09;
      const maxW = panelW * 0.82;
      const titleRows = maxTextLines(ctx, titleText, maxW, `800 ${titleSize}px Inter, Arial, sans-serif`, h > w ? 3 : 2);
      const bodyRows = maxTextLines(ctx, bodyText, maxW, `400 ${bodySize}px Inter, Arial, sans-serif`, 3);
      const foreground = editorial ? '#182B3B' : framePalette.foreground;
      const align = visualLayout?.textAlign || 'start';
      if (titleRows.length) drawText(ctx, titleRows, x, panelY + panelH * 0.16, `800 ${titleSize}px Inter, Arial, sans-serif`, titleSize * 1.16, maxW, foreground, titleEffect, slideProgress, align);
      if (bodyRows.length) {
        if (visualLayout?.summaryPosition && visualLayout.summaryPosition !== 'auto') {
          const summaryH = Math.max(short * 0.14, bodyRows.length * bodySize * 1.6 + short * 0.06);
          const summaryW = w * 0.72;
          const summaryX = visualLayout.summaryPosition.endsWith('right') ? w - pad - summaryW : visualLayout.summaryPosition === 'center' ? (w - summaryW) / 2 : pad;
          const summaryY = visualLayout.summaryPosition.startsWith('top') ? pad : visualLayout.summaryPosition === 'center' ? (h - summaryH) / 2 : h - pad - summaryH;
          ctx.beginPath(); ctx.roundRect(summaryX, summaryY, summaryW, summaryH, radius);
          ctx.fillStyle = editorial ? 'rgba(250,246,235,0.94)' : 'rgba(4,16,30,0.58)'; ctx.globalAlpha = visualLayout.panelOpacity ?? 0.58; ctx.fill(); ctx.globalAlpha = 1;
          ctx.strokeStyle = 'rgba(255,255,255,0.4)'; ctx.lineWidth = Math.max(1, short * 0.002); ctx.stroke();
          drawText(ctx, bodyRows, summaryX + summaryW * 0.09, summaryY + short * 0.045, `400 ${bodySize}px Inter, Arial, sans-serif`, bodySize * 1.35, summaryW * 0.82, foreground, descriptionEffect, slideProgress, align);
        } else {
          drawText(ctx, bodyRows, x, panelY + panelH * 0.16 + titleRows.length * titleSize * 1.2 + bodySize * 0.7, `400 ${bodySize}px Inter, Arial, sans-serif`, bodySize * 1.35, maxW, editorial ? '#344A56' : foreground, descriptionEffect, slideProgress, align);
        }
      }
      if (blocks?.logo !== false) {
        ctx.fillStyle = framePalette.first; ctx.beginPath(); ctx.arc(w - pad * 1.25, h * 0.16, short * 0.028, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = framePalette.second; ctx.beginPath(); ctx.arc(w - pad * 2.3, h * 0.16, short * 0.012, 0, Math.PI * 2); ctx.fill();
      }
      ctx.fillStyle = 'rgba(255,255,255,0.78)';
      const dotGap = short * 0.025;
      const dotStart = w / 2 - ((frames.length - 1) * dotGap) / 2;
      frames.forEach((_, dotIndex) => {
        ctx.beginPath(); ctx.arc(dotStart + dotIndex * dotGap, h - pad * 0.42, short * (dotIndex === index ? 0.009 : 0.005), 0, Math.PI * 2); ctx.fill();
      });
    };
    const drawAt = (elapsedSeconds: number) => {
      const count = frames.length;
      const dwell = Math.max(0.5, transitionDelay);
      const duration = Math.max(0.2, transitionDuration);
      const cycle = dwell + duration;
      const phase = Math.max(0, elapsedSeconds) % (cycle * count);
      const active = Math.floor(phase / cycle) % count;
      const next = (active + 1) % count;
      const local = phase % cycle;
      const progress = local > dwell ? Math.min(1, (local - dwell) / duration) : 0;
      const activePalette = THEMES[frameThemes[active]] || palette;
      const nextPalette = THEMES[frameThemes[next]] || palette;
      const activeTransition = frameTransitions[active] || transition;
      drawFrame(offscreen[0], active, elapsedSeconds, local / cycle, activePalette);
      if (!progress || count === 1) {
        context.clearRect(0, 0, w, h); context.drawImage(frameCanvases[0], 0, 0); return;
      }
      drawFrame(offscreen[1], next, elapsedSeconds, 0, nextPalette);
      context.clearRect(0, 0, w, h);
      if (activeTransition === 'slide') {
        context.drawImage(frameCanvases[0], -progress * w, 0);
        context.drawImage(frameCanvases[1], (1 - progress) * w, 0);
      } else if (activeTransition === 'cube') {
        context.save(); context.globalAlpha = 1 - progress; context.translate(w / 2, h / 2); context.scale(Math.max(0.02, 1 - progress), 1); context.translate(-w / 2, -h / 2); context.drawImage(frameCanvases[0], 0, 0); context.restore();
        context.save(); context.globalAlpha = progress; context.translate(w / 2, h / 2); context.scale(Math.max(0.02, progress), 1); context.translate(-w / 2, -h / 2); context.drawImage(frameCanvases[1], 0, 0); context.restore();
      } else if (activeTransition === 'zoom') {
        context.save(); context.globalAlpha = 1 - progress; context.translate(w / 2, h / 2); context.scale(1 + progress * 0.08, 1 + progress * 0.08); context.drawImage(frameCanvases[0], -w / 2, -h / 2); context.restore();
        context.save(); context.globalAlpha = progress; context.translate(w / 2, h / 2); context.scale(0.92 + progress * 0.08, 0.92 + progress * 0.08); context.drawImage(frameCanvases[1], -w / 2, -h / 2); context.restore();
      } else if (activeTransition === 'flip') {
        const firstHalf = progress < 0.5;
        const scaleX = Math.max(0.015, firstHalf ? 1 - progress * 2 : (progress - 0.5) * 2);
        context.save(); context.translate(w / 2, h / 2); context.scale(scaleX, 1); context.drawImage(firstHalf ? frameCanvases[0] : frameCanvases[1], -w / 2, -h / 2); context.restore();
      } else if (activeTransition === 'rotate') {
        context.save(); context.globalAlpha = 1 - progress; context.translate(w / 2, h / 2); context.rotate(progress * Math.PI / 2); context.scale(1 - progress * 0.35, 1 - progress * 0.35); context.drawImage(frameCanvases[0], -w / 2, -h / 2); context.restore();
        context.save(); context.globalAlpha = progress; context.translate(w / 2, h / 2); context.rotate(-(1 - progress) * Math.PI / 2); context.scale(0.65 + progress * 0.35, 0.65 + progress * 0.35); context.drawImage(frameCanvases[1], -w / 2, -h / 2); context.restore();
      } else if (activeTransition === 'blur') {
        context.save(); context.globalAlpha = 1 - progress; context.filter = `blur(${progress * short * 0.04}px)`; context.drawImage(frameCanvases[0], 0, 0); context.restore();
        context.save(); context.globalAlpha = progress; context.filter = `blur(${(1 - progress) * short * 0.04}px)`; context.drawImage(frameCanvases[1], 0, 0); context.restore();
      } else if (activeTransition === 'wipe') {
        context.drawImage(frameCanvases[0], 0, 0); context.save(); context.beginPath(); context.rect(0, 0, w * progress, h); context.clip(); context.drawImage(frameCanvases[1], 0, 0); context.restore();
      } else if (activeTransition === 'diagonal') {
        context.drawImage(frameCanvases[0], 0, 0); context.save(); const edge = progress * (w + h); context.beginPath(); context.moveTo(0, 0); context.lineTo(Math.min(w, edge), 0); context.lineTo(Math.max(0, edge - h), h); context.lineTo(0, h); context.closePath(); context.clip(); context.drawImage(frameCanvases[1], 0, 0); context.restore();
      } else if (activeTransition === 'bars') {
        context.drawImage(frameCanvases[0], 0, 0); context.save(); const bars = 12; for (let bar = 0; bar < bars; bar += 1) { const y = (h / bars) * bar; const visible = Math.max(0, Math.min(h / bars, h * progress - y)); if (visible > 0) context.drawImage(frameCanvases[1], 0, y, w, visible, 0, y, w, visible); } context.restore();
      } else if (activeTransition === 'grid' || activeTransition === 'pixel') {
        context.drawImage(frameCanvases[0], 0, 0);
        const cols = activeTransition === 'grid' ? 8 : 24;
        const rows = activeTransition === 'grid' ? 5 : 14;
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
  }, [width, height, frames, frameKey, palette, seconds, transition, title, description, titleEffect, descriptionEffect, exitEffect, template, visualLayout, gradientStart, gradientMiddle, gradientEnd, randomAmbiance, frameThemes, frameTransitions, transitionDelay, transitionDuration, canvasDocument]);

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
      setError('L’export vidéo n’est pas pris en charge par ce navigateur.'); return;
    }
    setError(''); setExporting(true);
    let stream: MediaStream | undefined;
    let audioContext: AudioContext | null = null;
    let musicElement: HTMLAudioElement | null = null;
    let effectElement: HTMLAudioElement | null = null;
    const audioElements: HTMLAudioElement[] = [];
    let effectTimer = 0;
    let stopTimer = 0;
    const cleanup = () => {
      if (effectTimer) window.clearInterval(effectTimer);
      if (stopTimer) window.clearTimeout(stopTimer);
      audioElements.forEach((audio) => { audio.pause(); audio.src = ''; });
      if (audioContext && audioContext.state !== 'closed') void audioContext.close();
      stream?.getTracks().forEach((track) => track.stop());
    };
    try { stream = canvas.captureStream(30); }
    catch { setExporting(false); setError('Les images du diaporama empêchent la capture vidéo; utilisez des médias autorisés pour le rendu Canvas.'); return; }
    const candidates = outputFormat === 'mp4'
      ? ['video/mp4;codecs=avc1.42E01E', 'video/mp4']
      : ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
    const mimeType = candidates.find((type) => MediaRecorder.isTypeSupported(type));
    if (!mimeType) {
      cleanup(); setExporting(false);
      setError(outputFormat === 'mp4' ? 'Ce navigateur ne propose pas d’encodeur MP4 MediaRecorder. Essayez Safari ou choisissez WebM.' : 'Aucun encodeur WebM disponible dans ce navigateur.');
      return;
    }
    try {
      if (audioUrl || effectUrl) {
        const AudioContextCtor = window.AudioContext;
        if (!AudioContextCtor) throw new Error('L’enregistrement audio n’est pas pris en charge dans ce navigateur.');
        audioContext = new AudioContextCtor();
        const destination = audioContext.createMediaStreamDestination();
        const attachAudio = (src: string, loop: boolean, volume: number) => {
          const audio = new Audio();
          audio.crossOrigin = 'anonymous'; audio.src = src; audio.loop = loop;
          audio.volume = Math.max(0, Math.min(1, volume));
          audioContext!.createMediaElementSource(audio).connect(destination);
          audioElements.push(audio);
          return audio;
        };
        if (audioUrl) musicElement = attachAudio(audioUrl, audioLoop, audioVolume);
        if (effectUrl) effectElement = attachAudio(effectUrl, false, effectVolume);
        destination.stream.getAudioTracks().forEach((track) => stream!.addTrack(track));
        const musicStart = musicElement?.play();
        await audioContext.resume();
        if (musicStart) await musicStart;
      }
      const chunks: BlobPart[] = [];
      const recorder = new MediaRecorder(stream, { mimeType });
      recorder.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data); };
      recorder.onerror = () => { cleanup(); setExporting(false); setError('Échec de l’enregistrement audio/vidéo. Vérifiez les autorisations CORS des médias externes.'); };
      recorder.onstop = () => {
        const extension = mimeType.startsWith('video/mp4') ? 'mp4' : 'webm';
        const file = new File(chunks, `sari-social-diaporama-${Date.now()}.${extension}`, { type: mimeType });
        const url = URL.createObjectURL(file); const anchor = document.createElement('a'); anchor.href = url; anchor.download = file.name; anchor.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
        cleanup(); onVideoReady?.(file); setExporting(false);
      };
      recorder.start();
      if (effectElement) {
        const perSlide = Math.max(0.5, transitionDelay) + Math.max(0.2, transitionDuration);
        effectTimer = window.setInterval(() => { effectElement!.currentTime = 0; void effectElement!.play().catch(() => undefined); }, perSlide * 1000);
      }
      stopTimer = window.setTimeout(() => { if (recorder.state === 'recording') recorder.stop(); }, Math.max(3, Math.min(30, seconds)) * 1000);
    } catch (cause) {
      cleanup(); setExporting(false);
      const blockedByPlaybackPolicy = cause instanceof Error && cause.name === 'NotAllowedError';
      setError(blockedByPlaybackPolicy
        ? 'Le navigateur exige un geste de lecture audio. Dans le lecteur API, cliquez d’abord sur « Activer le son »; puis relancez l’export depuis le bouton.'
        : cause instanceof Error ? `${cause.message} Vérifiez aussi que les médias audio externes autorisent le partage CORS.` : 'Impossible de préparer la piste audio.');
    }
  }, [seconds, onVideoReady, outputFormat, audioUrl, effectUrl, audioLoop, audioVolume, effectVolume, transitionDelay, transitionDuration]);

  return (
    <div className="space-y-2">
      <canvas ref={canvasRef} className="block w-full rounded-xl border border-[var(--ad-line)]" style={{ aspectRatio: `${width} / ${height}` }} aria-label={`Aperçu diaporama animé · transition ${randomTransitions ? 'aléatoire' : TRANSITION_LABELS[transition]}`} />
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="ad-btn ad-btn-ghost" onClick={exportPoster}><ImageIcon className="h-4 w-4" /><Download className="h-4 w-4" /> PNG</button>
        <button type="button" className="ad-btn ad-btn-ghost" onClick={() => void exportAnimation()} disabled={exporting}>
          {exporting ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <><Film className="h-4 w-4" /><Download className="h-4 w-4" /> {outputFormat.toUpperCase()} · {seconds} s</>}
          {exporting && 'Enregistrement…'}
        </button>
        <span className="text-xs opacity-70">{frames.length} diapo(s) · transition {randomTransitions ? 'aléatoire' : TRANSITION_LABELS[transition]}. Ambiance {randomAmbiance ? 'aléatoire' : theme}. Vidéo {outputFormat.toUpperCase()} générée par l’encodeur natif du navigateur.</span>
      </div>
      {error && <p className="text-xs text-red-600" role="alert">{error}</p>}
    </div>
  );
}
