import { DEFAULT_THEME, SOCIAL_FORMATS, SOCIAL_STYLE_PRESETS } from './socialTemplates.js';

const clamp = (n, min, max) => Math.min(max, Math.max(min, n));

export function parseColor(value, fallback) {
  if (typeof value !== 'string') return fallback;
  const color = value.trim();
  let match = color.match(/^#([\da-f]{3}|[\da-f]{4}|[\da-f]{6}|[\da-f]{8})$/i);
  if (match) {
    let hex = match[1];
    if (hex.length <= 4) hex = [...hex].map((part) => part + part).join('');
    const hasAlpha = hex.length === 8;
    const channels = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
    const alpha = hasAlpha ? parseInt(hex.slice(6, 8), 16) / 255 : 1;
    return `rgba(${channels.join(', ')}, ${Number(alpha.toFixed(3))})`;
  }
  match = color.match(/^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})(?:\s*,\s*(0|1|0?\.\d+))?\s*\)$/i);
  if (!match) return fallback;
  const [r, g, b] = match.slice(1, 4).map((part) => Number(part));
  if ([r, g, b].some((channel) => channel > 255)) return fallback;
  const alpha = match[4] === undefined ? 1 : clamp(Number(match[4]), 0, 1);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function rgbChannels(color) {
  const match = String(color).match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/i);
  if (match) return match.slice(1, 4).map(Number);
  return [11, 13, 16];
}

