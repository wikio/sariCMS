'use strict';

const MAX_TEMPLATE_BYTES = 5 * 1024 * 1024;
const MAX_TEMPLATE_OBJECTS = 500;
const MAX_TEMPLATE_DEPTH = 32;
const MAX_ARTBOARD_SIDE = 6000;
const MIN_ARTBOARD_SIDE = 64;
const FORBIDDEN_KEYS = new Set(['__proto__', 'prototype', 'constructor']);

/** Validate JSON-only Fabric documents before they become publicly served templates. */
function validateCanvasTemplate(template) {
  if (!template || typeof template !== 'object' || Array.isArray(template)) {
    return { ok: false, error: 'Le gabarit doit être un objet JSON.' };
  }

  let json;
  try {
    json = JSON.stringify(template);
  } catch {
    return { ok: false, error: 'Le gabarit ne peut pas être sérialisé en JSON.' };
  }
  const bytes = Buffer.byteLength(json, 'utf8');
  if (bytes > MAX_TEMPLATE_BYTES) {
    return { ok: false, error: `Le gabarit dépasse la limite de ${MAX_TEMPLATE_BYTES / (1024 * 1024)} Mo.` };
  }
  if (!Array.isArray(template.objects)) {
    return { ok: false, error: 'Le gabarit doit contenir une liste « objects ».' };
  }

  let objectCount = 0;
  const visit = (value, depth) => {
    if (depth > MAX_TEMPLATE_DEPTH) throw new Error('Structure trop profonde.');
    if (!value || typeof value !== 'object') return;
    for (const [key, child] of Object.entries(value)) {
      if (FORBIDDEN_KEYS.has(key) || /^on[a-z]+$/i.test(key)) {
        throw new Error('Propriété interdite dans le gabarit.');
      }
      if (key === 'objects' && Array.isArray(child)) {
        objectCount += child.length;
        if (objectCount > MAX_TEMPLATE_OBJECTS) throw new Error(`Le gabarit dépasse la limite de ${MAX_TEMPLATE_OBJECTS} calques.`);
        if (child.some((object) => !object || typeof object !== 'object' || Array.isArray(object) || typeof object.type !== 'string' || !/^[a-z][a-z0-9_-]{0,63}$/i.test(object.type))) {
          throw new Error('Chaque calque doit être un objet Fabric avec un type valide.');
        }
      }
      if (key === 'sariMotion') {
        const effects = new Set(['none', 'fade', 'rise', 'drop', 'slide-left', 'slide-right', 'zoom', 'blur', 'rotate']);
        const easing = new Set(['linear', 'ease-in', 'ease-out', 'ease-in-out']);
        if (!child || typeof child !== 'object' || Array.isArray(child)
          || !effects.has(child.enter) || !effects.has(child.exit) || !easing.has(child.easing)
          || !Number.isFinite(Number(child.delay)) || Number(child.delay) < 0 || Number(child.delay) > 10000
          || !Number.isFinite(Number(child.duration)) || Number(child.duration) < 100 || Number(child.duration) > 10000) {
          throw new Error('Les paramètres d’animation du calque sont invalides.');
        }
      }
      if (key === 'src' && typeof child === 'string') {
        // Templates are publicly served. Keep media references same-origin and in the
        // public GED/template directories; no javascript:, data:, file:, protocol-relative,
        // arbitrary remote fetch, traversal, query token, or hidden private path.
        const safeLocal = /^\/(?:uploads|canvas)\/[A-Za-z0-9._/-]+$/.test(child)
          && !child.split('/').some((segment) => segment === '.' || segment === '..');
        if (!safeLocal) throw new Error('Les médias du gabarit doivent référencer un fichier public /uploads/ ou /canvas/.');
      }
      visit(child, depth + 1);
    }
  };

  try {
    visit(template, 0);
    const artboard = template.sariStudio;
    if (artboard != null) {
      if (!artboard || typeof artboard !== 'object' || Array.isArray(artboard)) {
        return { ok: false, error: 'Les dimensions du gabarit sont invalides.' };
      }
      for (const side of ['width', 'height']) {
        const value = Number(artboard[side]);
        if (!Number.isInteger(value) || value < MIN_ARTBOARD_SIDE || value > MAX_ARTBOARD_SIDE) {
          return { ok: false, error: `La dimension « ${side} » doit être un entier entre ${MIN_ARTBOARD_SIDE} et ${MAX_ARTBOARD_SIDE} px.` };
        }
      }
    }
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : 'Gabarit refusé.' };
  }

  return { ok: true, bytes, objectCount };
}

