import type { SocialDesignVariant, SocialVisualDesign, SocialVisualLayout } from '@/lib/social-publishing';

type CanvasObject = Record<string, unknown>;

const PHOTO_SRC = '/canvas/demo-photo.svg';
const LOGO_SRC = '/canvas/placeholder.svg';

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

function rgba(hex: string, opacity: number) {
  const value = /^#([\da-f]{6})$/i.exec(hex)?.[1] || '0B1220';
  const channels = [0, 2, 4].map((offset) => Number.parseInt(value.slice(offset, offset + 2), 16));
  return `rgba(${channels[0]}, ${channels[1]}, ${channels[2]}, ${clamp(opacity, 0, 1)})`;
}

function positionBox(position: SocialVisualLayout['panelPosition'], margin: number, boardWidth: number, boardHeight: number) {
  const boxWidth = boardWidth * 0.82;
  const boxHeight = boardHeight * 0.43;
  const left = position.endsWith('right') ? boardWidth - boxWidth - margin : position === 'center' ? (boardWidth - boxWidth) / 2 : margin;
  const top = position.startsWith('top') ? margin : position === 'center' ? (boardHeight - boxHeight) / 2 : boardHeight - boxHeight - margin;
  return { left, top, width: boxWidth, height: boxHeight };
}

function textObject({ text, slotId, slotLabel, left, top, width, fontSize, fill, fontWeight = '400', textAlign = 'left' }: {
  text: string; slotId: string; slotLabel: string; left: number; top: number; width: number;
  fontSize: number; fill: string; fontWeight?: string; textAlign?: 'left' | 'center' | 'right';
}): CanvasObject {
  return {
    type: 'textbox', originX: 'left', originY: 'top', left, top, width,
    fontFamily: 'Inter, Arial, sans-serif', fontSize, fontWeight, fontStyle: 'normal',
    fill, stroke: '', strokeWidth: 0, opacity: 1, angle: 0, scaleX: 1, scaleY: 1,
    textAlign, charSpacing: 0, lineHeight: 1.18, text, styles: {}, direction: 'ltr',
    splitByGrapheme: true, visible: true, editable: true, minFontSize: 0, maxFontSize: null,
    noWrap: false, slotId, slotLabel,
  };
}

