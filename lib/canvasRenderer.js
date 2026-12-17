import { createCanvas, loadImage, GlobalFonts } from '@napi-rs/canvas';
import QRCode from 'qrcode';
import path from 'node:path';
import { existsSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { contrastText, convertThemeConfig } from '../config/socialTheme.js';
import { resolveSocialTemplate } from '../config/socialTemplates.js';
import { storageDir } from './storage-paths.mjs';

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const safeText = (value, limit = 1200) => String(value ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim().slice(0, limit);
const networkNames = new Set(['facebook', 'instagram', 'x', 'twitter', 'linkedin', 'youtube', 'pinterest', 'whatsapp']);
let fontsRegistered = false;
function registerBundledFonts() {
  if (fontsRegistered) return;
  fontsRegistered = true;
  // Les polices livrées restent dans `public/fonts` de la release ; `SARICMS_FONTS_DIR`
  // permet de les déplacer ailleurs sans reconstruire.
  const root = process.env.SARICMS_FONTS_DIR || path.join(process.cwd(), 'public', 'fonts');
  const bundled = [
    ...[400, 500, 600, 700].map((weight) => [path.join(root, 'inter', `inter-${weight}.woff2`), 'Inter', weight]),
    ...[400, 500, 600, 700].map((weight) => [path.join(root, 'cairo', `cairo-lat-${weight}.woff2`), 'Cairo', weight]),
    ...[400, 500, 600, 700].map((weight) => [path.join(root, 'cairo', `cairo-ar-${weight}.woff2`), 'Cairo', weight]),
  ];
  for (const [fontPath, family, weight] of bundled) {
    if (existsSync(fontPath)) {
      try { GlobalFonts.registerFromPath(fontPath, family, { weight }); } catch { /* System fallback remains available. */ }
    }
  }
}

function setFont(ctx, size, weight = 400, family = 'sans-serif') {
  const safeFamily = /^[\w\s,\-'".]{1,80}$/.test(family) ? family : 'sans-serif';
  ctx.font = `${weight} ${Math.max(8, Math.round(size))}px ${safeFamily}`;
}

/** Word-wrap text to a measured width and safely ellipsize the last visible row. */
export function wrapText(ctx, text, maxWidth, maxLines = 3) {
  const words = safeText(text).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const lines = [];
  let line = '';
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(candidate).width > maxWidth) {
      lines.push(line);
      line = word;
      if (lines.length === maxLines) break;
    } else {
      line = candidate;
    }
  }
  if (line && lines.length < maxLines) lines.push(line);
  const consumed = lines.join(' ').length;
  if (lines.length && consumed < words.join(' ').length) {
    let last = lines[lines.length - 1];
    while (last && ctx.measureText(`${last}…`).width > maxWidth) last = last.slice(0, -1).trimEnd();
    lines[lines.length - 1] = `${last}…`;
  }
  return lines;
}

function drawTextBlock(ctx, text, x, y, width, options = {}) {
  if (!text) return 0;
  const { size = 24, weight = 400, color = '#FFFFFF', maxLines = 3, lineHeight = 1.28, family = 'sans-serif' } = options;
  setFont(ctx, size, weight, family);
  ctx.fillStyle = color;
  const align = options.align || (options.direction === 'rtl' ? 'right' : 'left');
  ctx.textAlign = align;
  ctx.textBaseline = 'top';
  const anchorX = align === 'right' ? x + width : align === 'center' ? x + width / 2 : x;
  const lines = wrapText(ctx, text, width, maxLines);
  lines.forEach((line, index) => ctx.fillText(line, anchorX, y + index * size * lineHeight, width));
  return lines.length * size * lineHeight;
}

function drawSquareGrid(ctx, rect, color, step, alpha = 0.1) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = color;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = rect.x; x <= rect.x + rect.width; x += step) {
    ctx.moveTo(Math.round(x) + 0.5, rect.y);
    ctx.lineTo(Math.round(x) + 0.5, rect.y + rect.height);
  }
  for (let y = rect.y; y <= rect.y + rect.height; y += step) {
    ctx.moveTo(rect.x, Math.round(y) + 0.5);
    ctx.lineTo(rect.x + rect.width, Math.round(y) + 0.5);
  }
  ctx.stroke();
  ctx.restore();
}

function drawPixelAccents(ctx, rect, color, unit) {
  const size = Math.max(3, Math.round(unit * 0.12));
  ctx.fillStyle = color;
  // A restrained 3-by-3 motif at two corners, aligned to square grid cells.
  for (let row = 0; row < 3; row += 1) {
    for (let col = 0; col < 3; col += 1) {
      if ((row + col) % 2 === 0) {
        ctx.fillRect(rect.x + col * size * 1.8, rect.y + row * size * 1.8, size, size);
        ctx.fillRect(rect.x + rect.width - size - col * size * 1.8, rect.y + rect.height - size - row * size * 1.8, size, size);
      }
    }
  }
}

/** Draw a logo using contain geometry; an absent source gets a square geometric monogram. */
export async function renderLogo(ctx, logoSource, rect, options = {}) {
  const { primary = '#0F9F6E', foreground = '#FFFFFF', title = 'S' } = options;
  if (!rect || rect.width <= 0 || rect.height <= 0) return;
  if (logoSource) {
    const image = logoSource.width && logoSource.height ? logoSource : await loadCanvasImage(logoSource);
    if (image) {
      const scale = Math.min(rect.width / image.width, rect.height / image.height);
      const width = image.width * scale;
      const height = image.height * scale;
      ctx.drawImage(image, Math.round(rect.x + (rect.width - width) / 2), Math.round(rect.y + (rect.height - height) / 2), Math.round(width), Math.round(height));
      return;
    }
  }
  const side = Math.min(rect.width, rect.height);
  ctx.fillStyle = primary;
  ctx.fillRect(rect.x, rect.y, side, side);
  ctx.fillStyle = foreground;
  setFont(ctx, side * 0.48, 800, 'sans-serif');
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(safeText(title, 2).slice(0, 1).toUpperCase() || 'S', rect.x + side / 2, rect.y + side / 2);
}

/** Draw a standards-compliant QR matrix, with an opaque square quiet-zone tile. */
export function renderQrCode(ctx, url, rect, options = {}) {
  const content = safeText(url, 2048);
  if (!content || !rect || rect.width < 64 || rect.height < 64) return false;
  const matrix = QRCode.create(content, { errorCorrectionLevel: 'M' }).modules;
  const margin = Math.max(4, Math.round(options.quietZone ?? 4));
  const outer = Math.floor(Math.min(rect.width, rect.height));
  const moduleSize = Math.floor((outer - margin * 2) / matrix.size);
  if (moduleSize < 1) return false;
  const qrSize = matrix.size * moduleSize;
  const x = Math.round(rect.x + (rect.width - qrSize) / 2);
  const y = Math.round(rect.y + (rect.height - qrSize) / 2);
  const quiet = margin * moduleSize;
  ctx.fillStyle = options.background || '#FFFFFF';
  ctx.fillRect(x - quiet, y - quiet, qrSize + quiet * 2, qrSize + quiet * 2);
  ctx.strokeStyle = options.border || '#D5D9DE';
  ctx.lineWidth = 1;
  ctx.strokeRect(x - quiet + 0.5, y - quiet + 0.5, qrSize + quiet * 2 - 1, qrSize + quiet * 2 - 1);
  ctx.fillStyle = options.foreground || '#0B0D10';
  const data = matrix.data;
  for (let row = 0; row < matrix.size; row += 1) {
    for (let col = 0; col < matrix.size; col += 1) {
      if (data[row * matrix.size + col]) ctx.fillRect(x + col * moduleSize, y + row * moduleSize, moduleSize, moduleSize);
    }
  }
  return true;
}

/** Draw compact, square network marks in the supplied brand colors. */
export function renderSocialIcons(ctx, networks = [], rect, theme = {}) {
  if (!rect || !Array.isArray(networks)) return;
  const names = networks.map((item) => String(item).toLowerCase()).filter((name) => networkNames.has(name)).slice(0, 8);
  if (!names.length) return;
  const gap = Math.max(5, Math.round(rect.height * 0.18));
  const side = Math.min(rect.height, Math.floor((rect.width - gap * (names.length - 1)) / names.length));
  const labels = { facebook: 'f', instagram: 'ig', x: 'X', twitter: 'X', linkedin: 'in', youtube: '▶', pinterest: 'P', whatsapp: 'wa' };
  const palette = [theme.primary || 'rgb(15, 159, 110)', theme.secondary || 'rgb(22, 158, 201)', theme.accent || 'rgb(234, 182, 22)', '#0B0D10', '#FFFFFF'];
  names.forEach((name, index) => {
    const x = rect.x + index * (side + gap);
    const iconColor = palette[index % palette.length];
    ctx.fillStyle = iconColor;
    ctx.fillRect(x, rect.y, side, side);
    if (iconColor === '#FFFFFF') {
      ctx.strokeStyle = '#B8C0C8';
      ctx.lineWidth = 1;
      ctx.strokeRect(x + 0.5, rect.y + 0.5, side - 1, side - 1);
    }
    ctx.fillStyle = contrastText(iconColor);
    setFont(ctx, side * 0.48, 700, 'sans-serif');
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(labels[name], x + side / 2, rect.y + side / 2, side - 4);
  });
}

async function loadCanvasImage(source) {
  if (!source) return null;
  try {
    if (Buffer.isBuffer(source)) return await loadImage(source);
    if (typeof source === 'string' && source.startsWith('data:image/')) return await loadImage(source);
    if (typeof source === 'string' && /^\/(?:uploads|canvas)\/[A-Za-z0-9._/-]{1,400}$/.test(source) && !source.split('/').some((part) => part === '.' || part === '..')) {
      // Les médias publics vivent dans la zone de stockage résolue (`public/uploads`,
      // `public/canvas`, ou le volume externe configuré par `SARICMS_STORAGE_ROOT`).
      const filePath = source.startsWith('/uploads/')
        ? path.join(storageDir('uploads'), source.slice('/uploads/'.length))
        : path.join(storageDir('canvas'), source.slice('/canvas/'.length));
      const info = await stat(filePath);
      if (info.isFile() && info.size <= 10 * 1024 * 1024) return await loadImage(await readFile(filePath));
    }
    if (source instanceof URL) return await loadImage(source);
  } catch { /* Missing or invalid media is omitted and the layout reflows. */ }
  return null;
}

function canvasSlotValue(slotId, input) {
  const values = {
    title: input.title, summary: input.summary, topic: input.topic || input.category, date: input.date,
    location: input.location, brand: input.brand, url: input.url, price: input.price, author: input.author,
    image: input.image, logo: input.logo, background: input.theme?.background, primary: input.theme?.primary,
    secondary: input.theme?.secondary, accent: input.theme?.accent, foreground: input.theme?.foreground,
  };
  return Object.hasOwn(values, slotId) ? values[slotId] : undefined;
}