function validateTemplateMetadata(meta) {
  if (meta == null) return { ok: true };
  if (!meta || typeof meta !== 'object' || Array.isArray(meta)) return { ok: false, error: 'Les métadonnées du gabarit doivent être un objet.' };
  for (const [key, max] of [['title', 120], ['description', 500], ['category', 40]]) {
    if (meta[key] != null && (typeof meta[key] !== 'string' || meta[key].length > max)) {
      return { ok: false, error: `La métadonnée « ${key} » dépasse les limites autorisées.` };
    }
  }
  if (meta.format != null) {
    if (!meta.format || typeof meta.format !== 'object' || Array.isArray(meta.format)) return { ok: false, error: 'Le format du gabarit est invalide.' };
    for (const side of ['width', 'height']) {
      const value = Number(meta.format[side]);
      if (!Number.isInteger(value) || value < MIN_ARTBOARD_SIDE || value > MAX_ARTBOARD_SIDE) {
        return { ok: false, error: `La dimension « ${side} » doit être un entier entre ${MIN_ARTBOARD_SIDE} et ${MAX_ARTBOARD_SIDE} px.` };
      }
    }
    if (meta.format.name != null && (typeof meta.format.name !== 'string' || meta.format.name.length > 80)) {
      return { ok: false, error: 'Le nom du format est trop long.' };
    }
  }
  if (meta.version != null && (!Number.isSafeInteger(Number(meta.version)) || Number(meta.version) < 1 || Number(meta.version) > 100000)) {
    return { ok: false, error: 'La révision du gabarit est invalide.' };
  }
  if (meta.palette != null && (!Array.isArray(meta.palette) || meta.palette.length > 12 || meta.palette.some((color) => typeof color !== 'string' || !/^#(?:[\da-f]{3}|[\da-f]{4}|[\da-f]{6}|[\da-f]{8})$/i.test(color)))) {
    return { ok: false, error: 'La palette du gabarit doit contenir au plus 12 couleurs hexadécimales.' };
  }
  if (meta.tags != null && (!Array.isArray(meta.tags) || meta.tags.length > 20 || meta.tags.some((tag) => typeof tag !== 'string' || tag.length > 40))) {
    return { ok: false, error: 'Les étiquettes du gabarit sont invalides.' };
  }
  if (meta.preview != null && (typeof meta.preview !== 'string' || !/^\/(?:uploads|canvas)\/[A-Za-z0-9._/-]+$/.test(meta.preview) || meta.preview.split('/').some((part) => part === '.' || part === '..'))) {
    return { ok: false, error: 'L’aperçu doit référencer une ressource publique locale.' };
  }
  if (meta.slots != null && (!Array.isArray(meta.slots) || meta.slots.length > 50 || meta.slots.some((slot) => !slot || typeof slot !== 'object' || !/^[a-z0-9_-]{1,64}$/i.test(String(slot.id || '')) || !['text', 'image', 'color'].includes(slot.type) || String(slot.label || '').length > 80))) {
    return { ok: false, error: 'Les zones modifiables du gabarit sont invalides.' };
  }
  return { ok: true };
}

module.exports = { MAX_TEMPLATE_BYTES, MAX_TEMPLATE_OBJECTS, validateCanvasTemplate, validateTemplateMetadata };