/** Create a visible, fully editable Canvas example from a cloned social model's settings. */
export function createSocialCanvasTemplate(design: SocialVisualDesign, variant: SocialDesignVariant) {
  const width = clamp(Math.round(variant.width), 320, 6000);
  const height = clamp(Math.round(variant.height), 320, 6000);
  const minSide = Math.min(width, height);
  const margin = minSide * 0.065;
  const photoHeight = Math.min(height * 0.34, width * 0.54);
  const photoWidth = width - margin * 2;
  const photoTop = margin;
  const layout = design.layout;
  const colors = design.colors;
  const panel = positionBox(layout.panelPosition, margin, width, height);
  const innerX = panel.left + panel.width * 0.065;
  const innerWidth = panel.width * 0.87;
  const fontAlign = layout.textAlign === 'center' ? 'center' : layout.textAlign === 'end' ? 'right' : 'left';
  const titleSize = clamp(minSide * 0.075 * layout.titleScale, 24, 82);
  const summarySize = clamp(minSide * 0.032 * layout.summaryScale, 14, 32);
  const labelSize = clamp(minSide * 0.021, 12, 22);
  const contentTop = panel.top + panel.height * 0.13;
  const objects: CanvasObject[] = [
    // Un accent décoratif réel, facile à sélectionner et à réordonner dans Calques.
    { type: 'circle', originX: 'left', originY: 'top', left: width - margin * 2.2, top: height - margin * 3.5, radius: margin * 1.25, fill: colors.accent, stroke: '', strokeWidth: 0, opacity: 0.72, scaleX: 1, scaleY: 1, visible: true, name: 'Forme décorative · accent' },
    { type: 'rect', originX: 'left', originY: 'top', left: margin, top: photoTop, width: photoWidth, height: photoHeight, rx: minSide * 0.025, ry: minSide * 0.025, fill: colors.secondary, stroke: colors.primary, strokeWidth: Math.max(2, minSide * 0.004), opacity: 1, scaleX: 1, scaleY: 1, visible: true, name: 'Cadre image' },
    { type: 'image', originX: 'left', originY: 'top', left: margin, top: photoTop, width: 640, height: 360, scaleX: photoWidth / 640, scaleY: photoHeight / 360, opacity: 1, angle: 0, filters: [], src: PHOTO_SRC, visible: layout.blocks.image, slotId: 'image', slotLabel: 'Image principale · remplacer' },
    { type: 'rect', originX: 'left', originY: 'top', left: panel.left, top: panel.top, width: panel.width, height: panel.height, rx: layout.panelShape === 'square' ? 0 : layout.panelShape === 'pill' ? minSide * 0.12 : minSide * 0.035, ry: layout.panelShape === 'square' ? 0 : layout.panelShape === 'pill' ? minSide * 0.12 : minSide * 0.035, fill: rgba(colors.background, layout.panelOpacity), stroke: colors.primary, strokeWidth: Math.max(1, minSide * 0.002), opacity: 1, scaleX: 1, scaleY: 1, visible: true, name: `Panneau · ${layout.panelShape}` },
  ];

  // Titre, sujet, résumé et date sont des champs indépendants : chacun peut être
  // édité dans Canvas, remplacé par les propriétés du gabarit, puis réordonné.
  let cursorY = contentTop;
  const addText = (enabled: boolean, item: CanvasObject, spacing: number) => {
    if (!enabled) return;
    objects.push(item);
    cursorY += spacing;
  };
  addText(layout.blocks.topic, textObject({ text: 'ÉVÉNEMENT · À DÉCOUVRIR', slotId: 'topic', slotLabel: 'Sujet / catégorie', left: innerX, top: cursorY, width: innerWidth, fontSize: labelSize, fill: colors.accent, fontWeight: '700', textAlign: fontAlign }), labelSize * 1.8);
  addText(layout.blocks.title, textObject({ text: 'Un exemple de titre', slotId: 'title', slotLabel: 'Titre', left: innerX, top: cursorY, width: innerWidth, fontSize: titleSize, fill: colors.foreground, fontWeight: '700', textAlign: fontAlign }), titleSize * 1.42);
  if (layout.blocks.summary) {
    let summaryLeft = innerX;
    let summaryTop = cursorY;
    let summaryWidth = innerWidth;
    if (layout.summaryPosition !== 'auto') {
      summaryWidth = width * 0.38;
      const summaryRight = layout.summaryPosition.endsWith('right');
      const summaryCenter = layout.summaryPosition === 'center';
      summaryLeft = summaryCenter ? (width - summaryWidth) / 2 : summaryRight ? width - margin - summaryWidth : margin;
      summaryTop = layout.summaryPosition.startsWith('top') ? margin * 1.5 : summaryCenter ? (height - summarySize * 3) / 2 : height - margin * 2.5;
    }
    objects.push(textObject({ text: 'Votre résumé présente ici l’essentiel en quelques mots.', slotId: 'summary', slotLabel: 'Résumé', left: summaryLeft, top: summaryTop, width: summaryWidth, fontSize: summarySize, fill: colors.foreground, textAlign: fontAlign }));
    if (layout.summaryPosition === 'auto') cursorY += summarySize * 1.8;
  }
  addText(layout.blocks.metadata, textObject({ text: '18 décembre 2026 · 14 h · Saint-Elzéar', slotId: 'metadata', slotLabel: 'Date et détails', left: innerX, top: cursorY, width: innerWidth, fontSize: labelSize, fill: colors.foreground, textAlign: fontAlign }), labelSize * 1.6);

  if (layout.blocks.logo) {
    const logoWidth = Math.min(width * 0.23, minSide * 0.27);
    const logoHeight = logoWidth * 0.3;
    const right = layout.logoPosition.endsWith('right');
    const centered = layout.logoPosition === 'center';
    objects.push({
      type: 'image', originX: 'left', originY: 'top',
      left: centered ? (width - logoWidth) / 2 : right ? width - margin - logoWidth : margin,
      top: layout.logoPosition.startsWith('top') ? margin * 0.35 : height - margin * 0.75 - logoHeight,
      width: 240, height: 72, scaleX: logoWidth / 240, scaleY: logoHeight / 72,
      opacity: 1, angle: 0, filters: [], src: LOGO_SRC, visible: true,
      slotId: 'logo', slotLabel: 'Logo · remplacer depuis la GED',
    });
  }

  return {
    version: '6.9.1',
    objects,
    sariStudio: { width, height, background: { mode: 'solid', color: colors.background } },
  };
}