async function renderCanvasTemplate(ctx, document, input, width, height) {
  if (!document || !Array.isArray(document.objects) || document.objects.length > 500) return false;
  const studio = document.sariStudio && typeof document.sariStudio === 'object' ? document.sariStudio : {};
  const background = studio.background && typeof studio.background === 'object' ? studio.background : null;
  const originalWidth = Math.max(1, Number(document.width) || Number(studio.width) || width);
  const originalHeight = Math.max(1, Number(document.height) || Number(studio.height) || height);
  const sx = width / originalWidth;
  const sy = height / originalHeight;
  ctx.save();
  ctx.scale(sx, sy);
  if (typeof document.backgroundColor === 'string') {
    ctx.fillStyle = document.backgroundColor.slice(0, 80);
    ctx.fillRect(0, 0, originalWidth, originalHeight);
  } else if (background?.mode === 'solid' && typeof background.color === 'string') {
    ctx.fillStyle = background.color.slice(0, 80);
    ctx.fillRect(0, 0, originalWidth, originalHeight);
  } else if (background?.mode === 'gradient' && Array.isArray(background.gradient?.stops)) {
    const angle = ((Number(background.gradient.angle) || 0) - 90) * Math.PI / 180;
    const half = Math.hypot(originalWidth, originalHeight) / 2;
    const gradient = background.gradient.type === 'radial'
      ? ctx.createRadialGradient(originalWidth * clamp(Number(background.gradient.radialX) || 50, 0, 100) / 100, originalHeight * clamp(Number(background.gradient.radialY) || 50, 0, 100) / 100, 0, originalWidth * clamp(Number(background.gradient.radialX) || 50, 0, 100) / 100, originalHeight * clamp(Number(background.gradient.radialY) || 50, 0, 100) / 100, half * clamp(Number(background.gradient.radialR) || 100, 1, 200) / 100)
      : ctx.createLinearGradient(originalWidth / 2 - Math.cos(angle) * half, originalHeight / 2 - Math.sin(angle) * half, originalWidth / 2 + Math.cos(angle) * half, originalHeight / 2 + Math.sin(angle) * half);
    for (const stop of background.gradient.stops.slice(0, 12)) {
      if (stop && typeof stop.color === 'string') {
        try { gradient.addColorStop(clamp(Number(stop.offset) / 100 || 0, 0, 1), stop.color.slice(0, 80)); } catch { /* Ignore an invalid gradient stop, not the entire social card. */ }
      }
    }
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, originalWidth, originalHeight);
  } else if (background?.mode === 'image' && typeof background.src === 'string') {
    const image = await loadCanvasImage(background.src);
    if (image) {
      ctx.save();
      ctx.globalAlpha = clamp(Number(background.opacity ?? 1), 0, 1);
      if (background.fit === 'cover') drawCoverImage(ctx, image, { x: 0, y: 0, width: originalWidth, height: originalHeight });
      else if (background.fit === 'contain') {
        const scale = Math.min(originalWidth / image.width, originalHeight / image.height);
        const drawWidth = image.width * scale;
        const drawHeight = image.height * scale;
        ctx.drawImage(image, (originalWidth - drawWidth) / 2, (originalHeight - drawHeight) / 2, drawWidth, drawHeight);
      } else ctx.drawImage(image, 0, 0, originalWidth, originalHeight);
      ctx.restore();
    }
  }
  for (const object of document.objects) {
    if (!object || typeof object !== 'object' || object.visible === false || object.excludeFromExport) continue;
    const slot = typeof object.slotId === 'string' ? object.slotId : '';
    const value = slot ? canvasSlotValue(slot, input) : undefined;
    const type = String(object.type || '').toLowerCase();
    const left = Number(object.left) || 0;
    const top = Number(object.top) || 0;
    const w = Math.max(0, Math.min(10000, Number(object.width) || 0));
    const h = Math.max(0, Math.min(10000, Number(object.height) || 0));
    const scaleX = clamp(Number(object.scaleX) || 1, 0.01, 20);
    const scaleY = clamp(Number(object.scaleY) || 1, 0.01, 20);
    if ((!w || !h) && type !== 'line') continue;
    ctx.save();
    ctx.globalAlpha = clamp(Number(object.opacity ?? 1), 0, 1);
    ctx.translate(left + w * scaleX / 2, top + h * scaleY / 2);
    ctx.rotate((Number(object.angle) || 0) * Math.PI / 180);
    ctx.scale(scaleX, scaleY);
    const x = -w / 2;
    const y = -h / 2;
    if (type === 'image') {
      const source = slot === 'image' ? (input.image || object.src) : slot === 'logo' ? (input.logo || object.src) : object.src;
      const image = await loadCanvasImage(source);
      if (image) {
        ctx.beginPath();
        if (object.clipPath?.type === 'circle') ctx.ellipse(0, 0, w / 2, h / 2, 0, 0, Math.PI * 2);
        else ctx.rect(x, y, w, h);
        ctx.clip();
        if (object.fill === 'cover' || object.fit === 'cover') drawCoverImage(ctx, image, { x, y, width: w, height: h });
        else ctx.drawImage(image, x, y, w, h);
      }
    } else if (['textbox', 'i-text', 'text'].includes(type)) {
      const content = value !== undefined ? (typeof value === 'string' || typeof value === 'number' ? String(value) : '') : String(object.text || '');
      if (content) {
        const fontSize = clamp(Number(object.fontSize) || 24, 8, 400);
        const weight = object.fontWeight === 'bold' ? 700 : clamp(Number(object.fontWeight) || 400, 100, 900);
        const family = /^[\w\s,'".-]{1,80}$/.test(String(object.fontFamily || '')) ? object.fontFamily : 'sans-serif';
        setFont(ctx, fontSize, weight, family);
        ctx.fillStyle = typeof object.fill === 'string' && object.fill.length <= 80 ? object.fill : '#111827';
        ctx.textAlign = ['left', 'center', 'right'].includes(object.textAlign) ? object.textAlign : 'left';
        ctx.textBaseline = 'top';
        const lines = content.split(/\r?\n/).slice(0, 30);
        const lineHeight = clamp(Number(object.lineHeight) || 1.16, 0.8, 2.5) * fontSize;
        const anchor = ctx.textAlign === 'right' ? x + w : ctx.textAlign === 'center' ? 0 : x;
        lines.forEach((line, index) => ctx.fillText(safeText(line, 500), anchor, y + index * lineHeight, w));
      }
    } else if (type === 'rect') {
      ctx.beginPath();
      const radius = clamp(Number(object.rx || object.ry) || 0, 0, Math.min(w, h) / 2);
      if (radius && typeof ctx.roundRect === 'function') ctx.roundRect(x, y, w, h, radius);
      else ctx.rect(x, y, w, h);
      ctx.fillStyle = typeof (value ?? object.fill) === 'string' ? String(value ?? object.fill) : 'transparent';
      if (ctx.fillStyle !== 'transparent') ctx.fill();
      if (typeof object.stroke === 'string' && object.strokeWidth) { ctx.strokeStyle = object.stroke; ctx.lineWidth = clamp(Number(object.strokeWidth) || 1, 0, 100); ctx.stroke(); }
    } else if (['circle', 'ellipse'].includes(type)) {
      ctx.beginPath(); ctx.ellipse(0, 0, w / 2, h / 2, 0, 0, Math.PI * 2);
      ctx.fillStyle = typeof (value ?? object.fill) === 'string' ? String(value ?? object.fill) : 'transparent';
      if (ctx.fillStyle !== 'transparent') ctx.fill();
      if (typeof object.stroke === 'string' && object.strokeWidth) { ctx.strokeStyle = object.stroke; ctx.lineWidth = clamp(Number(object.strokeWidth) || 1, 0, 100); ctx.stroke(); }
    } else if (type === 'triangle') {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(x + w, y + h); ctx.lineTo(x, y + h); ctx.closePath();
      ctx.fillStyle = typeof (value ?? object.fill) === 'string' ? String(value ?? object.fill) : 'transparent';
      if (ctx.fillStyle !== 'transparent') ctx.fill();
    } else if (type === 'polygon' && Array.isArray(object.points) && object.points.length >= 3 && object.points.length <= 1000) {
      const points = object.points.filter((point) => point && Number.isFinite(Number(point.x)) && Number.isFinite(Number(point.y)));
      if (points.length >= 3) {
        const minX = Math.min(...points.map((point) => Number(point.x)));
        const maxX = Math.max(...points.map((point) => Number(point.x)));
        const minY = Math.min(...points.map((point) => Number(point.y)));
        const maxY = Math.max(...points.map((point) => Number(point.y)));
        ctx.beginPath();
        points.forEach((point, index) => {
          const px = x + ((Number(point.x) - minX) / Math.max(1, maxX - minX)) * w;
          const py = y + ((Number(point.y) - minY) / Math.max(1, maxY - minY)) * h;
          if (index === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        });
        ctx.closePath();
        ctx.fillStyle = typeof (value ?? object.fill) === 'string' ? String(value ?? object.fill) : 'transparent';
        if (ctx.fillStyle !== 'transparent') ctx.fill();
        if (typeof object.stroke === 'string' && object.strokeWidth) { ctx.strokeStyle = object.stroke; ctx.lineWidth = clamp(Number(object.strokeWidth) || 1, 0, 100); ctx.stroke(); }
      }
    } else if (type === 'line') {
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + w, y + h); ctx.strokeStyle = String(object.stroke || object.fill || '#111827'); ctx.lineWidth = clamp(Number(object.strokeWidth) || 2, 1, 100); ctx.stroke();
    }
    ctx.restore();
  }
  ctx.restore();
  return true;
}

function drawCoverImage(ctx, image, rect) {
  if (!image || !rect?.width || !rect?.height) return;
  const scale = Math.max(rect.width / image.width, rect.height / image.height);
  const sourceWidth = rect.width / scale;
  const sourceHeight = rect.height / scale;
  const sourceX = (image.width - sourceWidth) / 2;
  const sourceY = (image.height - sourceHeight) / 2;
  ctx.save();
  ctx.beginPath();
  ctx.rect(rect.x, rect.y, rect.width, rect.height);
  ctx.clip();
  ctx.drawImage(image, sourceX, sourceY, sourceWidth, sourceHeight, rect.x, rect.y, rect.width, rect.height);
  ctx.restore();
}