function relativeLuminance(color) {
  const linear = rgbChannels(color).map((channel) => {
    const value = channel / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
}

export function contrastText(color) {
  return relativeLuminance(parseColor(color, DEFAULT_THEME.background)) > 0.42 ? '#0B0D10' : '#FFFFFF';
}

function contrastRatio(first, second) {
  const a = relativeLuminance(first);
  const b = relativeLuminance(second);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

export function resolveDimensions(format = 'square', overrides = {}) {
  const preset = SOCIAL_FORMATS[format] || SOCIAL_FORMATS.square;
  const width = clamp(Math.round(Number(overrides.width) || preset.width), 320, 2560);
  const height = clamp(Math.round(Number(overrides.height) || preset.height), 320, 2560);
  return { width, height };
}

/** Convert a site's design tokens into a safe, contrast-aware renderer theme. */
export function convertThemeConfig(siteTheme = {}, format = 'square', dimensions = {}) {
  const requestedStyle = String(siteTheme.style || siteTheme.preset || DEFAULT_THEME.style);
  const style = Object.hasOwn(SOCIAL_STYLE_PRESETS, requestedStyle) ? requestedStyle : DEFAULT_THEME.style;
  const styleConfig = SOCIAL_STYLE_PRESETS[style];
  const whiteCardStyle = Boolean(styleConfig.editorialCard || styleConfig.eventCard || styleConfig.serviceCard || styleConfig.productCard || styleConfig.splitBanner);
  const mode = siteTheme.mode === 'light' || (siteTheme.mode == null && whiteCardStyle) ? 'light' : 'dark';
  const fallbackBackground = mode === 'light' ? '#FFFFFF' : DEFAULT_THEME.background;
  const background = parseColor(siteTheme.background || siteTheme.surface || styleConfig.background || fallbackBackground, fallbackBackground);
  const primary = parseColor(siteTheme.primary || siteTheme.primaryColor || styleConfig.primary, DEFAULT_THEME.primary);
  const secondary = parseColor(siteTheme.secondary || siteTheme.secondaryColor || styleConfig.secondary, DEFAULT_THEME.secondary);
  const accent = parseColor(siteTheme.accent || siteTheme.accentColor || styleConfig.accent, DEFAULT_THEME.accent);
  const specifiedForeground = siteTheme.foreground || siteTheme.text || siteTheme.textColor || styleConfig.foreground;
  const contrastForeground = relativeLuminance(background) > 0.42 ? '#0B0D10' : '#FFFFFF';
  const requestedForeground = specifiedForeground
    ? parseColor(specifiedForeground, contrastForeground)
    : contrastForeground;
  const foreground = contrastRatio(background, requestedForeground) >= 4.5
    ? requestedForeground
    : contrastForeground;
  const fontFamily = typeof siteTheme.fontFamily === 'string'
    && /^[\w\s,\-'".]{1,80}$/.test(siteTheme.fontFamily)
    ? siteTheme.fontFamily
    : 'sans-serif';

  const direction = ['rtl', 'ltr'].includes(siteTheme.direction) ? siteTheme.direction : siteTheme.locale === 'ar' ? 'rtl' : 'ltr';
  const strictPress = style === 'presse-immersive';
  const grid = strictPress ? false : typeof siteTheme.grid === 'boolean' ? siteTheme.grid : styleConfig.grid;
  const pixelAccents = strictPress ? false : typeof siteTheme.pixelAccents === 'boolean' ? siteTheme.pixelAccents : styleConfig.pixelAccents;
  const gridColor = styleConfig.gridColor === 'secondary' ? secondary : styleConfig.gridColor === 'foreground' ? foreground : styleConfig.gridColor;
  const rawVisualLayout = siteTheme.visualLayout && typeof siteTheme.visualLayout === 'object' ? siteTheme.visualLayout : {};
  const rawBlocks = rawVisualLayout.blocks && typeof rawVisualLayout.blocks === 'object' ? rawVisualLayout.blocks : {};
  const positions = ['top-left', 'top-right', 'bottom-left', 'bottom-right', 'center'];
  const position = (value, fallback, allowAuto = false) => (allowAuto && value === 'auto') || positions.includes(value) ? value : fallback;
  const bounded = (value, fallback, min, max) => Number.isFinite(Number(value)) ? clamp(Number(value), min, max) : fallback;
  const visualLayout = {
    blocks: Object.fromEntries(['image', 'logo', 'title', 'summary', 'topic', 'metadata'].map((key) => [key, typeof rawBlocks[key] === 'boolean' ? rawBlocks[key] : true])),
    panelPosition: position(rawVisualLayout.panelPosition, 'bottom-left'),
    summaryPosition: position(rawVisualLayout.summaryPosition, 'auto', true),
    logoPosition: position(rawVisualLayout.logoPosition, 'top-right'),
    textAlign: ['start', 'center', 'end'].includes(rawVisualLayout.textAlign) ? rawVisualLayout.textAlign : 'start',
    panelShape: ['rounded', 'square', 'pill'].includes(rawVisualLayout.panelShape) ? rawVisualLayout.panelShape : 'rounded',
    panelOpacity: bounded(rawVisualLayout.panelOpacity, 0.58, 0.15, 0.9),
    titleScale: bounded(rawVisualLayout.titleScale, 1, 0.65, 1.6),
    summaryScale: bounded(rawVisualLayout.summaryScale, 1, 0.65, 1.6),
  };

  return {
    primary, secondary, accent, background, foreground, mode, fontFamily, style, direction,
    grid, pixelAccents, gridColor, gridOpacity: styleConfig.gridOpacity || 0.065,
    fullBleed: styleConfig.fullBleed === true,
    gradientOverlay: styleConfig.gradientOverlay === true,
    gridOverlay: styleConfig.gridOverlay === true && grid,
    imageEnabled: styleConfig.image !== false,
    blockComposition: styleConfig.blockComposition === true,
    minimalComposition: styleConfig.minimalComposition === true,
    glassComposition: typeof styleConfig.glassComposition === 'string' ? styleConfig.glassComposition : '',
    glassLogoPosition: ['top-left', 'top-right', 'bottom-left', 'bottom-right', 'center'].includes(siteTheme.glassLogoPosition) ? siteTheme.glassLogoPosition : 'top-right',
    glassTitlePosition: ['top-left', 'top-right', 'bottom-left', 'bottom-right', 'center'].includes(siteTheme.glassTitlePosition) ? siteTheme.glassTitlePosition : 'bottom-left',
    glassSummaryPosition: ['auto', 'top-left', 'top-right', 'bottom-left', 'bottom-right', 'center'].includes(siteTheme.glassSummaryPosition) ? siteTheme.glassSummaryPosition : 'auto',
    glassBlur: Number.isFinite(Number(siteTheme.glassBlur)) ? clamp(Number(siteTheme.glassBlur), 0, 36) : 18,
    glassLogoPanel: siteTheme.glassLogoPanel === true,
    visualLayout: siteTheme.visualLayout && typeof siteTheme.visualLayout === 'object' ? visualLayout : null,
    editorialCard: styleConfig.editorialCard === true,
    immersiveCover: styleConfig.immersiveCover === true,
    eventCard: styleConfig.eventCard === true,
    serviceCard: styleConfig.serviceCard === true,
    productCard: styleConfig.productCard === true,
    splitBanner: styleConfig.splitBanner === true,
    transparent: siteTheme.transparent === true,
    ...resolveDimensions(format, dimensions),
  };
}