async function renderPressLayout(ctx, data) {
  const { width, height, theme, image, logo, input, template, kind, contentAccent } = data;
  const { primary, secondary, foreground, fontFamily, direction } = theme;
  const rtl = direction === 'rtl';
  const isTall = height > width * 1.15;
  const isStory = height > width * 1.5;
  const isWide = height < width * 0.8;
  const pad = Math.round(Math.min(width, height) * 0.055);
  const unit = Math.max(16, Math.round(Math.min(width, height) / (isTall ? 24 : 18)));
  const logoScale = clamp(Number(input.logoScale) || 1, 0.4, 2.5);
  const brandScale = clamp(Number(input.brandScale) || 1, 0.5, 2);
  const photo = { x: 0, y: 0, width, height };
  if (image) drawCoverImage(ctx, image, photo);
  if (theme.gridOverlay) drawSquareGrid(ctx, photo, theme.gridColor || foreground, unit, theme.gridOpacity);

  if (theme.gradientOverlay) {
    const gradient = ctx.createLinearGradient(0, Math.round(height * 0.34), 0, height);
    gradient.addColorStop(0, 'rgba(11, 13, 16, 0)');
    gradient.addColorStop(1, 'rgba(11, 13, 16, 0.94)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, Math.round(height * 0.34), width, height - Math.round(height * 0.34));
  }

  const logoSide = Math.max(32, Math.round(unit * 1.35 * logoScale));
  const logoX = rtl ? width - pad - logoSide : pad;
  const logoY = pad;
  if (logo && input.showLogo !== false) {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(logoX - 7, logoY - 7, logoSide + 14, logoSide + 14);
  }
  if (input.showLogo !== false) await renderLogo(ctx, logo, { x: logoX, y: logoY, width: logoSide, height: logoSide }, {
    primary, foreground: '#FFFFFF', title: input.brand || 'S',
  });
  if (input.brand && input.showLogo !== false) {
    ctx.fillStyle = '#FFFFFF';
    setFont(ctx, Math.max(13, unit * 0.3 * brandScale), 700, fontFamily);
    ctx.textAlign = rtl ? 'right' : 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(safeText(input.brand, 48), rtl ? logoX - 14 : logoX + logoSide + 14, logoY + 5, width * 0.32);
  }

  const title = safeText(input.title, 240);
  const summary = safeText(input.summary, 900);
  const topic = template.topic ? safeText(input.topic, 80) : '';
  const date = template.date ? safeText(input.date, 100) : '';
  const location = template.location ? safeText(input.location, 160) : '';
  const networks = template.networks && Array.isArray(input.networks) ? input.networks : [];
  const footerHeight = Math.max(unit * 1.65, 76);
  const qrSide = template.qr && input.url ? Math.min(Math.round(unit * 2.55), Math.round(height * 0.12), Math.round(width * 0.16)) : 0;
  const iconSide = Math.max(24, Math.round(unit * 0.82));
  const iconWidth = Math.min(networks.length, 8) * iconSide + Math.max(0, Math.min(networks.length, 8) - 1) * Math.max(5, Math.round(iconSide * 0.18));
  const meta = [date && { label: kind === 'event' ? 'DATE' : 'PUBLIÉ', value: date, fill: primary }, location && { label: 'LIEU', value: location, fill: secondary }].filter(Boolean);
  const metaHeight = meta.length ? Math.max(40, Math.round(unit * 1.05)) : 0;
  const metaY = height - pad - footerHeight - (meta.length ? metaHeight + Math.round(unit * 0.28) : 0);
  const startRatio = isStory ? 0.49 : isTall ? 0.43 : isWide ? 0.34 : 0.39;
  let cursorY = Math.round(height * startRatio);
  const textX = pad;
  const textWidth = width - pad * 2;

  if (topic) {
    setFont(ctx, Math.max(14, unit * 0.43), 800, fontFamily);
    const badgeWidth = Math.min(textWidth, Math.max(unit * 2.6, ctx.measureText(topic).width + unit * 1.05));
    const badgeHeight = Math.max(30, Math.round(unit * 0.68));
    const badgeX = rtl ? width - pad - badgeWidth : pad;
    ctx.fillStyle = contentAccent;
    ctx.fillRect(badgeX, cursorY, badgeWidth, badgeHeight);
    const railWidth = Math.max(4, Math.round(unit * 0.1));
    ctx.fillStyle = rtl ? secondary : primary;
    ctx.fillRect(rtl ? badgeX + badgeWidth - railWidth : badgeX, cursorY, railWidth, badgeHeight);
    ctx.fillStyle = contrastText(contentAccent);
    ctx.textAlign = rtl ? 'right' : 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(topic, rtl ? badgeX + badgeWidth - railWidth - 10 : badgeX + railWidth + 10, cursorY + badgeHeight / 2, badgeWidth - railWidth - 20);
    cursorY += badgeHeight + Math.round(unit * 0.32);
  }

  const titleSize = Math.max(28, Math.round(Math.min(width * 0.08, height * (isWide ? 0.075 : 0.065)) * clamp(Number(input.textScale) || 1, 0.65, 1.8)));
  if (title) {
    const titleHeight = drawTextBlock(ctx, title, textX, cursorY, textWidth, {
      size: titleSize, weight: 800, color: '#FFFFFF',
      maxLines: isStory || isTall ? 3 : isWide ? 2 : 3,
      lineHeight: 1.12, family: fontFamily, direction,
    });
    cursorY += titleHeight + Math.round(unit * 0.25);
  }
  if (summary) {
    const summaryHeight = drawTextBlock(ctx, summary, textX, cursorY, textWidth, {
      size: Math.max(17, Math.round(titleSize * 0.34)), weight: 400, color: '#FFFFFF',
      maxLines: isStory ? 3 : 2, lineHeight: 1.35, family: fontFamily, direction,
    });
    cursorY += summaryHeight;
  }

  if (meta.length) {
    const gap = Math.max(6, Math.round(unit * 0.16));
    const availableMeta = width - pad * 2 - (qrSide ? qrSide + gap : 0);
    const chipGap = Math.max(5, Math.round(unit * 0.14));
    const chipWidth = Math.floor((availableMeta - chipGap * (meta.length - 1)) / meta.length);
    meta.forEach((item, index) => {
      const logicalIndex = index;
      const x = rtl ? width - pad - chipWidth - logicalIndex * (chipWidth + chipGap) : pad + logicalIndex * (chipWidth + chipGap);
      drawInfoChip(ctx, item.label, item.value, x, metaY, chipWidth, {
        fill: item.fill, foreground: contrastText(item.fill), fontFamily, size: unit * 0.78,
        height: metaHeight, emphasized: true, direction,
      });
    });
  }

  const footerY = height - pad - footerHeight;
  const qrX = rtl ? pad : width - pad - qrSide;
  if (qrSide) renderQrCode(ctx, input.url, { x: qrX, y: footerY, width: qrSide, height: qrSide }, { quietZone: 4 });
  if (networks.length) {
    const side = Math.min(iconSide, footerHeight);
    const maxWidth = width - pad * 2 - (qrSide ? qrSide + pad * 0.5 : 0);
    const visibleWidth = Math.min(iconWidth, maxWidth);
    const x = rtl ? width - pad - visibleWidth : pad;
    renderSocialIcons(ctx, networks, { x, y: footerY + Math.max(0, (footerHeight - side) / 2), width: visibleWidth, height: side }, theme);
  }
}

function drawFlatBadge(ctx, text, x, y, maxWidth, options = {}) {
  if (!text || maxWidth <= 0) return 0;
  const { fill, foreground, fontFamily, size = 18, align = 'left' } = options;
  setFont(ctx, size, 800, fontFamily);
  const padX = Math.max(10, Math.round(size * 0.72));
  const height = Math.max(30, Math.round(size * 1.8));
  const width = Math.min(maxWidth, ctx.measureText(text).width + padX * 2);
  ctx.fillStyle = fill;
  ctx.fillRect(x, y, width, height);
  ctx.fillStyle = foreground;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(text, align === 'right' ? x + width - padX : x + padX, y + height / 2, width - padX * 2);
  return height;
}

async function drawBrandSignature(ctx, data) {
  const { x, y, availableWidth, height, primary, fontFamily, direction, input, logo } = data;
  if (input.showLogo === false) return;
  const rtl = direction === 'rtl';
  const side = Math.min(height, Math.round(height * 0.92));
  const logoX = rtl ? x + availableWidth - side : x;
  const brand = safeText(input.brand || '', 48);
  await renderLogo(ctx, logo, { x: logoX, y, width: side, height: side }, { primary, foreground: '#FFFFFF', title: brand || 'S' });
  if (!brand) return;
  const gap = Math.max(10, Math.round(height * 0.22));
  const brandX = rtl ? logoX - gap : logoX + side + gap;
  const textWidth = Math.max(0, availableWidth - side - gap);
  setFont(ctx, Math.max(14, Math.round(height * 0.42 * clamp(Number(input.brandScale) || 1, 0.5, 2))), 700, fontFamily);
  ctx.fillStyle = primary;
  ctx.textAlign = rtl ? 'right' : 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(brand, brandX, y + height / 2, textWidth);
}

function drawCardQr(ctx, url, x, y, side) {
  if (!url || side < 64) return;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(x - 6, y - 6, side + 12, side + 12);
  renderQrCode(ctx, url, { x, y, width: side, height: side });
}

function qrCorner(rect, side, pad, position = 'bottom-right') {
  const place = ['top-left', 'top-right', 'bottom-left', 'bottom-right'].includes(position) ? position : 'bottom-right';
  return {
    x: place.endsWith('left') ? rect.x + pad : rect.x + rect.width - pad - side,
    y: place.startsWith('top') ? rect.y + pad : rect.y + rect.height - pad - side,
  };
}

async function renderPhotoContentCard(ctx, data, variant = 'article') {
  const { width, height, theme, image, logo, input, template, contentAccent } = data;
  const { primary, secondary, accent, foreground, fontFamily, direction } = theme;
  const rtl = direction === 'rtl';
  const isStory = height >= width * 1.5;
  const isLandscape = width >= height * 1.3;
  const unit = Math.max(15, Math.round(Math.min(width, height) / (isStory ? 28 : 22)));
  const pad = Math.max(20, Math.round(width * (isLandscape ? 0.045 : 0.052)));
  const productImageRatio = isStory ? 0.48 : isLandscape ? 0.53 : 0.59;
  const photoRatio = variant === 'product' ? productImageRatio : isStory ? 0.38 : isLandscape ? 0.42 : 0.45;
  const photoHeight = Math.max(1, Math.round(height * photoRatio));

  // Flat, edge-to-edge composition: no grey mat, card inset, outline, or rounded corners.
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);
  if (image) drawCoverImage(ctx, image, { x: 0, y: 0, width, height: photoHeight });
  else {
    ctx.fillStyle = '#E6F4F8';
    ctx.fillRect(0, 0, width, photoHeight);
    ctx.fillStyle = secondary;
    ctx.globalAlpha = 0.12;
    ctx.fillRect(0, 0, width, photoHeight);
    ctx.globalAlpha = 1;
  }
  ctx.fillStyle = accent;
  ctx.fillRect(0, photoHeight - Math.max(5, Math.round(unit * 0.17)), width, Math.max(5, Math.round(unit * 0.17)));

  const topic = template.topic ? safeText(input.topic, 80) : '';
  if (variant === 'event') {
    const dateBadge = safeText(input.date, 64);
    const badgeY = Math.max(14, Math.round(height * 0.035));
    if (dateBadge) drawFlatBadge(ctx, dateBadge, pad, badgeY, width * 0.43, { fill: accent, foreground: contrastText(accent), fontFamily, size: Math.max(13, unit * 0.48) });
    if (topic) {
      setFont(ctx, Math.max(12, unit * 0.43), 800, fontFamily);
      const labelWidth = Math.min(width * 0.42, ctx.measureText(topic).width + unit * 1.6);
      drawFlatBadge(ctx, topic, width - pad - labelWidth, badgeY, labelWidth, { fill: '#1B2A4A', foreground: '#FFFFFF', fontFamily, size: Math.max(12, unit * 0.43), align: rtl ? 'left' : 'right' });
    }
  } else if (variant === 'product') {
    const price = safeText(input.price || input.priceLabel || '', 48);
    if (price) {
      setFont(ctx, Math.max(13, unit * 0.48), 800, fontFamily);
      const labelWidth = Math.min(width * 0.42, ctx.measureText(price).width + unit * 1.7);
      const priceX = rtl ? pad : width - pad - labelWidth;
      drawFlatBadge(ctx, price, priceX, pad, labelWidth, { fill: accent, foreground: contrastText(accent), fontFamily, size: Math.max(13, unit * 0.48), align: rtl ? 'left' : 'right' });
    }
  } else if (topic) {
    drawFlatBadge(ctx, topic, pad, pad, width * 0.72, { fill: contentAccent, foreground: contrastText(contentAccent), fontFamily, size: Math.max(13, unit * 0.48) });
  }

  let cursorY = photoHeight + Math.max(16, Math.round(height * 0.035));
  const footerHeight = Math.max(40, Math.round(Math.min(height * 0.085, width * 0.075)));
  const footerY = height - Math.max(18, Math.round(height * 0.035)) - footerHeight;
  const textX = pad;
  const textWidth = Math.max(80, width - pad * 2);
  if (variant === 'product' && topic) {
    const tagHeight = drawFlatBadge(ctx, topic, textX, cursorY, textWidth * 0.62, { fill: '#E6F4F8', foreground: primary, fontFamily, size: Math.max(12, unit * 0.42) });
    cursorY += tagHeight + Math.round(unit * 0.3);
  }
  if (variant !== 'event' && template.date && input.date) {
    setFont(ctx, Math.max(12, Math.round(unit * 0.43)), 500, fontFamily);
    ctx.fillStyle = '#64748B';
    ctx.textAlign = rtl ? 'right' : 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(safeText(input.date, 100), rtl ? textX + textWidth : textX, cursorY, textWidth);
    cursorY += Math.round(unit * 0.85);
  }
  if (variant === 'event' && input.location) {
    setFont(ctx, Math.max(13, Math.round(unit * 0.46)), 600, fontFamily);
    ctx.fillStyle = '#64748B';
    ctx.textAlign = rtl ? 'right' : 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(safeText(input.location, 160), rtl ? textX + textWidth : textX, cursorY, textWidth);
    cursorY += Math.round(unit * 0.9);
  }

  const title = safeText(input.title, 240);
  const summary = safeText(input.summary, 900);
  const layout = theme.visualLayout;
  const textScale = clamp((Number(input.textScale) || 1) * (Number(layout?.titleScale) || 1), 0.65, 2.2);
  const titleSize = Math.max(20, Math.round(Math.min(width * 0.05, (footerY - cursorY) * 0.17) * textScale));
  const titleLineLimit = isStory ? 4 : 3;
  const titleRoom = Math.max(titleSize * 1.1, footerY - cursorY - unit * 1.7);
  const maxTitleLines = Math.max(1, Math.min(titleLineLimit, Math.floor(titleRoom / (titleSize * 1.12))));
  const textAlign = layout?.textAlign === 'center' ? 'center' : layout?.textAlign === 'end' ? (rtl ? 'left' : 'right') : (rtl ? 'right' : 'left');
  if (layout) {
    const panelX = textX - unit * 0.3;
    const panelY = cursorY - unit * 0.3;
    const panelWidth = Math.min(width - panelX - pad * 0.4, textWidth + unit * 0.6);
    const panelHeight = Math.max(unit * 2, footerY - panelY + unit * 0.25);
    const panelRadius = layout.panelShape === 'square' ? 0 : layout.panelShape === 'pill' ? Math.min(panelWidth, panelHeight) / 2 : Math.min(unit * 0.5, panelHeight / 2);
    ctx.save();
    ctx.beginPath();
    if (panelRadius) roundedRectPath(ctx, panelX, panelY, panelWidth, panelHeight, panelRadius);
    else ctx.rect(panelX, panelY, panelWidth, panelHeight);
    ctx.fillStyle = theme.background;
    ctx.globalAlpha = layout.panelOpacity;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = primary;
    ctx.lineWidth = Math.max(1, unit * 0.035);
    ctx.stroke();
    ctx.restore();
  }
  const titleHeight = drawTextBlock(ctx, title, textX, cursorY, textWidth, {
    size: titleSize, weight: 800, color: foreground, maxLines: maxTitleLines,
    lineHeight: 1.12, family: fontFamily, direction, align: textAlign,
  });
  cursorY += titleHeight + Math.round(unit * 0.35);
  if (summary && cursorY < footerY) {
    const bodySize = Math.max(13, Math.round(titleSize * 0.36 * (Number(layout?.summaryScale) || 1)));
    const bodyLines = Math.max(1, Math.min(isStory ? 5 : 4, Math.floor((footerY - cursorY) / (bodySize * 1.38))));
    drawTextBlock(ctx, summary, textX, cursorY, textWidth, {
      size: bodySize, weight: 400, color: '#475569', maxLines: bodyLines,
      lineHeight: 1.38, family: fontFamily, direction, align: textAlign,
    });
  }
  await drawBrandSignature(ctx, { width, x: textX, y: footerY, availableWidth: textWidth, height: footerHeight, primary, foreground, fontFamily, direction, input, logo });

  if (template.qr && input.includeQr && input.url) {
    const qrSide = Math.max(64, Math.min(Math.round(unit * 2.3), Math.round(photoHeight * 0.23), Math.round(width * 0.18)));
    const qr = qrCorner({ x: 0, y: 0, width, height: photoHeight }, qrSide, pad, input.qrPosition);
    drawCardQr(ctx, input.url, qr.x, qr.y, qrSide);
  }
}

function drawServiceIcon(ctx, name, x, y, side, color) {
  const cx = x + side / 2;
  const cy = y + side / 2;
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(3, side * 0.055);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  let iconValue = name;
  if (iconValue && typeof iconValue === 'object') {
    iconValue = iconValue.name || iconValue.icon || iconValue.value || iconValue.key || '';
  } else if (typeof iconValue === 'string' && iconValue.trim().startsWith('{')) {
    try {
      const parsed = JSON.parse(iconValue);
      iconValue = parsed?.name || parsed?.icon || parsed?.value || parsed?.key || iconValue;
    } catch { /* keep a plain icon name */ }
  }
  const icon = safeText(iconValue || 'stethoscope', 48)
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .toLowerCase().replaceAll('_', '-').replaceAll(' ', '-');
  if (icon.includes('steth')) {
    ctx.beginPath(); ctx.moveTo(cx - side * .2, cy - side * .2); ctx.lineTo(cx - side * .2, cy + side * .02);
    ctx.arc(cx, cy + side * .02, side * .2, Math.PI, 0); ctx.lineTo(cx + side * .2, cy - side * .2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(cx, cy + side * .22); ctx.lineTo(cx, cy + side * .34); ctx.arc(cx + side * .11, cy + side * .34, side * .11, Math.PI, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(cx + side * .22, cy + side * .34, side * .055, 0, Math.PI * 2); ctx.fillStyle = color; ctx.fill();
  } else if (icon.includes('heart') || icon.includes('pulse') || icon.includes('activity')) {
    ctx.beginPath(); ctx.moveTo(x + side * .15, cy); ctx.lineTo(x + side * .34, cy); ctx.lineTo(x + side * .45, y + side * .28); ctx.lineTo(x + side * .58, y + side * .72); ctx.lineTo(x + side * .69, cy); ctx.lineTo(x + side * .85, cy); ctx.stroke();
  } else if (icon.includes('package') || icon.includes('box')) {
    ctx.strokeRect(x + side * .24, y + side * .28, side * .52, side * .48);
    ctx.beginPath(); ctx.moveTo(cx, y + side * .28); ctx.lineTo(cx, y + side * .76); ctx.moveTo(x + side * .24, y + side * .42); ctx.lineTo(cx, y + side * .54); ctx.lineTo(x + side * .76, y + side * .42); ctx.stroke();
  } else if (icon.includes('monitor')) {
    ctx.strokeRect(x + side * .18, y + side * .2, side * .64, side * .48);
    ctx.beginPath(); ctx.moveTo(cx, y + side * .68); ctx.lineTo(cx, y + side * .82); ctx.moveTo(x + side * .34, y + side * .83); ctx.lineTo(x + side * .66, y + side * .83); ctx.stroke();
  } else if (icon.includes('wrench')) {
    ctx.beginPath(); ctx.moveTo(x + side * .28, y + side * .72); ctx.lineTo(x + side * .65, y + side * .35); ctx.moveTo(x + side * .56, y + side * .24); ctx.lineTo(x + side * .76, y + side * .44); ctx.moveTo(x + side * .62, y + side * .3); ctx.lineTo(x + side * .78, y + side * .16); ctx.stroke();
  } else if (icon.includes('syringe')) {
    ctx.beginPath(); ctx.moveTo(x + side * .28, y + side * .7); ctx.lineTo(x + side * .68, y + side * .3); ctx.moveTo(x + side * .6, y + side * .23); ctx.lineTo(x + side * .75, y + side * .38); ctx.moveTo(x + side * .22, y + side * .76); ctx.lineTo(x + side * .33, y + side * .65); ctx.moveTo(x + side * .68, y + side * .3); ctx.lineTo(x + side * .82, y + side * .16); ctx.stroke();
  } else if (icon.includes('scan')) {
    ctx.beginPath(); ctx.moveTo(x + side * .38, y + side * .22); ctx.lineTo(x + side * .22, y + side * .22); ctx.lineTo(x + side * .22, y + side * .38); ctx.moveTo(x + side * .62, y + side * .22); ctx.lineTo(x + side * .78, y + side * .22); ctx.lineTo(x + side * .78, y + side * .38); ctx.moveTo(x + side * .22, y + side * .62); ctx.lineTo(x + side * .22, y + side * .78); ctx.lineTo(x + side * .38, y + side * .78); ctx.moveTo(x + side * .62, y + side * .78); ctx.lineTo(x + side * .78, y + side * .78); ctx.lineTo(x + side * .78, y + side * .62); ctx.stroke();
  } else if (icon.includes('truck')) {
    ctx.strokeRect(x + side * .16, y + side * .34, side * .43, side * .33);
    ctx.beginPath(); ctx.moveTo(x + side * .59, y + side * .43); ctx.lineTo(x + side * .74, y + side * .43); ctx.lineTo(x + side * .84, y + side * .55); ctx.lineTo(x + side * .84, y + side * .67); ctx.lineTo(x + side * .59, y + side * .67); ctx.stroke();
    ctx.beginPath(); ctx.arc(x + side * .34, y + side * .72, side * .07, 0, Math.PI * 2); ctx.arc(x + side * .7, y + side * .72, side * .07, 0, Math.PI * 2); ctx.stroke();
  } else if (icon.includes('users')) {
    ctx.beginPath(); ctx.arc(cx - side * .19, cy - side * .13, side * .11, 0, Math.PI * 2); ctx.arc(cx + side * .19, cy - side * .13, side * .11, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(cx - side * .2, cy + side * .2, side * .2, Math.PI, Math.PI * 2); ctx.arc(cx + side * .2, cy + side * .2, side * .2, Math.PI, Math.PI * 2); ctx.stroke();
  } else if (icon.includes('shopping-cart')) {
    ctx.beginPath(); ctx.moveTo(x + side * .18, y + side * .23); ctx.lineTo(x + side * .28, y + side * .23); ctx.lineTo(x + side * .39, y + side * .65); ctx.lineTo(x + side * .77, y + side * .65); ctx.lineTo(x + side * .84, y + side * .38); ctx.lineTo(x + side * .33, y + side * .38); ctx.stroke();
    ctx.beginPath(); ctx.arc(x + side * .45, y + side * .79, side * .055, 0, Math.PI * 2); ctx.arc(x + side * .73, y + side * .79, side * .055, 0, Math.PI * 2); ctx.stroke();
  } else if (icon.includes('briefcase')) {
    ctx.strokeRect(x + side * .17, y + side * .34, side * .66, side * .45);
    ctx.beginPath(); ctx.moveTo(x + side * .38, y + side * .34); ctx.lineTo(x + side * .38, y + side * .23); ctx.lineTo(x + side * .62, y + side * .23); ctx.lineTo(x + side * .62, y + side * .34); ctx.moveTo(x + side * .17, y + side * .5); ctx.lineTo(x + side * .83, y + side * .5); ctx.stroke();
  } else if (icon.includes('hospital')) {
    ctx.strokeRect(x + side * .2, y + side * .19, side * .6, side * .63);
    ctx.fillStyle = color; ctx.fillRect(x + side * .45, y + side * .29, side * .1, side * .32); ctx.fillRect(x + side * .34, y + side * .4, side * .32, side * .1);
    ctx.beginPath(); ctx.moveTo(x + side * .42, y + side * .82); ctx.lineTo(x + side * .42, y + side * .68); ctx.lineTo(x + side * .58, y + side * .68); ctx.lineTo(x + side * .58, y + side * .82); ctx.stroke();
  } else if (icon.includes('microscope')) {
    ctx.beginPath(); ctx.moveTo(x + side * .38, y + side * .2); ctx.lineTo(x + side * .57, y + side * .2); ctx.lineTo(x + side * .67, y + side * .42); ctx.lineTo(x + side * .53, y + side * .51); ctx.lineTo(x + side * .4, y + side * .3); ctx.moveTo(x + side * .53, y + side * .51); ctx.arc(x + side * .54, y + side * .62, side * .18, Math.PI * 1.5, Math.PI * .5, true); ctx.moveTo(x + side * .28, y + side * .79); ctx.lineTo(x + side * .76, y + side * .79); ctx.moveTo(x + side * .37, y + side * .69); ctx.lineTo(x + side * .67, y + side * .69); ctx.stroke();
  } else if (icon.includes('plus')) {
    ctx.fillStyle = color; ctx.fillRect(x + side * .42, y + side * .2, side * .16, side * .6); ctx.fillRect(x + side * .2, y + side * .42, side * .6, side * .16);
  } else {
    // Unknown CMS icon names still get a real, legible line glyph rather than
    // a colored tile or a text initial that can look like a square placeholder.
    ctx.beginPath();
    ctx.arc(cx, cy - side * 0.23, side * 0.11, 0, Math.PI * 2);
    ctx.arc(cx - side * 0.23, cy + side * 0.18, side * 0.11, 0, Math.PI * 2);
    ctx.arc(cx + side * 0.23, cy + side * 0.18, side * 0.11, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx, cy - side * 0.12); ctx.lineTo(cx - side * 0.17, cy + side * 0.1);
    ctx.lineTo(cx + side * 0.17, cy + side * 0.1); ctx.closePath(); ctx.stroke();
  }
}


async function renderServiceCard(ctx, data) {
  const { width, height, theme, logo, input } = data;
  const { primary, accent, foreground, fontFamily, direction } = theme;
  const rtl = direction === 'rtl';
  const pad = Math.round(Math.min(width, height) * 0.065);
  const unit = Math.max(18, Math.round(Math.min(width, height) / 18));
  ctx.fillStyle = '#FFFFFF'; ctx.fillRect(0, 0, width, height);
  const iconSide = Math.min(Math.round(unit * 2.6), Math.round(width * 0.22));
  const iconX = rtl ? width - pad - iconSide : pad;
  const iconY = Math.round(height * 0.12);
  if (String(input.icon || '').toLowerCase() !== 'none') {
    drawServiceIcon(ctx, input.icon, iconX, iconY, iconSide, primary);
  }
  ctx.fillStyle = '#E8F4F7';
  setFont(ctx, Math.round(Math.min(width, height) * 0.16), 900, fontFamily);
  ctx.textAlign = rtl ? 'left' : 'right'; ctx.textBaseline = 'top';
  ctx.fillText(safeText(input.number || '01', 12), rtl ? pad : width - pad, Math.round(height * 0.06));
  const textX = pad;
  const textWidth = width - pad * 2;
  const title = safeText(input.title, 240);
  const summary = safeText(input.summary, 900);
  let cursorY = Math.max(iconY + iconSide + Math.round(unit * 0.7), Math.round(height * 0.34));
  if (input.topic) {
    setFont(ctx, Math.max(13, unit * 0.45), 800, fontFamily);
    ctx.fillStyle = accent; ctx.textAlign = rtl ? 'right' : 'left'; ctx.textBaseline = 'top';
    ctx.fillText(safeText(input.topic, 80).toUpperCase(), rtl ? textX + textWidth : textX, cursorY, textWidth);
    cursorY += Math.round(unit * 0.9);
  }
  const footerHeight = Math.max(44, Math.round(unit * 1.9));
  const footerY = height - pad - footerHeight;
  const qrSide = input.includeQr && input.url ? Math.max(64, Math.round(unit * 2.35)) : 0;
  const qrPos = ['top-left', 'top-right', 'bottom-left', 'bottom-right'].includes(input.qrPosition) ? input.qrPosition : 'bottom-right';
  const qrOnLeft = qrPos.endsWith('left');
  const qrOnBottom = qrPos.startsWith('bottom');
  const signatureX = qrSide && qrOnBottom && qrOnLeft ? textX + qrSide + pad * 0.5 : textX;
  const signatureWidth = Math.max(80, textWidth - (qrSide && qrOnBottom ? qrSide + pad * 0.5 : 0));
  const titleSize = Math.max(22, Math.round(Math.min(width * 0.075, (footerY - cursorY) * 0.12) * clamp(Number(input.textScale) || 1, 0.65, 1.8)));
  const titleHeight = drawTextBlock(ctx, title, textX, cursorY, textWidth, { size: titleSize, weight: 800, color: foreground, maxLines: 3, lineHeight: 1.12, family: fontFamily, direction });
  cursorY += titleHeight + unit * 0.45;
  if (summary && cursorY < footerY) drawTextBlock(ctx, summary, textX, cursorY, textWidth, { size: Math.max(15, titleSize * 0.39), weight: 400, color: '#475569', maxLines: 4, lineHeight: 1.42, family: fontFamily, direction });
  await drawBrandSignature(ctx, { x: signatureX, y: footerY, availableWidth: signatureWidth, height: footerHeight, primary, foreground, fontFamily, direction, input, logo });
  if (qrSide) {
    const qr = qrCorner({ x: 0, y: 0, width, height }, qrSide, pad, qrPos);
    drawCardQr(ctx, input.url, qr.x, qr.y, qrSide);
  }
}

async function renderImmersiveCover(ctx, data) {
  const { width, height, theme, image, logo, input, template } = data;
  const { primary, secondary, foreground, fontFamily, direction } = theme;
  const rtl = direction === 'rtl';
  const pad = Math.round(Math.min(width, height) * 0.055);
  const headerHeight = Math.max(68, Math.round(height * 0.13));
  ctx.fillStyle = '#FFFFFF'; ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = '#FFFFFF'; ctx.fillRect(0, 0, width, headerHeight);
  const logoSide = Math.round(headerHeight * 0.62);
  const logoX = rtl ? width - pad - logoSide : pad;
  const brand = safeText(input.brand || '', 48);
  await renderLogo(ctx, logo, { x: logoX, y: (headerHeight - logoSide) / 2, width: logoSide, height: logoSide }, { primary, foreground: '#FFFFFF', title: brand || 'S' });
  setFont(ctx, Math.max(16, headerHeight * 0.27), 800, fontFamily);
  ctx.fillStyle = foreground; ctx.textAlign = rtl ? 'right' : 'left'; ctx.textBaseline = 'middle';
  ctx.fillText(brand, rtl ? logoX - pad * .25 : logoX + logoSide + pad * .25, headerHeight * .42, width * .7);
  const subline = safeText(input.brandSubtitle || "L’excellence médicale à votre service", 72);
  setFont(ctx, Math.max(11, headerHeight * .14), 400, fontFamily); ctx.fillStyle = '#64748B'; ctx.textBaseline = 'top';
  ctx.fillText(subline, rtl ? logoX - pad * .25 : logoX + logoSide + pad * .25, headerHeight * .57, width * .7);

  const imageY = headerHeight;
  const imageHeight = height - headerHeight;
  if (image) drawCoverImage(ctx, image, { x: 0, y: imageY, width, height: imageHeight });
  else { ctx.fillStyle = primary; ctx.fillRect(0, imageY, width, imageHeight); }
  const shade = ctx.createLinearGradient(0, imageY + imageHeight * 0.12, 0, height);
  shade.addColorStop(0, 'rgba(11, 13, 16, 0.12)'); shade.addColorStop(1, 'rgba(11, 13, 16, 0.82)');
  ctx.fillStyle = shade; ctx.fillRect(0, imageY, width, imageHeight);
  const textX = pad; const textWidth = width - pad * 2;
  let cursorY = imageY + imageHeight * 0.31;
  if (template.topic && input.topic) {
    const badgeHeight = drawFlatBadge(ctx, safeText(input.topic, 80).toUpperCase(), textX, cursorY, textWidth * .78, { fill: secondary, foreground: contrastText(secondary), fontFamily, size: Math.max(13, height * .018) });
    cursorY += badgeHeight + Math.round(height * .025);
  }
  const titleSize = Math.max(28, Math.round(Math.min(width * .075, height * .07) * clamp(Number(input.textScale) || 1, .65, 1.8)));
  const titleHeight = drawTextBlock(ctx, safeText(input.title, 240), textX, cursorY, textWidth, { size: titleSize, weight: 900, color: '#FFFFFF', maxLines: height > width * 1.2 ? 4 : 3, lineHeight: 1.08, family: fontFamily, direction });
  cursorY += titleHeight + Math.round(titleSize * .3);
  if (input.summary) drawTextBlock(ctx, safeText(input.summary, 900), textX, cursorY, textWidth, { size: Math.max(16, titleSize * .32), weight: 400, color: '#FFFFFF', maxLines: 3, lineHeight: 1.35, family: fontFamily, direction });
  const metaLine = [safeText(input.author, 64), template.date ? safeText(input.date, 100) : ''].filter(Boolean).join('  ·  ');
  if (metaLine) {
    setFont(ctx, Math.max(14, height * .018), 600, fontFamily); ctx.fillStyle = '#FFFFFF'; ctx.textAlign = rtl ? 'right' : 'left'; ctx.textBaseline = 'bottom';
    ctx.fillText(metaLine, rtl ? width - pad : pad, height - pad, Math.max(120, textWidth - (input.includeQr && input.url ? 110 : 0)));
  }
  if (input.includeQr && input.url) {
    const qrSide = 80;
    const qr = qrCorner({ x: 0, y: 0, width, height }, qrSide, pad, input.qrPosition);
    drawCardQr(ctx, input.url, qr.x, qr.y, qrSide);
  }
}

async function renderSplitBanner(ctx, data) {
  const { width, height, theme, image, logo, input, template } = data;
  const { primary, accent, foreground, fontFamily, direction } = theme;
  const rtl = direction === 'rtl';
  const isLandscape = width >= height * 1.25;
  const photoWidth = isLandscape ? Math.round(width * .49) : width;
  const photoHeight = isLandscape ? height : Math.round(height * (height > width * 1.3 ? .38 : .44));
  const panelX = isLandscape ? (rtl ? 0 : photoWidth) : 0;
  const panelY = isLandscape ? 0 : photoHeight;
  const panelWidth = isLandscape ? width - photoWidth : width;
  const panelHeight = isLandscape ? height : height - photoHeight;
  const photoX = isLandscape && rtl ? width - photoWidth : 0;
  ctx.fillStyle = '#FFFFFF'; ctx.fillRect(0, 0, width, height);
  if (image) drawCoverImage(ctx, image, { x: photoX, y: 0, width: photoWidth, height: photoHeight });
  else { ctx.fillStyle = '#E6F4F8'; ctx.fillRect(photoX, 0, photoWidth, photoHeight); }
  ctx.fillStyle = accent; ctx.fillRect(isLandscape ? (rtl ? panelWidth - 6 : panelX) : 0, isLandscape ? 0 : photoHeight - 6, isLandscape ? 6 : width, isLandscape ? height : 6);
  const pad = Math.max(20, Math.round(Math.min(panelWidth, panelHeight) * .07));
  const textX = panelX + pad; const textWidth = panelWidth - pad * 2;
  let cursorY = panelY + pad;
  if (template.topic && input.topic) {
    setFont(ctx, Math.max(13, panelWidth * .025), 800, fontFamily); ctx.fillStyle = accent; ctx.textAlign = rtl ? 'right' : 'left'; ctx.textBaseline = 'top';
    ctx.fillText(safeText(input.topic, 80).toUpperCase(), rtl ? textX + textWidth : textX, cursorY, textWidth); cursorY += panelHeight * .13;
  }
  const footerHeight = Math.max(40, Math.round(Math.min(panelHeight * .12, panelWidth * .12)));
  const footerY = panelY + panelHeight - pad - footerHeight;
  const titleSize = Math.max(22, Math.round(Math.min(panelWidth * .075, panelHeight * .12) * clamp(Number(input.textScale) || 1, .65, 1.8)));
  const titleHeight = drawTextBlock(ctx, safeText(input.title, 240), textX, cursorY, textWidth, { size: titleSize, weight: 800, color: foreground, maxLines: isLandscape ? 4 : 3, lineHeight: 1.12, family: fontFamily, direction });
  cursorY += titleHeight + titleSize * .38;
  if (input.summary && cursorY < footerY) drawTextBlock(ctx, safeText(input.summary, 900), textX, cursorY, textWidth, { size: Math.max(14, titleSize * .36), weight: 400, color: '#475569', maxLines: isLandscape ? 5 : 3, lineHeight: 1.42, family: fontFamily, direction });
  const qrSide = input.includeQr && input.url ? Math.max(64, Math.round(Math.min(footerHeight, width * 0.07))) : 0;
  const qrPos = ['top-left', 'top-right', 'bottom-left', 'bottom-right'].includes(input.qrPosition) ? input.qrPosition : 'bottom-right';
  const qrOnLeft = qrPos.endsWith('left');
  const qrOnBottom = qrPos.startsWith('bottom');
  const signatureX = qrSide && qrOnBottom && qrOnLeft ? textX + qrSide + pad * 0.4 : textX;
  const signatureWidth = Math.max(80, textWidth - (qrSide && qrOnBottom ? qrSide + pad * 0.4 : 0));
  await drawBrandSignature(ctx, { x: signatureX, y: footerY, availableWidth: signatureWidth, height: footerHeight, primary, foreground, fontFamily, direction, input, logo });
  if (qrSide) {
    const qr = qrCorner({ x: panelX, y: panelY, width: panelWidth, height: panelHeight }, qrSide, pad, qrPos);
    drawCardQr(ctx, input.url, qr.x, qr.y, qrSide);
  }
}
async function renderNoImageLayout(ctx, data) {
  const { width, height, theme, logo, input, template, kind, contentAccent } = data;
  const { primary, secondary, accent, foreground, fontFamily, direction } = theme;
  const rtl = direction === 'rtl';
  const blocks = theme.blockComposition;
  const pad = Math.round(Math.min(width, height) * 0.06);
  const unit = Math.max(18, Math.round(Math.min(width, height) / 18));
  const logoScale = clamp(Number(input.logoScale) || 1, 0.4, 2.5);
  const brandScale = clamp(Number(input.brandScale) || 1, 0.5, 2);
  const title = safeText(input.title, 240);
  const summary = safeText(input.summary, 900);
  const topic = template.topic ? safeText(input.topic, 80) : '';
  const date = template.date ? safeText(input.date, 100) : '';
  const location = template.location ? safeText(input.location, 160) : '';
  const networks = template.networks && Array.isArray(input.networks) ? input.networks : [];
  const footerHeight = Math.max(unit * 1.6, 72);
  const qrSide = template.qr && input.url ? Math.min(Math.round(unit * 2.55), Math.round(height * 0.12), Math.round(width * 0.16)) : 0;
  const metadata = [date && { label: kind === 'event' ? 'DATE' : 'PUBLIÉ', value: date, color: primary }, location && { label: 'LIEU', value: location, color: secondary }].filter(Boolean);
  const metadataHeight = metadata.length ? Math.max(38, Math.round(unit * (blocks ? 1.05 : 0.85))) : 0;
  const footerY = height - pad - footerHeight;
  const metadataY = footerY - (metadata.length ? metadataHeight + Math.round(unit * 0.3) : 0);
  const headerHeight = Math.max(Math.round(height * 0.14), unit * 2.1);
  const logoSide = Math.max(32, Math.round(unit * 1.25 * logoScale));
  const logoX = rtl ? width - pad - logoSide : pad;
  const logoY = Math.round((headerHeight - logoSide) / 2);

  if (blocks) {
    // Layered, non-rounded color panels and a compact geometric mark replace the photo.
    ctx.fillStyle = primary;
    ctx.fillRect(0, 0, width, headerHeight);
    ctx.fillStyle = secondary;
    ctx.fillRect(rtl ? 0 : width - Math.round(width * 0.24), 0, Math.round(width * 0.24), headerHeight);
    ctx.fillStyle = accent;
    ctx.fillRect(rtl ? width - Math.round(width * 0.12) : 0, headerHeight, Math.round(width * 0.12), Math.round(height * 0.14));
    const unitSq = Math.max(7, Math.round(unit * 0.3));
    const motifX = rtl ? pad : width - pad - unitSq * 3;
    for (let row = 0; row < 2; row += 1) {
      for (let col = 0; col < 3; col += 1) {
        if ((row + col) % 2 === 0) {
          ctx.fillStyle = [primary, secondary, accent][(row + col) % 3];
          ctx.fillRect(motifX + col * unitSq, headerHeight + pad + row * unitSq, unitSq, unitSq);
        }
      }
    }
    const lightSurface = contrastText(theme.background) === '#0B0D10';
    ctx.fillStyle = theme.transparent
      ? (lightSurface ? 'rgba(255, 255, 255, 0.92)' : 'rgba(11, 13, 16, 0.88)')
      : (lightSurface ? 'rgba(255, 255, 255, 0.96)' : 'rgba(11, 13, 16, 0.92)');
    ctx.fillRect(pad, headerHeight + Math.round(unit * 0.5), width - pad * 2, height - headerHeight - pad * 1.5);
    ctx.fillStyle = accent;
    ctx.fillRect(rtl ? width - pad - 7 : pad, headerHeight + Math.round(unit * 0.5), 7, height - headerHeight - pad * 1.5);
  } else {
    // The no-block variant stays open: a single fine rule and typographic hierarchy only.
    ctx.fillStyle = contentAccent;
    ctx.fillRect(rtl ? width - pad - 4 : pad, Math.round(height * 0.27), 4, Math.round(height * 0.46));
  }

  if (input.showLogo !== false) {
    await renderLogo(ctx, logo, { x: logoX, y: logoY, width: logoSide, height: logoSide }, {
      primary: blocks ? '#FFFFFF' : primary,
      foreground: blocks ? primary : foreground,
      title: input.brand || 'S',
    });
  }
  if (input.brand && input.showLogo !== false) {
    ctx.fillStyle = blocks ? '#FFFFFF' : foreground;
    setFont(ctx, Math.max(13, unit * 0.3 * brandScale), 700, fontFamily);
    ctx.textAlign = rtl ? 'right' : 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(safeText(input.brand, 48), rtl ? logoX - unit * 0.35 : logoX + logoSide + unit * 0.35, headerHeight / 2, width * 0.35);
  }

  const textX = pad + (blocks && !rtl ? unit * 0.55 : 0);
  const textWidth = width - pad * 2 - (blocks ? unit * 0.55 : 0);
  const startY = headerHeight + Math.round(unit * (blocks ? 1.05 : 1.1));
  const textBottom = metadata.length ? metadataY - Math.round(unit * 0.35) : footerY - Math.round(unit * 0.35);
  ctx.save();
  ctx.beginPath();
  ctx.rect(pad, startY, width - pad * 2, Math.max(0, textBottom - startY));
  ctx.clip();
  let cursorY = startY;
  if (topic) {
    if (blocks) {
      setFont(ctx, Math.max(14, unit * 0.42), 800, fontFamily);
      const badgeWidth = Math.min(textWidth, Math.max(unit * 2.4, ctx.measureText(topic).width + unit));
      const badgeHeight = Math.max(28, Math.round(unit * 0.67));
      const badgeX = rtl ? width - pad - badgeWidth : textX;
      ctx.fillStyle = contentAccent;
      ctx.fillRect(badgeX, cursorY, badgeWidth, badgeHeight);
      ctx.fillStyle = accent;
      ctx.fillRect(rtl ? badgeX + badgeWidth - 5 : badgeX, cursorY, 5, badgeHeight);
      ctx.fillStyle = contrastText(contentAccent);
      ctx.textAlign = rtl ? 'right' : 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(topic, rtl ? badgeX + badgeWidth - 14 : badgeX + 14, cursorY + badgeHeight / 2, badgeWidth - 25);
      cursorY += badgeHeight + Math.round(unit * 0.35);
    } else {
      ctx.fillStyle = contentAccent;
      setFont(ctx, Math.max(14, unit * 0.48), 800, fontFamily);
      ctx.textAlign = rtl ? 'right' : 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(topic.toUpperCase(), rtl ? width - pad : pad, cursorY);
      cursorY += unit * 0.9;
    }
  }

  const titleSize = Math.max(28, Math.round(Math.min(width * (blocks ? 0.073 : 0.078), height * 0.082) * clamp(Number(input.textScale) || 1, 0.65, 1.8)));
  if (title) {
    const titleHeight = drawTextBlock(ctx, title, textX, cursorY, textWidth, {
      size: titleSize, weight: 800, color: foreground, maxLines: 3,
      lineHeight: 1.12, family: fontFamily, direction,
    });
    cursorY += titleHeight + Math.round(unit * 0.34);
  }
  if (summary) {
    const summaryHeight = drawTextBlock(ctx, summary, textX, cursorY, textWidth, {
      size: Math.max(16, Math.round(titleSize * 0.35)), weight: 400, color: foreground,
      maxLines: 3, lineHeight: 1.38, family: fontFamily, direction,
    });
    cursorY += summaryHeight;
  }
  ctx.restore();
  if (metadata.length) {
    const gap = Math.max(6, Math.round(unit * 0.16));
    const available = width - pad * 2 - (qrSide ? qrSide + gap : 0);
    const cellGap = Math.max(5, Math.round(unit * 0.12));
    const cellWidth = Math.floor((available - cellGap * (metadata.length - 1)) / metadata.length);
    metadata.forEach((item, index) => {
      const x = rtl ? width - pad - cellWidth - index * (cellWidth + cellGap) : pad + index * (cellWidth + cellGap);
      if (blocks) {
        ctx.fillStyle = item.color;
        ctx.fillRect(x, metadataY, cellWidth, metadataHeight);
        drawInfoChip(ctx, item.label, item.value, x, metadataY, cellWidth, {
          fill: item.color, foreground: contrastText(item.color), fontFamily,
          size: unit * 0.78, height: metadataHeight, emphasized: true, direction,
        });
      } else if (index === 0) {
        const label = metadata.map(({ value }) => value).join('  ·  ');
        drawTextBlock(ctx, label, pad, metadataY, width - pad * 2 - (qrSide ? qrSide + gap : 0), {
          size: Math.max(14, unit * 0.38), weight: 700, color: contentAccent,
          maxLines: 2, family: fontFamily, direction,
        });
      }
    });
  }

  const qrX = rtl ? pad : width - pad - qrSide;
  if (qrSide) renderQrCode(ctx, input.url, { x: qrX, y: footerY, width: qrSide, height: qrSide }, { quietZone: 4 });
  if (networks.length) {
    const iconSide = Math.min(Math.max(24, Math.round(unit * 0.82)), footerHeight);
    const gap = Math.max(5, Math.round(iconSide * 0.18));
    const rowWidth = Math.min(width - pad * 2 - (qrSide ? qrSide + gap : 0), Math.min(networks.length, 8) * iconSide + Math.max(0, Math.min(networks.length, 8) - 1) * gap);
    renderSocialIcons(ctx, networks, { x: rtl ? width - pad - rowWidth : pad, y: footerY + Math.max(0, (footerHeight - iconSide) / 2), width: rowWidth, height: iconSide }, theme);
  }
}

function drawInfoChip(ctx, label, value, x, y, width, options) {
  if (!value) return 0;
  const { fill, foreground, fontFamily, size, height, emphasized, direction = 'ltr' } = options;
  ctx.fillStyle = fill;
  ctx.fillRect(x, y, width, height);
  ctx.fillStyle = foreground;
  setFont(ctx, Math.max(12, size * 0.36), 800, fontFamily);
  ctx.textBaseline = 'top';
  const rtl = direction === 'rtl';
  ctx.textAlign = rtl ? 'right' : 'left';
  ctx.fillText(label.toUpperCase(), rtl ? x + width - 12 : x + 12, y + 7, width - 24);
  drawTextBlock(ctx, value, x + 12, y + Math.max(24, height * 0.38), width - 24, {
    size: Math.max(14, size * (emphasized ? 0.48 : 0.4)), weight: emphasized ? 800 : 600,
    color: foreground, maxLines: 2, family: fontFamily, direction,
  });
  return height;
}

function roundedRectPath(ctx, x, y, width, height, radius) {
  const r = Math.max(0, Math.min(radius, width / 2, height / 2));
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + width - r, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + r);
  ctx.lineTo(x + width, y + height - r);
  ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
  ctx.lineTo(x + r, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function glassAlpha(color, alpha) {
  const match = String(color || '').match(/rgba?\((\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
  return match ? `rgba(${match[1]}, ${match[2]}, ${match[3]}, ${alpha})` : `rgba(22, 158, 201, ${alpha})`;
}

function drawGlassPanel(ctx, blurredBackdrop, rect, options = {}) {
  const { primary, secondary } = options;
  const shape = ['square', 'pill'].includes(options.shape) ? options.shape : 'rounded';
  const radius = shape === 'square' ? 0 : shape === 'pill'
    ? Math.min(rect.width, rect.height) / 2
    : Math.min(rect.radius || 28, rect.width * 0.08, rect.height * 0.16);
  const path = (x, y, width, height, cornerRadius = radius) => cornerRadius > 0
    ? roundedRectPath(ctx, x, y, width, height, Math.min(cornerRadius, width / 2, height / 2))
    : ctx.rect(x, y, width, height);
  ctx.save();
  path(rect.x, rect.y, rect.width, rect.height);
  ctx.clip();
  if (blurredBackdrop) ctx.drawImage(blurredBackdrop, rect.x, rect.y, rect.width, rect.height, rect.x, rect.y, rect.width, rect.height);
  ctx.globalAlpha = Number.isFinite(options.opacity) ? options.opacity : 1;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.18)';
  ctx.fillRect(rect.x, rect.y, rect.width, rect.height);
  const tint = ctx.createLinearGradient(rect.x, rect.y, rect.x + rect.width, rect.y + rect.height);
  tint.addColorStop(0, glassAlpha(primary, 0.16));
  tint.addColorStop(1, glassAlpha(secondary, 0.12));
  ctx.fillStyle = tint;
  ctx.fillRect(rect.x, rect.y, rect.width, rect.height);
  ctx.restore();
  ctx.save();
  path(rect.x + 1, rect.y + 1, rect.width - 2, rect.height - 2);
  ctx.strokeStyle = 'rgba(255,255,255,0.58)';
  ctx.lineWidth = Math.max(1, Math.min(3, rect.width * 0.002));
  ctx.stroke();
  ctx.strokeStyle = primary;
  ctx.globalAlpha = 0.75;
  ctx.lineWidth = Math.max(2, rect.width * 0.004);
  ctx.beginPath();
  ctx.moveTo(rect.x + radius, rect.y + 2);
  ctx.lineTo(rect.x + rect.width * 0.34, rect.y + 2);
  ctx.stroke();
  ctx.globalAlpha = 1;
  ctx.restore();
  ctx.save();
  ctx.shadowColor = secondary;
  ctx.shadowBlur = Math.max(8, rect.width * 0.018);
  ctx.strokeStyle = 'rgba(255,255,255,0.12)';
  path(rect.x + 1, rect.y + 1, rect.width - 2, rect.height - 2);
  ctx.stroke();
  ctx.restore();
}

function glassRect(position, width, height, panelWidth, panelHeight, pad) {
  const p = ['top-left', 'top-right', 'bottom-left', 'bottom-right', 'center'].includes(position) ? position : 'bottom-left';
  return {
    x: p.endsWith('right') ? width - pad - panelWidth : p === 'center' ? (width - panelWidth) / 2 : pad,
    y: p.startsWith('bottom') ? height - pad - panelHeight : p === 'center' ? (height - panelHeight) / 2 : pad,
    width: panelWidth,
    height: panelHeight,
    radius: Math.max(20, Math.min(width, height) * 0.035),
  };
}

function drawGlassText(ctx, text, rect, options = {}) {
  if (!text) return 0;
  const { fontFamily, foreground, direction } = options;
  const pad = Math.max(14, Math.round(Math.min(rect.width, rect.height) * 0.09));
  const rtl = direction === 'rtl';
  const x = rect.x + pad;
  const width = rect.width - pad * 2;
  const size = options.size;
  const alignment = options.align || 'start';
  setFont(ctx, size, options.weight || 700, fontFamily);
  const lines = wrapText(ctx, text, width, options.maxLines || 3);
  ctx.fillStyle = foreground;
  ctx.textAlign = alignment === 'center' ? 'center' : alignment === 'end' ? (rtl ? 'left' : 'right') : (rtl ? 'right' : 'left');
  ctx.textBaseline = 'top';
  const anchorX = alignment === 'center' ? x + width / 2 : alignment === 'end' ? (rtl ? x : x + width) : (rtl ? x + width : x);
  lines.forEach((line, index) => ctx.fillText(line, anchorX, rect.y + pad + index * size * (options.lineHeight || 1.2), width));
  return lines.length * size * (options.lineHeight || 1.2);
}

function drawGlassDecor(ctx, width, height, theme, style) {
  const primary = theme.primary;
  const secondary = theme.secondary;
  const pad = Math.round(Math.min(width, height) * 0.025);
  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = Math.max(1, Math.min(width, height) * 0.0012);
  roundedRectPath(ctx, pad, pad, width - pad * 2, height - pad * 2, Math.min(width, height) * 0.035);
  ctx.stroke();
  ctx.strokeStyle = theme.secondary;
  ctx.globalAlpha = 0.34;
  ctx.beginPath();
  ctx.moveTo(width * 0.78, 0);
  ctx.lineTo(width, height * 0.22);
  ctx.moveTo(0, height * 0.76);
  ctx.lineTo(width * 0.24, height);
  ctx.stroke();
  ctx.globalAlpha = 1;
  if (style === 'collage') {
    // Layered translucent panes echo the reference's modular, overlapping panels.
    ctx.fillStyle = glassAlpha(primary, 0.22);
    ctx.fillRect(0, 0, width * 0.055, height * 0.23);
    ctx.fillStyle = glassAlpha(secondary, 0.2);
    ctx.fillRect(width * 0.83, height * 0.68, width * 0.17, height * 0.24);
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fillRect(width * 0.72, height * 0.08, width * 0.025, height * 0.72);
  }
  ctx.restore();
}

async function renderGlassComposition(ctx, data) {
  const { width, height, theme, image, logo, input } = data;
  const { primary, secondary, accent, foreground, fontFamily, direction } = theme;
  const visualLayout = theme.visualLayout || {};
  const panelOptions = { primary, secondary, shape: visualLayout.panelShape, opacity: visualLayout.panelOpacity };
  const rtl = direction === 'rtl';
  const tall = height > width * 1.15;
  const story = height > width * 1.5;
  const wide = width > height * 1.25;
  const pad = Math.round(Math.min(width, height) * (story ? 0.055 : 0.045));
  const unit = Math.max(16, Math.round(Math.min(width, height) / (story ? 26 : 21)));

  if (image) drawCoverImage(ctx, image, { x: 0, y: 0, width, height });
  else {
    const gradient = ctx.createLinearGradient(0, 0, width, height);
    gradient.addColorStop(0, theme.background);
    gradient.addColorStop(0.55, secondary);
    gradient.addColorStop(1, primary);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, width, height);
  }
  const shade = ctx.createLinearGradient(0, 0, width * 0.8, height);
  shade.addColorStop(0, 'rgba(4, 28, 48, 0.10)');
  shade.addColorStop(1, 'rgba(4, 28, 48, 0.58)');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, width, height);

  const backdrop = createCanvas(width, height);
  const backdropCtx = backdrop.getContext('2d');
  const requestedBlur = theme.glassBlur ?? Math.max(10, unit * 0.55);
  const glassBlur = input.effect === 'glassmorphism' ? Math.max(26, requestedBlur) : requestedBlur;
  backdropCtx.filter = `blur(${glassBlur}px)`;
  backdropCtx.drawImage(ctx.canvas, -unit, -unit, width + unit * 2, height + unit * 2);
  backdropCtx.filter = 'none';
  drawGlassDecor(ctx, width, height, theme, theme.glassComposition);

  const logoPosition = visualLayout.logoPosition || theme.glassLogoPosition || 'top-right';
  const logoW = Math.min(width * (tall ? 0.28 : 0.23), Math.max(124, unit * 5.1)) * clamp(Number(input.logoScale) || 1, 0.5, 2.5);
  const logoH = Math.max(unit * 1.45, logoW * 0.34);
  const logoRect = glassRect(logoPosition, width, height, logoW + unit * 0.72, logoH + unit * 0.58, pad);
  if (input.showLogo !== false) {
    if (theme.glassLogoPanel) drawGlassPanel(ctx, backdrop, logoRect, panelOptions);
    const inner = { x: logoRect.x + unit * 0.3, y: logoRect.y + unit * 0.25, width: logoW * 0.34, height: logoH };
    await renderLogo(ctx, logo, inner, { primary, foreground, title: input.brand || 'S' });
    const brand = safeText(input.brand || '', 48);
    if (brand) {
      setFont(ctx, Math.max(14, unit * 0.56 * clamp(Number(input.brandScale) || 1, 0.5, 2)), 700, fontFamily);
      ctx.fillStyle = foreground;
      ctx.textAlign = rtl ? 'right' : 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(brand, rtl ? logoRect.x + logoRect.width - unit * 0.3 : inner.x + inner.width + unit * 0.2, logoRect.y + logoRect.height / 2, logoW * 0.58);
    }
  }

  const title = safeText(input.title, 240);
  const summary = safeText(input.summary, 900);
  const topic = safeText(input.topic, 80);
  const date = safeText(input.date, 100);
  const location = safeText(input.location, 160);
  const variant = theme.glassComposition || 'article-simple';
  const complex = variant.endsWith('complex') || variant === 'collage';
  const titleScale = clamp((Number(input.textScale) || 1) * (Number(visualLayout.titleScale) || 1), 0.65, 2.2);
  const contentWidth = Math.min(width * (story ? 0.86 : wide ? 0.53 : 0.72), width - pad * 2);
  const titleSize = Math.max(24, Math.round(Math.min(unit * (story ? 1.55 : 1.8), contentWidth * 0.105) * titleScale));
  const summarySize = Math.max(15, Math.round(titleSize * 0.36 * (Number(visualLayout.summaryScale) || 1)));
  setFont(ctx, titleSize, 800, fontFamily);
  const titleLines = wrapText(ctx, title, contentWidth - unit * 1.1, story ? 4 : 3);
  const titleHeight = titleLines.length * titleSize * 1.1;
  setFont(ctx, summarySize, 500, fontFamily);
  const summaryLines = summary ? wrapText(ctx, summary, contentWidth - unit * 1.1, story ? 4 : 3) : [];
  const summaryHeight = summaryLines.length * summarySize * 1.35;
  const meta = [];
  if (variant === 'event' || (complex && variant.startsWith('article'))) {
    if (date) meta.push({ label: variant === 'event' ? 'DATE' : 'PUBLIÉ', value: date });
    if (location && variant === 'event') meta.push({ label: 'LIEU', value: location });
    if (variant.startsWith('article') && input.author) meta.push({ label: 'AUTEUR', value: safeText(input.author, 64) });
  }
  if (variant.startsWith('product')) {
    const price = safeText(input.price || input.priceLabel, 64);
    if (price && variant.endsWith('complex')) meta.push({ label: 'PRIX', value: price });
    if (variant.endsWith('complex')) {
      if (input.sku) meta.push({ label: 'RÉFÉRENCE', value: safeText(input.sku, 48) });
      if (input.stock) meta.push({ label: 'DISPONIBILITÉ', value: safeText(input.stock, 48) });
      if (input.category || topic) meta.push({ label: 'CATÉGORIE', value: safeText(input.category || topic, 64) });
    }
  } else if (topic && (complex || variant === 'event')) {
    meta.unshift({ label: 'THÈME', value: topic });
  }
  const metaHeight = meta.length ? Math.min(unit * 2.1, Math.max(unit * 1.25, (width - pad * 2) / 2.8)) : 0;
  const gap = unit * 0.48;
  const topicBadgeHeight = topic && complex && variant !== 'event' ? unit * 0.78 : 0;
  const summaryPosition = visualLayout.summaryPosition || theme.glassSummaryPosition || 'auto';
  const mainPanelHeight = Math.max(unit * 2.5, unit * 0.75 + topicBadgeHeight + titleHeight + (summaryPosition === 'auto' ? (summaryHeight ? gap + summaryHeight : 0) : 0) + (meta.length && summaryPosition === 'auto' ? gap + metaHeight : 0) + unit * 0.8);
  const titlePosition = visualLayout.panelPosition || theme.glassTitlePosition || 'bottom-left';
  const titleRect = glassRect(titlePosition, width, height, contentWidth, mainPanelHeight, pad);
  drawGlassPanel(ctx, backdrop, titleRect, panelOptions);
  let cursorY = titleRect.y + unit * 0.55;
  if (topic && complex && variant !== 'event') {
    const badgeWidth = Math.min(titleRect.width - unit, unit * 0.8 + topic.length * unit * 0.27);
    const badgeX = rtl ? titleRect.x + titleRect.width - unit * 0.45 - badgeWidth : titleRect.x + unit * 0.45;
    ctx.fillStyle = accent;
    roundedRectPath(ctx, badgeX, cursorY, badgeWidth, unit * 0.58, unit * 0.2);
    ctx.fill();
    drawTextBlock(ctx, topic, { x: badgeX + unit * 0.18, y: cursorY + unit * 0.13, width: badgeWidth - unit * 0.36, height: unit * 0.4 }, { size: Math.max(12, unit * 0.34), weight: 800, color: contrastText(accent), fontFamily, direction, maxLines: 1 });
    cursorY += unit * 0.78;
  }
  const titleArea = { x: titleRect.x + unit * 0.45, y: cursorY, width: titleRect.width - unit * 0.9, height: titleHeight };
  drawGlassText(ctx, title, titleArea, { size: titleSize, weight: 800, foreground, fontFamily, direction, align: visualLayout.textAlign, maxLines: story ? 4 : 3 });
  cursorY += titleHeight + gap;
  if (summaryPosition === 'auto') {
    if (summary) {
      drawGlassText(ctx, summary, { x: titleRect.x + unit * 0.45, y: cursorY, width: titleRect.width - unit * 0.9, height: summaryHeight }, { size: summarySize, weight: 400, foreground, fontFamily, direction, align: visualLayout.textAlign, maxLines: story ? 4 : 3 });
      cursorY += summaryHeight + gap;
    }
    for (const item of meta) {
      const labelWidth = Math.min(titleRect.width * 0.27, unit * 2.25);
      const valueWidth = titleRect.width - unit * 1.05 - labelWidth;
      const labelX = rtl ? titleRect.x + titleRect.width - unit * 0.45 - labelWidth : titleRect.x + unit * 0.45;
      const valueX = rtl ? titleRect.x + unit * 0.45 : titleRect.x + unit * 0.45 + labelWidth;
      setFont(ctx, Math.max(11, unit * 0.32), 800, fontFamily);
      ctx.fillStyle = accent;
      ctx.textAlign = rtl ? 'right' : 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(item.label, rtl ? labelX + labelWidth : labelX, cursorY, labelWidth);
      drawGlassText(ctx, item.value, { x: valueX, y: cursorY - unit * 0.05, width: valueWidth, height: metaHeight }, { size: Math.max(13, unit * 0.4), weight: 700, foreground, fontFamily, direction, maxLines: 2 });
      cursorY += metaHeight;
    }
  }
  if (summary && summaryPosition !== 'auto') {
    const summaryRect = glassRect(summaryPosition, width, height, contentWidth * 0.92, Math.max(unit * 2.1, summaryHeight + unit * 1.1), pad);
    drawGlassPanel(ctx, backdrop, summaryRect, panelOptions);
    drawGlassText(ctx, summary, { ...summaryRect, x: summaryRect.x + unit * 0.45, y: summaryRect.y + unit * 0.35, width: summaryRect.width - unit * 0.9, height: summaryRect.height - unit * 0.7 }, { size: summarySize, weight: 500, foreground, fontFamily, direction, align: visualLayout.textAlign, maxLines: story ? 4 : 3 });
  }

  if (variant === 'product-simple' && (input.price || input.priceLabel)) {
    const price = safeText(input.price || input.priceLabel, 64);
    const pillWidth = Math.min(width * 0.35, unit * 0.85 + price.length * unit * 0.35);
    const priceRect = glassRect('top-left', width, height, pillWidth, unit * 1.15, pad);
    drawGlassPanel(ctx, backdrop, priceRect, panelOptions);
    drawTextBlock(ctx, price, { x: priceRect.x + unit * 0.2, y: priceRect.y + unit * 0.2, width: priceRect.width - unit * 0.4, height: unit * 0.7 }, { size: unit * 0.48, weight: 800, color: foreground, fontFamily, direction, maxLines: 1 });
  }
  if (variant === 'collage') {
    const cardW = Math.round(width * 0.18);
    const x = rtl ? pad : width - pad - cardW;
    const y = Math.round(height * 0.2);
    for (let i = 0; i < 3; i += 1) {
      const rect = { x: x + (rtl ? -i : i) * cardW * 0.18, y: y + i * unit * 1.1, width: cardW, height: Math.round(height * 0.19), radius: unit * 0.45 };
      drawGlassPanel(ctx, backdrop, rect, panelOptions);
      ctx.fillStyle = i === 1 ? accent : secondary;
      ctx.globalAlpha = 0.9;
      ctx.fillRect(rect.x + unit * 0.25, rect.y + unit * 0.25, unit * 0.16, rect.height - unit * 0.5);
      ctx.globalAlpha = 1;
    }
  }
  drawGlassDecor(ctx, width, height, theme, 'frame-only');
  if (input.includeQr && input.url) {
    const qrSide = Math.max(80, Math.round(unit * 2.8));
    const qrPosition = qrCorner({ x: 0, y: 0, width, height }, qrSide, pad, input.qrPosition || 'bottom-right');
    renderQrCode(ctx, input.url, { ...qrPosition, width: qrSide, height: qrSide }, { quietZone: 4 });
  }
}

/** Render a configurable social card to a PNG Buffer (alpha retained when transparent=true). */
export async function renderSocialCard(input = {}) {
  registerBundledFonts();
  const { kind, template: baseTemplate } = resolveSocialTemplate(input.kind);
  const template = { ...baseTemplate, qr: input.includeQr == null ? baseTemplate.qr : input.includeQr === true };
  const theme = convertThemeConfig(input.theme || {}, input.format, input);
  const blocks = theme.visualLayout?.blocks || {};
  input = {
    ...input,
    title: blocks.title === false ? '' : input.title,
    summary: blocks.summary === false ? '' : input.summary,
    topic: blocks.topic === false ? '' : input.topic,
    date: blocks.metadata === false ? '' : input.date,
    location: blocks.metadata === false ? '' : input.location,
    author: blocks.metadata === false ? '' : input.author,
    price: blocks.metadata === false ? '' : input.price,
    priceLabel: blocks.metadata === false ? '' : input.priceLabel,
    sku: blocks.metadata === false ? '' : input.sku,
    stock: blocks.metadata === false ? '' : input.stock,
    category: blocks.metadata === false ? '' : input.category,
    showLogo: input.showLogo !== false && blocks.logo !== false,
    image: blocks.image === false ? null : input.image,
    imageUrl: blocks.image === false ? null : input.imageUrl,
  };
  const { width, height, transparent, background, foreground, primary, fontFamily, direction } = theme;
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext('2d');
  ctx.direction = direction;
  if (input.canvasDocument && await renderCanvasTemplate(ctx, input.canvasDocument, { ...input, theme }, width, height)) return canvas.toBuffer('image/png');
  if (transparent) ctx.clearRect(0, 0, width, height);
  else {
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, width, height);
  }

  const padding = Math.round(Math.min(width, height) * 0.055);
  const isTall = height > width * 1.15;
  const isStory = height > width * 1.5;
  const unit = Math.max(16, Math.round(Math.min(width, height) / (isTall ? 24 : 18)));
  const logoScale = clamp(Number(input.logoScale) || 1, 0.4, 2.5);
  const brandScale = clamp(Number(input.brandScale) || 1, 0.5, 2);
  const title = safeText(input.title, 240);
  const summary = safeText(input.summary, 900);
  const topic = template.topic ? safeText(input.topic, 80) : '';
  const date = template.date ? safeText(input.date, 100) : '';
  const location = template.location ? safeText(input.location, 120) : '';
  const image = template.image && theme.imageEnabled ? await loadCanvasImage(input.image || input.imageUrl) : null;
  const logo = await loadCanvasImage(input.logo || input.logoUrl);
  const contentAccent = theme[template.accent] || primary;
  const renderData = { width, height, theme, image, logo, input, template, kind, contentAccent };
  if (theme.glassComposition) {
    await renderGlassComposition(ctx, renderData);
    return canvas.toBuffer('image/png');
  }
  if (theme.serviceCard) {
    await renderServiceCard(ctx, renderData);
    return canvas.toBuffer('image/png');
  }
  if (theme.immersiveCover) {
    await renderImmersiveCover(ctx, renderData);
    return canvas.toBuffer('image/png');
  }
  if (theme.eventCard) {
    await renderPhotoContentCard(ctx, renderData, 'event');
    return canvas.toBuffer('image/png');
  }
  if (theme.productCard) {
    await renderPhotoContentCard(ctx, renderData, 'product');
    return canvas.toBuffer('image/png');
  }
  if (theme.splitBanner) {
    await renderSplitBanner(ctx, renderData);
    return canvas.toBuffer('image/png');
  }
  if (theme.editorialCard) {
    await renderPhotoContentCard(ctx, renderData, 'article');
    return canvas.toBuffer('image/png');
  }
  if (theme.blockComposition || theme.minimalComposition) {
    await renderNoImageLayout(ctx, { width, height, theme, logo, input, template, kind, contentAccent });
    return canvas.toBuffer('image/png');
  }
  if (theme.fullBleed) {
    await renderPressLayout(ctx, { width, height, theme, image, logo, input, template, kind, contentAccent });
    return canvas.toBuffer('image/png');
  }
  const hasImage = Boolean(image);
  const imageRect = !hasImage ? null : isTall
    ? { x: 0, y: 0, width, height: Math.round(height * 0.43) }
    : { x: 0, y: 0, width: Math.round(width * 0.39), height };

  // Grid variants are deliberate, orthogonal, and individually configurable.
  if (theme.grid) drawSquareGrid(ctx, { x: 0, y: 0, width, height }, theme.gridColor, unit, transparent ? Math.min(theme.gridOpacity, 0.04) : theme.gridOpacity);
  if (hasImage) {
    drawCoverImage(ctx, image, imageRect);
    // Hard-edged accent rail ties the photo to the grid.
    ctx.fillStyle = contentAccent;
    if (isTall) ctx.fillRect(0, imageRect.height - Math.max(5, unit * 0.16), width, Math.max(5, unit * 0.16));
    else ctx.fillRect(imageRect.width - Math.max(5, unit * 0.16), 0, Math.max(5, unit * 0.16), height);
  }

  const contentX = hasImage && !isTall ? imageRect.width + padding : padding;
  const contentY = hasImage && isTall ? imageRect.height + padding : padding;
  const contentWidth = width - contentX - padding;
  const footerSpace = Math.max(unit * 2.5, 110);
  const contentHeight = height - contentY - padding - footerSpace;
  const fontScale = clamp(Number(input.textScale) || 1, 0.65, 1.8);
  const titleSize = clamp(Math.round(Math.min(contentWidth * (isTall ? 0.07 : 0.095), height * (isTall ? 0.055 : 0.085)) * fontScale), 28, Math.round(width * 0.115));
  const bodySize = Math.max(16, Math.round(titleSize * 0.36));
  const lightPanel = !transparent && contrastText(background) === '#0B0D10';
  const cardFill = transparent ? 'rgba(11, 13, 16, 0.88)' : (lightPanel ? 'rgba(255, 255, 255, 0.94)' : 'rgba(11, 13, 16, 0.88)');
  const cardForeground = transparent ? '#FFFFFF' : foreground;
  const hasText = Boolean(title || summary || topic || date || location);
  if (hasText) {
    // Opaque text panel keeps glyphs legible even when the surrounding canvas is transparent.
    ctx.fillStyle = cardFill;
    ctx.fillRect(contentX, contentY, contentWidth, contentHeight);
    if (theme.grid) drawSquareGrid(ctx, { x: contentX, y: contentY, width: contentWidth, height: contentHeight }, theme.gridColor, unit, theme.gridOpacity);
  }

  let cursorY = contentY + Math.round(unit * 0.8);
  const headerLogoSide = input.showLogo === false ? 0 : Math.min(unit * 1.25 * logoScale, contentWidth * 0.38);
  const headerLogoX = direction === 'rtl' ? width - padding - headerLogoSide : contentX + Math.round(unit * 0.55);
  if (input.showLogo !== false) await renderLogo(ctx, logo, { x: headerLogoX, y: cursorY, width: headerLogoSide, height: headerLogoSide }, {
    primary, foreground: cardForeground, title: input.brand || 'S',
  });
  if (input.showLogo !== false && input.brand) {
    setFont(ctx, Math.max(12, bodySize * 0.72 * brandScale), 700, fontFamily);
    ctx.fillStyle = cardForeground;
    ctx.textBaseline = 'middle';
    ctx.textAlign = direction === 'rtl' ? 'right' : 'left';
    const brandX = direction === 'rtl' ? headerLogoX - unit * 0.35 : headerLogoX + headerLogoSide + unit * 0.35;
    ctx.fillText(safeText(input.brand, 48), brandX, cursorY + headerLogoSide / 2, Math.max(0, contentWidth - headerLogoSide - unit * 2));
  }
  if (input.showLogo !== false) cursorY += headerLogoSide + Math.round(unit * 0.65);

  const topicHeight = Math.max(30, Math.round(unit * 0.68));
  if (topic) {
    setFont(ctx, Math.max(13, bodySize * 0.82), 800, fontFamily);
    const topicWidth = Math.min(contentWidth - unit, Math.max(unit * 2.4, ctx.measureText(topic).width + unit));
    const topicX = direction === 'rtl' ? contentX + contentWidth - Math.round(unit * 0.55) - topicWidth : contentX + Math.round(unit * 0.55);
    ctx.fillStyle = contentAccent;
    ctx.fillRect(topicX, cursorY, topicWidth, topicHeight);
    ctx.fillStyle = contrastText(contentAccent);
    ctx.textBaseline = 'middle';
    ctx.textAlign = direction === 'rtl' ? 'right' : 'left';
    ctx.fillText(topic, direction === 'rtl' ? topicX + topicWidth - Math.round(unit * 0.75) : topicX + Math.round(unit * 0.75), cursorY + topicHeight / 2, topicWidth - unit * 0.4);
    cursorY += topicHeight + Math.round(unit * 0.55);
  }

  const textX = contentX + Math.round(unit * 0.55);
  const textWidth = contentWidth - unit * 1.1;
  if (title) {
    const titleHeight = drawTextBlock(ctx, title, textX, cursorY, textWidth, {
      size: titleSize, weight: 800, color: cardForeground,
      maxLines: isStory ? 4 : isTall ? 2 : 3, lineHeight: 1.12, family: fontFamily, direction,
    });
    cursorY += titleHeight + Math.round(unit * 0.55);
  }
  if (summary) {
    const summaryHeight = drawTextBlock(ctx, summary, textX, cursorY, textWidth, {
      size: bodySize, weight: 400, color: cardForeground,
      maxLines: isStory ? 5 : isTall ? 3 : 4, lineHeight: 1.42, family: fontFamily, direction,
    });
    cursorY += summaryHeight + Math.round(unit * 0.7);
  }

  const infoGap = Math.max(8, Math.round(unit * 0.28));
  const chips = [];
  if (date) chips.push({ label: kind === 'event' ? 'Date' : 'Publié', value: date, emphasis: template.emphasize?.includes('date') });
  if (location) chips.push({ label: 'Lieu', value: location, emphasis: template.emphasize?.includes('location') });
  const chipWidth = chips.length > 1 ? Math.floor((textWidth - infoGap) / 2) : textWidth;
  const chipHeight = Math.max(unit * (template.emphasize?.length ? 1.9 : 1.45), 58);
  chips.forEach((chip, index) => {
    const visualIndex = direction === 'rtl' ? chips.length - 1 - index : index;
    const x = textX + visualIndex * (chipWidth + infoGap);
    drawInfoChip(ctx, chip.label, chip.value, x, cursorY, chipWidth, {
      fill: contentAccent, foreground: contrastText(contentAccent),
      fontFamily, size: bodySize, height: chipHeight, emphasized: chip.emphasis, direction,
    });
  });
  if (chips.length) cursorY += chipHeight + infoGap;

  const footerY = height - padding - Math.max(unit * 1.6, 72);
  const qrSide = template.qr && input.url ? Math.min(Math.round(unit * 2.75), Math.floor(Math.min(contentWidth * 0.32, footerSpace))) : 0;
  const qrX = direction === 'rtl' ? padding : width - padding - qrSide;
  if (qrSide) renderQrCode(ctx, input.url, { x: qrX, y: footerY, width: qrSide, height: qrSide }, { quietZone: 4 });
  const socialNetworks = template.networks && Array.isArray(input.networks) ? input.networks : [];
  const iconSide = Math.max(24, Math.round(unit * 0.82));
  const iconWidth = Math.min(socialNetworks.length, 8) * iconSide + Math.max(0, Math.min(socialNetworks.length, 8) - 1) * 8;
  if (socialNetworks.length) {
    const rowWidth = Math.max(iconWidth, iconSide);
    renderSocialIcons(ctx, socialNetworks, { x: direction === 'rtl' ? width - padding - rowWidth : padding, y: footerY + Math.max(0, (qrSide - iconSide) / 2), width: rowWidth, height: iconSide }, theme);
  }
  ctx.fillStyle = contentAccent;
  const pixelSize = Math.max(3, Math.round(unit * 0.14));
  if (theme.pixelAccents) drawPixelAccents(ctx, { x: width - padding - pixelSize * 5, y: padding, width: pixelSize * 5, height: pixelSize * 5 }, contentAccent, unit);
  ctx.fillRect(padding, height - Math.max(9, padding * 0.45), Math.max(48, Math.round(width * 0.12)), Math.max(4, Math.round(unit * 0.12)));

  return canvas.toBuffer('image/png');
}
