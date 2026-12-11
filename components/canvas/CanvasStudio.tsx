'use client';

/**
 * L'atelier graphique — la fenêtre qui s'ouvre au double-clic sur un bloc « Canvas
 * Editor », depuis le menu admin, ou depuis la fiche d'une image de la GED.
 *
 * Trois décisions structurelles :
 *
 * 1. Le canvas vit dans un `ref`, jamais dans l'état React. Un objet Fabric pèse
 *    plusieurs milliers de champs ; le confier à `useState` recréerait l'arbre à
 *    chaque glisser de souris. React n'est donc le spectateur que d'un instantané
 *    petit (`snap`), recalculé sur les événements du moteur.
 * 2. La fenêtre est rendue en `createPortal` sur `document.body` et se moque du
 *    conteneur qui l'appelle : GrapesJS pose des `transform` et des `overflow: hidden`
 *    qui casseraient un plein écran imbriqué.
 * 3. Enregistrer = une seule requête (`POST /ged/canvas-export`) qui écrit le rendu,
 *    la SVG si le document est entièrement vectoriel, et l'état rejouable. Le PNG est
 *    la vérité affichée ; l'état est la vérité rééditable. Les deux portent le même nom
 *    et la même version, sinon la page afficherait un aperçu d'une autre époque.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeft,
  Brush,
  Check,
  Code2,
  Download,
  Eraser,
  Grid3x3,
  Image as ImageIcon,
  Layers,
  LayoutTemplate,
  Link2,
  Loader2,
  Maximize2,
  MousePointer2,
  MoveHorizontal,
  Package,
  Redo2,
  Save,
  Shapes,
  Type,
  Undo2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { createEngine } from '@/lib/canvas/engine';
import type { Engine } from '@/lib/canvas/engine';
import { ensureFonts } from '@/lib/canvas/fonts';
import { ARTBOARDS, resolveSlots } from '@/lib/canvas/document';
import { SOCIAL_PLATFORM_FORMATS } from '@/config/socialFormats.js';
import { htmlBlockToSvg, sanitizeCanvasCss, sanitizeCanvasHtml } from '@/lib/canvas/html-block';
import type { BackgroundSpec, CanvasReference, LayerInfo, ObjectProps, SelectionState, ToolId } from '@/lib/canvas/types';
import { deleteGedAsset, exportCanvas, listGedTemplates, loadImageSize, readGedAsset, readGedAssetState, readGedTemplate, saveGedTemplate, uploadGedAsset, type GedAssetSummary, type GedTemplateSummary } from '@/lib/ged/client';
import { Card, ColorField, Field, Icon, Menu, MenuItem, MenuLabel, NumberField, Row, Segmented, SelectField, SliderField, TextField } from './widgets';
import { BackgroundPanel, ChartPanel, ContentBlocksPanel, ImagePanel, LayerPanel, ObjectPanel, PathPanel, TextPanel } from './panels';
import { GedAssetBrowser } from './GedAssetBrowser';
import '@/components/canvas/canvas.css';

const TOOLS: { id: ToolId; label: string; icon: React.ReactNode }[] = [
  { id: 'select', label: 'Sélection', icon: <MousePointer2 size={16} /> },
  { id: 'hand', label: 'Déplacer le plan', icon: <MoveHorizontal size={16} /> },
  { id: 'text', label: 'Texte', icon: <Type size={16} /> },
  { id: 'brush', label: 'Pinceau', icon: <Brush size={16} /> },
  { id: 'eraser', label: 'Gomme', icon: <Eraser size={16} /> },
];

const SHAPES: { id: ToolId; label: string }[] = [
  { id: 'rect', label: 'Rectangle' },
  { id: 'ellipse', label: 'Cercle' },
  { id: 'line', label: 'Ligne' },
  { id: 'triangle', label: 'Triangle' },
  { id: 'polygon', label: 'Polygone' },
  { id: 'star', label: 'Étoile' },
  { id: 'arrow', label: 'Flèche' },
];
const DEFAULT_HTML_SOURCE = '<h2>Votre titre</h2><p>Ajoutez ici votre contenu HTML à déposer sur la planche.</p>';
const DEFAULT_HTML_CSS = 'h2 { color: #0f9f6e; font-size: 30px; margin: 0 0 12px; } p { font-size: 18px; line-height: 1.4; }';
const CANVAS_ICONS = [
  { id: 'arrow', label: 'Flèche', svg: '<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 48 48"><path d="M8 24h30M26 11l13 13-13 13" fill="none" stroke="#0F9F6E" stroke-width="3" stroke-linecap="square" stroke-linejoin="miter"/></svg>' },
  { id: 'check', label: 'Validation', svg: '<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 48 48"><path d="M8 25l10 10L40 12" fill="none" stroke="#0F9F6E" stroke-width="4" stroke-linecap="square" stroke-linejoin="miter"/></svg>' },
  { id: 'calendar', label: 'Calendrier', svg: '<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 48 48"><path d="M8 13h32v27H8zM15 8v10M33 8v10M8 21h32M15 28h5M27 28h5M15 34h5" fill="none" stroke="#169EC9" stroke-width="2.5" stroke-linecap="square"/></svg>' },
  { id: 'pin', label: 'Lieu', svg: '<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 48 48"><path d="M24 43S10 29 10 19a14 14 0 1 1 28 0c0 10-14 24-14 24z" fill="none" stroke="#EAB616" stroke-width="2.5"/><circle cx="24" cy="19" r="4" fill="none" stroke="#EAB616" stroke-width="2.5"/></svg>' },
  { id: 'star', label: 'Étoile', svg: '<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 48 48"><path d="M24 5l5.8 12 13.2 1.9-9.5 9.3 2.2 13.1L24 35.1l-11.7 6.2 2.2-13.1L5 18.9 18.2 17z" fill="none" stroke="#EAB616" stroke-width="2.5" stroke-linejoin="miter"/></svg>' },
  { id: 'chart', label: 'Graphique', svg: '<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 48 48"><path d="M8 40V8M8 40h33M15 34V24h7v10M27 34V16h7v18M38 34V10h4v24" fill="none" stroke="#169EC9" stroke-width="2.5" stroke-linecap="square"/></svg>' },
  { id: 'plus', label: 'Ajouter', svg: '<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 48 48"><path d="M24 8v32M8 24h32" fill="none" stroke="#0F9F6E" stroke-width="3" stroke-linecap="square"/></svg>' },
  { id: 'heart', label: 'Favori', svg: '<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 48 48"><path d="M24 41 7 24C-2 8 16 1 24 13 32 1 50 8 41 24z" fill="none" stroke="#EAB616" stroke-width="2.5" stroke-linejoin="miter"/></svg>' },
];

type Tab = 'objet' | 'calques' | 'fond' | 'graphique' | 'ged' | 'contenu';

export function CanvasStudio({
  open,
  onClose,
  asset,
  templateId,
  context,
  onInsert,
  allowInsert = true,
  document: initialDocument,
  artboard,
  onTemplateSave,
  embedded = false,
}: {
  open: boolean;
  onClose: () => void;
  /** La planche de la GED à réouvrir (`module/fichier`) ; vide = planche neuve. */
  asset?: string | null;
  /** Un gabarit du catalogue, pour démarrer dessus. */
  templateId?: string | null;
  context?: { pageId?: string; pageSlug?: string; componentId?: string; field?: string };
  /** Appelé quand l'utilisateur rend la planche à la page (bouton « Insérer »). */
  onInsert?: (reference: CanvasReference) => void;
  allowInsert?: boolean;
  document?: unknown;
  artboard?: { width: number; height: number };
  /** Save this design back to its owning social template instead of only the general GED catalog. */
  onTemplateSave?: (input: { document: unknown; width: number; height: number; name: string }) => Promise<void>;
  /** Render inside a host dialog instead of taking over the entire viewport. */
  embedded?: boolean;
}) {
  const host = useRef<HTMLDivElement>(null);
  const engineRef = useRef<Engine | null>(null);
  const [engine, setEngine] = useState<Engine | null>(null);
  const [failed, setFailed] = useState('');
  const [tab, setTab] = useState<Tab>('objet');
  const [sheet, setSheet] = useState<'' | 'gabarits' | 'ged' | 'stats' | 'calques' | 'html' | 'icons'>('');
  const [htmlMode, setHtmlMode] = useState<'block' | 'embed'>('block');
  const [htmlSource, setHtmlSource] = useState(DEFAULT_HTML_SOURCE);
  const [htmlCss, setHtmlCss] = useState(DEFAULT_HTML_CSS);
  const [htmlWidth, setHtmlWidth] = useState(520);
  const [htmlHeight, setHtmlHeight] = useState(280);
  const [safeHtmlPreview, setSafeHtmlPreview] = useState(DEFAULT_HTML_SOURCE);
  const [safeCssPreview, setSafeCssPreview] = useState(DEFAULT_HTML_CSS);
  const [embedHtml, setEmbedHtml] = useState('');
  const [embedCss, setEmbedCss] = useState('.sari-canvas { display: block; max-width: 100%; margin: 0 auto; }\n.sari-canvas img { display: block; width: 100%; height: auto; }');
  /** Un cadre de gabarit en attente d'un média : le prochain choix de la GED le remplit. */
  const [slotPick, setSlotPick] = useState<{ id: string; type: 'text' | 'image' | 'color' } | null>(null);
  const [name, setName] = useState('Planche sans titre');
  const [saving, setSaving] = useState(false);
  /** La référence GED en cours : un état, pas une `ref` — l'en-tête l'affiche. */
  const [currentFile, setCurrentFile] = useState<string | null>(asset || null);
  const [currentTemplateId, setCurrentTemplateId] = useState<string | null>(templateId || null);
  /** Relancer l'atelier après un échec de démarrage : une vie neuve du moteur, pas un rafistolage du canvas marqué. */
  const [retryKey, setRetryKey] = useState(0);
  const [notice, setNotice] = useState<{ kind: 'info' | 'warn'; text: string } | null>(null);
  /** Un fichier du poste survole le plan : on le marque avant le lâcher. */
  const [planOver, setPlanOver] = useState(false);
  const [snap, setSnap] = useState<{
    selection: SelectionState | null;
    props: ObjectProps | null;
    layers: LayerInfo[];
    tool: ToolId;
    zoom: number;
    artboard: { width: number; height: number };
    background: BackgroundSpec;
    brush: { size: number; color: string; smoothing: number };
    grid: { show: boolean; size: number; snap: boolean };
    history: { past: number; future: number; bytes: number };
    dirty: boolean;
    anchors: number;
  }>({
    selection: null,
    props: null,
    layers: [],
    tool: 'select',
    zoom: 1,
    artboard: artboard || { width: 1080, height: 1080 },
    background: { mode: 'solid', color: '#ffffff' },
    brush: { size: 6, color: '#0f172a', smoothing: 0.5 },
    grid: { show: false, size: 20, snap: true },
    history: { past: 0, future: 0, bytes: 0 },
    dirty: false,
    anchors: 0,
  });
  const lastArtboard = useRef({ width: 1080, height: 1080 });
  const [slots, setSlots] = useState<ReturnType<typeof resolveSlots>>([]);
  const [templates, setTemplates] = useState<GedTemplateSummary[]>([]);

  const refresh = useCallback(() => {
    const instance = engineRef.current;
    if (!instance) return;
    const selected = instance.selectedProps();
    lastArtboard.current = instance.getArtboard();
    setSnap((value) => ({
      ...value,
      props: selected,
      layers: instance.layers(),
      tool: instance.getTool(),
      zoom: instance.getZoom(),
      artboard: instance.getArtboard(),
      background: instance.getBackground(),
      brush: instance.getBrush(),
      grid: instance.getGrid(),
      history: instance.historyStats(),
      dirty: instance.isDirty(),
      anchors: instance.pathAnchorCount(),
    }));
  }, []);

  const resizeArtboard = useCallback((width: number, height: number) => {
    const instance = engineRef.current;
    if (!instance) return;
    instance.setArtboard(width, height);
    const rect = host.current?.getBoundingClientRect();
    if (rect) instance.fitTo({ width: rect.width || 900, height: rect.height || 620 });
    lastArtboard.current = instance.getArtboard();
    refresh();
  }, [refresh]);

  // La fenêtre est détruite à la fermeture : un canvas caché qui continue d'écouter
  // la souris et de rendre coûterait du cadre par seconde pour rien.
  useEffect(() => {
    if (!open) return;
    if (!host.current) {
      // Un effet monté avant la pose du `ref` (réordre de React, fenêtre rouverte trop
      // vite) ne doit pas laisser l'atelier sans moteur : on se redonne un tour.
      queueMicrotask(() => {
        if (host.current) setRetryKey((value) => value + 1);
      });
      return;
    }
    let cancelled = false;
    let created: Engine | null = null;
    setFailed('');
    // La référence s'initialise ici et non dans un effet dédié : ouverte sur un asset,
    // la planche sait déjà où elle se réécrit.
    setCurrentFile(asset || null);
    setCurrentTemplateId(templateId || null);
    void ensureFonts();

    (async () => {
      try {
        const rect = host.current!.getBoundingClientRect();
        const instance = await createEngine({
          element: ensureCanvas(host.current!),
          width: Math.max(320, Math.floor(rect.width || 900)),
          height: Math.max(240, Math.floor(rect.height || 620)),
          background: { mode: 'solid', color: '#ffffff' },
          onEvent: (event) => {
            if (event.type === 'selection') setSnap((value) => ({ ...value, selection: event.state }));
            if (event.type === 'error') setNotice({ kind: 'warn', text: event.message });
            refresh();
          },
        });
        if (cancelled) {
          instance.destroy();
          return;
        }
        created = instance;
        engineRef.current = instance;
        setEngine(instance);

        // À l'ouverture, le format vient de l'appelant (bloc de page, gabarit) ou du
        // dernier format utilisé en séance ; 1080 carré reste le défaut de l'atelier.
        const width = artboard?.width || lastArtboard.current.width;
        const height = artboard?.height || lastArtboard.current.height;
        instance.setArtboard(width, height);
        instance.fitTo({ width: rect.width || 900, height: rect.height || 620 });

        const loaded = await pickSource({ instance, asset, templateId, document: initialDocument });
        if (artboard) instance.setArtboard(artboard.width, artboard.height);
        // Le format peut avoir changé sous le plan (gabarit A3, story 1080×1920) : sans
        // ce second ajustement, on ouvrait une affiche par le haut et le bas restait hors
        // de l'écran — le repositionnement de la vue n'existait pas encore.
        instance.fitTo({ width: rect.width || 900, height: rect.height || 620 });
        if (loaded) {
          setName(loaded.title);
          setSlots(loaded.slots);
          if (loaded.notice) setNotice({ kind: loaded.notice.kind, text: loaded.notice.text });
        }
        refresh();
      } catch (error) {
        // Un moteur mort à mi-chemin laisse un canvas marqué derrière lui : sans purge,
        // l'essai suivant échouerait pour ce seul motif.
        if (host.current) purgeFabricDom(host.current);
        if (!cancelled) setFailed(error instanceof Error ? error.message : "L'atelier n’a pas pu démarrer.");
      }
    })();

    return () => {
      cancelled = true;
      created?.destroy();
      engineRef.current = null;
      setEngine(null);
    };
    // Ouverture = une vie de moteur. Tout le reste (sélections, onglets) passe par
    // `refresh`, pour ne pas recréer le canvas pendant une édition.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, asset, templateId, retryKey]);

  // L'état dont dépend « fermer » (planche modifiée ? panne en cours ?) est lu par le
  // raccourci `Échap`, monté avant le corps rendu : deux références tenues à jour par un
  // effet, plutôt qu'une fermeture figée à l'état de son propre montage — écrire dans une
  // référence pendant le rendu est explicitement interdit.
  const dirtyRef = useRef(false);
  const noticeKindRef = useRef<'' | 'info' | 'warn'>('');
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      const instance = engineRef.current;
      const typing = /^(INPUT|TEXTAREA|SELECT)$/.test((event.target as HTMLElement)?.tagName || '') || (event.target as HTMLElement)?.isContentEditable;
      if (event.key === 'Escape' && !typing) {
        event.preventDefault();
        // `Échap` refuse de jeter un travail non enregistré, comme le bouton « Fermer ».
        if (dirtyRef.current && noticeKindRef.current === 'warn' && !window.confirm('La planche n’est pas enregistrée. Fermer quand même ?')) return;
        onClose();
        return;
      }
      if (!instance) return;
      if (typing) return;
      const meta = event.ctrlKey || event.metaKey;
      if (meta && event.key.toLowerCase() === 'z') {
        event.preventDefault();
        if (event.shiftKey) instance.redo();
        else instance.undo();
        refresh();
      } else if (meta && event.key.toLowerCase() === 'y') {
        event.preventDefault();
        instance.redo();
        refresh();
      } else if (meta && event.key.toLowerCase() === 'd') {
        event.preventDefault();
        void instance.duplicate();
      } else if (meta && event.key.toLowerCase() === 'a') {
        event.preventDefault();
        // La sélection multiple se construit dans le moteur : un `ActiveSelection`
        // fabriqué ici même aurait des coordonnées relatives fausses.
        instance.selectAll();
        refresh();
      } else if (event.key === 'Delete' || event.key === 'Backspace') {
        event.preventDefault();
        instance.remove();
      } else if (event.key.startsWith('Arrow')) {
        const step = event.shiftKey ? 10 : 1;
        event.preventDefault();
        instance.nudge(event.key === 'ArrowLeft' ? -step : event.key === 'ArrowRight' ? step : 0, event.key === 'ArrowUp' ? -step : event.key === 'ArrowDown' ? step : 0);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose, refresh]);

  useEffect(() => {
    dirtyRef.current = snap.dirty;
    noticeKindRef.current = notice?.kind || '';
  }, [snap.dirty, notice]);

  // Redimensionnement de la fenêtre : le canvas suit, le plan garde sa place.
  useEffect(() => {
    if (!open) return;
    const onResize = () => {
      const instance = engineRef.current;
      const node = host.current;
      if (!instance || !node) return;
      const rect = node.getBoundingClientRect();
      instance.canvas.setDimensions({ width: Math.max(320, rect.width), height: Math.max(240, rect.height) });
      instance.fitTo({ width: rect.width, height: rect.height });
      void instance.render();
      refresh();
    };
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(onResize) : null;
    if (observer && host.current) observer.observe(host.current);
    window.addEventListener('resize', onResize);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', onResize);
    };
  }, [open, refresh]);

  const save = async (target: 'same' | 'new' | 'image') => {
    const instance = engineRef.current;
    if (!instance) return;
    setSaving(true);
    setNotice(null);
    try {
      const state = JSON.parse(instance.serialize());
      const png = await instance.toPngDataUrl({ scale: 1, format: 'png' });
      let svg: string | undefined;
      let vectorOnly = false;
      let note: string | null = null;
      // PNG + Fabric JSON sont les livrables indispensables. Un échec du SVG
      // facultatif ne doit pas empêcher d'enregistrer la planche (objets/effets SVG
      // tiers peuvent ne pas implémenter toSVG correctement).
      try {
        const vector = await instance.toSvgString();
        svg = vector.svg;
        vectorOnly = vector.vectorOnly;
        note = vector.note;
      } catch (error) {
        note = `SVG ignoré (${error instanceof Error ? error.message : 'export vectoriel indisponible'}); PNG et planche éditable enregistrés.`;
      }
      const payload = {
        file: target === 'same' && currentFile ? currentFile : undefined,
        kind: target === 'image' ? 'image' : 'canvas',
        name: name || 'planche',
        title: name,
        alt: name,
        tags: ['atelier'],
        width: instance.getArtboard().width,
        height: instance.getArtboard().height,
        png: png.replace(/^data:image\/png;base64,/, ''),
        svg: vectorOnly ? svg : undefined,
        state,
        source: { ...context, origin: 'atelier' as const },
      };
      const result = await exportCanvas(payload);
      setCurrentFile(result.asset.file);
      instance.markSaved();
      setNotice({
        kind: vectorOnly ? 'info' : 'warn',
        text: `${note || 'Planche enregistrée.'} (${result.asset.file}${result.version > 1 ? ` · v${result.version}` : ''})`,
      });
      const reference: CanvasReference = {
        file: result.asset.file,
        url: result.asset.url,
        kind: result.asset.kind,
        prefix: result.asset.prefix,
        width: result.asset.width,
        height: result.asset.height,
        version: result.version,
      };
      if (target !== 'new' && allowInsert && onInsert) onInsert(reference);
      refresh();
      return reference;
    } catch (error) {
      // Échouer puis laisser l'hôte refermer la fenêtre, c'est jeter la planche : la
      // panne est annoncée, `null` est rendu, et rien ne se ferme. L'utilisateur garde
      // sa planche sous les yeux et peut réessayer.
      setNotice({
        kind: 'warn',
        text: `Enregistrement impossible : ${error instanceof Error ? error.message : 'réponse inattendue du serveur'}. La planche reste ouverte.`,
      });
    } finally {
      setSaving(false);
    }
  };

  const download = async (what: 'png' | 'svg' | 'json') => {
    const instance = engineRef.current;
    if (!instance) return;
    if (what === 'json') {
      triggerDownload(new Blob([instance.serialize()], { type: 'application/json' }), `${slug(name)}.sari.canvas.json`);
      return;
    }
    if (what === 'png') {
      const url = await instance.toPngDataUrl({ scale: 2, format: 'png' });
      triggerDownload(dataUrlToBlob(url), `${slug(name)}@2x.png`);
      return;
    }
    const { svg, note } = await instance.toSvgString();
    setNotice(note ? { kind: 'warn', text: note } : null);
    triggerDownload(new Blob([svg], { type: 'image/svg+xml' }), `${slug(name)}.svg`);
  };

  const copyHtml = async () => {
    const instance = engineRef.current;
    if (!instance) return;
    const url = currentFile ? (await readGedAsset(currentFile)).asset.url : await instance.toPngDataUrl({ scale: 2, format: 'png' });
    const html = `<figure class="sari-canvas"><img src="${url}" alt="${(name || '').replace(/"/g, '&quot;')}" width="${instance.getArtboard().width}" height="${instance.getArtboard().height}" loading="lazy" decoding="async"></figure>`;
    try {
      await navigator.clipboard.writeText(html);
      setNotice({ kind: 'info', text: 'Bloc HTML copié — collable dans un bloc code de l’éditeur de page.' });
    } catch {
      setNotice({ kind: 'warn', text: 'Le presse-papiers est refusé par le navigateur ; téléchargez le fichier à la place.' });
    }
  };

  const openEmbedEditor = async () => {
    const instance = engineRef.current;
    if (!instance) return;
    try {
      const url = currentFile ? (await readGedAsset(currentFile)).asset.url : await instance.toPngDataUrl({ scale: 2, format: 'png' });
      const alt = (name || 'Visuel').replace(/[<>"&]/g, '');
      setEmbedHtml(`<figure class="sari-canvas"><img src="${url}" alt="${alt}" width="${instance.getArtboard().width}" height="${instance.getArtboard().height}" loading="lazy" decoding="async"></figure>`);
      setHtmlMode('embed');
      setSheet('html');
    } catch (error) {
      setNotice({ kind: 'warn', text: error instanceof Error ? error.message : 'Impossible de préparer le code d’intégration.' });
    }
  };

  const copyEmbedCode = async () => {
    try {
      await navigator.clipboard.writeText(`<style>\n${embedCss}\n</style>\n${embedHtml}`);
      setNotice({ kind: 'info', text: 'Code HTML et CSS copié dans le presse-papiers.' });
    } catch {
      setNotice({ kind: 'warn', text: 'Le presse-papiers est refusé par le navigateur.' });
    }
  };

  const insertHtmlBlock = async () => {
    const instance = engineRef.current;
    if (!instance) return;
    try {
      const svg = htmlBlockToSvg(htmlSource, htmlCss, htmlWidth, htmlHeight);
      const object = await instance.addSvg(svg, {
        as: 'image', width: htmlWidth, height: htmlHeight, at: instance.pointer(),
      });
      if (!object) throw new Error('Le fragment HTML est vide ou invalide.');
      setSheet('');
      setNotice({ kind: 'info', text: 'Bloc HTML ajouté comme calque image déplaçable et redimensionnable. Le contenu est assaini; éditez le code et réinsérez-le pour le modifier.' });
      refresh();
    } catch (error) {
      setNotice({ kind: 'warn', text: error instanceof Error ? error.message : 'Insertion HTML impossible.' });
    }
  };

  const insertCanvasIcon = async (icon: (typeof CANVAS_ICONS)[number]) => {
    const instance = engineRef.current;
    if (!instance) return;
    try {
      await instance.addSvg(icon.svg, { as: 'objects', width: 120, height: 120, at: instance.pointer() });
      setSheet('');
      setNotice({ kind: 'info', text: `Icône « ${icon.label} » insérée en objets vectoriels modifiables.` });
      refresh();
    } catch (error) {
      setNotice({ kind: 'warn', text: error instanceof Error ? error.message : `Insertion de l’icône « ${icon.label} » impossible.` });
    }
  };

  /**
   * Le catalogue des gabarits. Une réponse vide est un état normal — les gabarits
   * vivent dans `public/canvas/templates/` et Next les sert en statique — donc on
   * relit le disque par ce chemin avant de dire « vide ».
   */
  const openTemplates = async () => {
    setSheet('gabarits');
    if (templates.length) return;
    // Le catalogue peut être muet (backend partiel) : on relit `index.json` en statique
    // avant de conclure à un magasin vide, sinon l'écran affiche « Catalogue vide » alors
    // que les cinq gabarits livrés sont sur le disque.
    const guessed = await guessTemplates();
    if (guessed.length) {
      setTemplates(guessed);
      return;
    }
    try {
      const result = await listGedTemplates();
      if (result.templates.length) {
        setTemplates(result.templates);
        return;
      }
      throw new Error('vide');
    } catch {
      setNotice({ kind: 'warn', text: 'Catalogue injoignable : les gabarits sont relus un à un depuis public/canvas/templates.' });
      const guessed = await guessTemplates();
      if (guessed.length) setTemplates(guessed);
      else setNotice({ kind: 'warn', text: 'Aucun gabarit trouvé : ni le catalogue, ni public/canvas/templates/index.json n’ont répondu. Vérifiez que le dossier est déployé.' });
    }
  };

  const applyTemplate = async (id: string) => {
    const instance = engineRef.current;
    if (!instance) {
      // Un « rien ne se passe » est le pire des diagnostics : ici, l'atelier n'a pas de
      // moteur (démarrage raté) — et sans ce message, le clic sur la vignette ne dit rien.
      setNotice({ kind: 'warn', text: "Aucun atelier ouvert : l'application d'un gabarit demande un moteur en vie. Redémarrez l'atelier." });
      return;
    }
    try {
      const { meta, template } = await readGedTemplate(id);
      instance.setArtboard(meta.format.width, meta.format.height);
      const result = await instance.loadResilient(template);
      setSlots(resolveSlots(template));
      setName(meta.title);
      setCurrentTemplateId(id);
      setSheet('');
      setNotice({
        kind: result.partial ? 'warn' : 'info',
        text: result.partial
          ? `Gabarit « ${meta.title} » appliqué sans ses images (${result.dropped.length} visuel${result.dropped.length > 1 ? 's' : ''} introuvable${result.dropped.length > 1 ? 's' : ''}) — les calques, textes et formats sont là.`
          : `Gabarit « ${meta.title} » appliqué. Les zones modifiables sont dans le panneau de droite.`,
      });
      refresh();
    } catch (error) {
      const direct = await fetchJsonFromStatic(id);
      if (!direct) {
        setNotice({ kind: 'warn', text: `Gabarit « ${id} » non chargé : ${error instanceof Error ? error.message : 'lecture impossible'}.` });
        return;
      }
      const size = (direct as { sariStudio?: { width?: number; height?: number } }).sariStudio;
      if (size?.width && size?.height) instance.setArtboard(size.width, size.height);
      await instance.loadResilient(direct);
      setSlots(resolveSlots(direct));
      setSheet('');
      setName(String(id));
      setCurrentTemplateId(id);
      setNotice({ kind: 'info', text: `Gabarit « ${id} » appliqué en lisant le fichier directement.` });
      refresh();
    }
  };

  const openGed = async (asset: GedAssetSummary) => {
    const instance = engineRef.current;
    if (!instance) return;
    if (slotPick) {
      // « Poser dans ce cadre » : le média rejoint la zone du gabarit, il ne s'ajoute
      // pas en vrac au-dessus de tout — c'est ce qui manquait pour remplir un cadre.
      const index = snap.layers.findIndex((layer) => layer.id === slotPick.id);
      setSlotPick(null);
      setSheet('');
      if (index >= 0) {
        instance.selectIndex(index);
        if (slotPick.type === 'color') instance.setPaint('fill', { kind: 'solid', color: asset.url });
        else if (slotPick.type === 'image') await instance.replaceImage(asset.url);
        else instance.setText({ text: asset.title || asset.name });
        setNotice({ kind: 'info', text: `« ${asset.title || asset.name} » posé dans le cadre « ${slotPick.id} ».` });
        refresh();
        return;
      }
      setNotice({ kind: 'warn', text: `Cadre « ${slotPick.id} » introuvable dans les calques : le visuel est posé sur la planche.` });
    }
    if (asset.kind === 'canvas') {
      await openAsset(asset.file);
      return;
    }
    try {
      // Un SVG de la GED devient des objets modifiables (dégroupables, repeignables)
      // et non une image rasterisée : c'est le « SVG importé éditable » du besoin.
      const at = instance.pointer();
      if (/\.svg$/i.test(asset.url)) await instance.addSvg(await fetchSvgText(asset.url), { at });
      else await instance.addImage(asset.url, { fit: 'contain', insetSize: true, at });
    } catch (error) {
      setNotice({ kind: 'warn', text: error instanceof Error ? error.message : `Visuel non chargeable : ${asset.url}` });
      return;
    }
    setSheet('');
    refresh();
  };

  const openAsset = async (file: string) => {
    const instance = engineRef.current;
    if (!instance) return;
    let asset: GedAssetSummary;
    try {
      asset = (await readGedAsset(file)).asset;
    } catch {
      asset = fallbackAsset(file);
    }
    setCurrentTemplateId(null);
    let state: unknown = null;
    try {
      state = (await readGedAssetState(asset.file || file)).state;
    } catch {
      state = null;
    }
    if (state) {
      const result = await instance.loadResilient(state);
      setNotice({
        kind: result.partial ? 'warn' : 'info',
        text: result.partial
          ? `Réédition de ${asset.file} — ${result.dropped.length} image(s) du document étaient introuvables sur le disque et ont été retirées de la planche.`
          : `Réédition de ${asset.file}${asset.version > 1 ? ` (v${asset.version})` : ''} — l’état éditable est complet.`,
      });
      setCurrentFile(asset.file);
      setName(asset.title || asset.name);
      setSlots(resolveSlots(state));
      refresh();
      return;
    }
    const size = await loadImageSize(asset.url).catch(() => ({ width: asset.width, height: asset.height }));
    if (!size.width || !size.height) {
      // Le fichier n'est pas là où son URL le dit : mieux vaut le dire que poser un
      // fond blanc de 1080×1080 et laisser chercher l'utilisateur.
      setNotice({ kind: 'warn', text: `Visuel non chargeable : ${asset.url}. Le fichier est absent de public/uploads/${asset.file} (ou n’est pas une image) — le récupérer dans la GED, ou le re-poser depuis ce poste.` });
      return;
    }
    instance.setArtboard(size.width || 1080, size.height || 1080);
    try {
      if (/\.svg$/i.test(asset.url)) await instance.addSvg(await fetchSvgText(asset.url));
      else await instance.addImage(asset.url, { fit: 'contain', insetSize: true });
    } catch (error) {
      setNotice({ kind: 'warn', text: error instanceof Error ? error.message : `Visuel non chargeable : ${asset.url}` });
      return;
    }
    setNotice({ kind: 'warn', text: 'Aucun état éditable pour ce fichier : la planche repart du rendu, les calques d’origine sont perdus.' });
    setCurrentFile(asset.file);
    setName(asset.title || asset.name);
    setSlots([]);
    refresh();
  };

  /**
   * Le dépôt sur le plan : un fichier du poste, ou une vignette de la GED.
   *
   * Les deux passent par le même chemin et atterrissent SOUS LE CURSEUR — un dépôt qui
   * pose son objet ailleurs que là où la main l'a lâché est un dépôt raté. La vignette
   * GED voyage en `application/x-sari-ged` (voir `GedAssetBrowser`) ; à défaut, on lit
   * `Files`, et un lien simple est ignoré.
   */
  const dropOnPlan = async (event: React.DragEvent) => {
    const instance = engineRef.current;
    if (!instance) return;
    const at = instance.pointerFromEvent(event.nativeEvent);
    const raw = event.dataTransfer?.getData('application/x-sari-ged');
    if (raw) {
      event.preventDefault();
      setPlanOver(false);
      try {
        const ref = JSON.parse(raw) as { file?: string; url?: string; kind?: string };
        if (ref.kind === 'canvas' && ref.file) {
          void openAsset(ref.file);
          return;
        }
        if (ref.url) {
          if (/\.svg$/i.test(ref.url)) await instance.addSvg(await fetchSvgText(ref.url), { at });
          else await instance.addImage(ref.url, { fit: 'contain', insetSize: true, at });
          setNotice({ kind: 'info', text: `« ${ref.file || ref.url} » posé sur la planche.` });
          refresh();
        }
      } catch (error) {
        setNotice({ kind: 'warn', text: error instanceof Error ? error.message : 'Dépôt impossible.' });
      }
      return;
    }
    const file = Array.from(event.dataTransfer?.files || [])[0];
    if (!file) return;
    event.preventDefault();
    setPlanOver(false);
    void importFromDesk(file, at);
  };

  /**
   * Importer depuis ce poste, sans passer par la liste : le fichier est écrit dans la
   * GED (donc réutilisable ailleurs) puis posé sur la planche. Un SVG est importé en
   * objets, comme depuis le navigateur.
   */
  /**
   * Importer depuis ce poste, sans passer par la liste : le fichier est écrit dans la
   * GED (donc réutilisable ailleurs) puis posé sur la planche. Un SVG est importé en
   * objets, comme depuis le navigateur.
   */
  const importFromDesk = async (file: File | undefined, at?: { x: number; y: number }) => {
    const instance = engineRef.current;
    if (!instance || !file) return;
    setNotice({ kind: 'info', text: `Import de « ${file.name} » dans la GED…` });
    try {
      const asset = await uploadGedAsset({ file, kind: /\.svg$/i.test(file.name) ? 'svg' : 'image', title: file.name.replace(/\.[^.]+$/, ''), tags: ['import'] });
      if (/\.svg$/i.test(asset.url)) await instance.addSvg(await fetchSvgText(asset.url), { at });
      else await instance.addImage(asset.url, { fit: 'contain', insetSize: true, at });
      setNotice({ kind: 'info', text: `« ${asset.title || asset.name} » importé et posé (${asset.file}) — il est sélectionné : glissez-le, ou servez-vous des poignées.` });
    } catch (error) {
      setNotice({ kind: 'warn', text: error instanceof Error ? error.message : 'Import impossible.' });
    } finally {
      setSheet('');
      setPlanOver(false);
      refresh();
    }
  };

  const dropRef = useRef<(event: React.DragEvent) => Promise<void>>(async () => undefined);
  // Le dépôt n'a pas besoin d'une visée parfaite : si la fenêtre porte le fichier (et que
  // la zone du plan ne l'a pas réclamé), on pose au dernier pointeur connu du plan. La
  // fonction est relue à chaque rendu — la déclarer dans un `useEffect` plus haut la
  // figerait sur un closure périmé, et le lint du projet le refuse à juste titre.
  useEffect(() => {
    dropRef.current = dropOnPlan;
  });
  useEffect(() => {
    if (!open) return;
    const onDragOver = (event: DragEvent) => {
      if (!Array.from(event.dataTransfer?.types || []).some((t) => t === 'Files' || t === 'application/x-sari-ged')) return;
      event.preventDefault();
    };
    const onDrop = (event: DragEvent) => {
      if (event.defaultPrevented) return;
      const has = Array.from(event.dataTransfer?.types || []).some((t) => t === 'Files' || t === 'application/x-sari-ged');
      if (!has) return;
      event.preventDefault();
      void dropRef.current({ dataTransfer: event.dataTransfer, nativeEvent: event, preventDefault: () => undefined } as unknown as React.DragEvent);
    };
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('drop', onDrop);
    };
  }, [open]);

  const saveSocialTemplate = async () => {
    const instance = engineRef.current;
    if (!instance || !onTemplateSave) return;
    try {
      const artboard = instance.getArtboard();
      await onTemplateSave({ document: JSON.parse(instance.serialize()), width: artboard.width, height: artboard.height, name });
      instance.markSaved();
      setNotice({ kind: 'info', text: `Composition enregistrée dans le modèle social « ${name} ».` });
    } catch (error) {
      setNotice({ kind: 'warn', text: error instanceof Error ? error.message : 'Enregistrement du modèle social impossible.' });
    }
  };

  const publishTemplate = async () => {
    const instance = engineRef.current;
    if (!instance) return;
    const id = currentTemplateId || slug(name);
    try {
      await saveGedTemplate({
        id,
        meta: {
          id,
          title: name,
          description: 'Publié depuis l’atelier.',
          category: 'Atelier',
          format: { width: instance.getArtboard().width, height: instance.getArtboard().height, name: 'libre', orientation: instance.getArtboard().width === instance.getArtboard().height ? 'carré' : instance.getArtboard().width > instance.getArtboard().height ? 'paysage' : 'portrait' },
          palette: ['#0f172a', '#f8fafc'],
          preview: null,
          file: `${id}.json`,
          tags: ['atelier'],
          updatedAt: new Date().toISOString(),
          slots: slots.length ? slots.map((slot) => ({ id: slot.id, type: slot.type, label: slot.label, target: slot.id, default: slot.current, maxLength: slot.maxLength })) : undefined,
        } as GedTemplateSummary,
        template: JSON.parse(instance.serialize()),
      });
      setCurrentTemplateId(id);
      setTemplates([]);
      setNotice({ kind: 'info', text: `Gabarit « ${name} » publié ou révisé dans public/canvas/templates/${id}.json.` });
    } catch (error) {
      setNotice({ kind: 'warn', text: error instanceof Error ? error.message : 'Publication du gabarit impossible.' });
    }
  };

  if (!open) return null;

  const props = snap.props;
  const selection = snap.selection;

  /**
   * Fermer, en refusant de jeter un travail non enregistré.
   *
   * Deux trous connus : un enregistrement qui échoue laissait l'hôte refermer la fenêtre
   * quand même (la planche partait avec elle), et `Échap` fermait sans ménagement.
   */
  const leave = () => {
    if (snap.dirty && notice?.kind === 'warn') {
      if (!window.confirm('La planche n’est pas enregistrée. Fermer quand même ?')) return;
    }
    onClose();
  };


  const body = (
    <div className={embedded ? 'sc-shell sc-shell--pick' : 'sc-shell'} role={embedded ? undefined : 'dialog'} aria-modal={embedded ? undefined : true} aria-label={embedded ? undefined : 'Atelier graphique'}>
      <header className="sc-bar">
        <button type="button" className="sc-btn sc-btn--ghost" title="Fermer (Échap)" onClick={leave}>
          <ArrowLeft size={14} /> Fermer
        </button>
        <span className="sc-title">
          <input value={name} onChange={(event) => setName(event.target.value)} aria-label="Nom de la planche" />
          <small>
            {snap.artboard.width}×{snap.artboard.height}
            {currentFile ? ` · ${currentFile}` : ''}
            {snap.dirty ? ' · non enregistré' : ''}
          </small>
        </span>
        <span className="sc-bar__spacer" />
        <button type="button" className="sc-btn sc-btn--sm sc-history-action" aria-label="Annuler la dernière modification (Ctrl+Z)" title="Annuler la dernière modification (Ctrl+Z)" disabled={!snap.history.past} onClick={() => { engineRef.current?.undo(); refresh(); }}>
          <Undo2 size={14} /><span>Annuler</span>
        </button>
        <button type="button" className="sc-btn sc-btn--sm sc-history-action" aria-label="Rétablir la modification (Ctrl+Maj+Z)" title="Rétablir la modification (Ctrl+Maj+Z)" disabled={!snap.history.future} onClick={() => { engineRef.current?.redo(); refresh(); }}>
          <Redo2 size={14} /><span>Rétablir</span>
        </button>
        <span className="sc-seg" role="group" aria-label="Zoom">
          <button type="button" title="Zoom arrière" onClick={() => engine?.setZoom(engine.getZoom() / 1.2)}>
            <ZoomOut size={13} />
          </button>
          <button type="button" title="Ajuster" onClick={() => engine?.fitTo({ width: host.current?.clientWidth || 900, height: host.current?.clientHeight || 600 })}>
            {Math.round(snap.zoom * 100)}%
          </button>
          <button type="button" title="Zoom avant" onClick={() => engine?.setZoom(engine.getZoom() * 1.2)}>
            <ZoomIn size={13} />
          </button>
        </span>
        <Menu label="Exporter" icon={<Download size={14} />}>
          <MenuLabel>Rendu</MenuLabel>
          <MenuItem onClick={() => void download('png')} hint="×2">
            PNG
          </MenuItem>
          <MenuItem onClick={() => void download('svg')} hint={selection ? undefined : 'si vectoriel'}>
            SVG
          </MenuItem>
          <MenuLabel>Reprise</MenuLabel>
          <MenuItem onClick={() => void download('json')}>État de l’atelier (JSON)</MenuItem>
          <div className="sc-menu__sep" />
          <MenuItem onClick={() => void copyHtml()}>Copier le bloc HTML</MenuItem>
          <MenuItem onClick={() => void openEmbedEditor()}><Code2 size={13} /> Éditer le code HTML/CSS</MenuItem>
          {onTemplateSave ? <MenuItem onClick={() => void saveSocialTemplate()}>Enregistrer dans le modèle social</MenuItem> : null}
          <MenuItem onClick={() => void publishTemplate()}>Publier comme gabarit</MenuItem>
        </Menu>
        <Menu label="Enregistrer" icon={<Save size={14} />} className="sc-menu">
          <MenuLabel>Dans la GED</MenuLabel>
          <MenuItem onClick={() => void save(currentFile ? 'same' : 'new')} hint={currentFile ? 'nouvelle version' : 'nouveaux fichiers'}>
            <Check size={13} /> Enregistrer la planche
          </MenuItem>
          <MenuItem onClick={() => void save('new')}>Enregistrer comme nouvelle planche</MenuItem>
          <MenuItem onClick={() => void save('image')} hint="IMG_">
            Enregistrer comme image
          </MenuItem>
          <div className="sc-menu__sep" />
          <MenuItem
            onClick={() => {
              if (currentFile) void deleteGedAsset(currentFile).then(() => onClose());
            }}
          >
            Supprimer de la GED
          </MenuItem>
        </Menu>
        {allowInsert && onInsert ? (
          <button
            type="button"
            className="sc-btn sc-btn--primary"
            onClick={() => {
              void save('same').then((reference) => reference && onInsert(reference));
            }}
            disabled={saving}
          >
            {saving ? <Loader2 size={14} className="spin" /> : <Link2 size={14} />} Insérer dans la page
          </button>
        ) : null}
      </header>

      <div className="sc-body">
        <nav className="sc-rail" aria-label="Outils">
          <div className="sc-rail__group">
            <span className="sc-rail__label">Outils</span>
            {TOOLS.map((tool) => (
              <button key={tool.id} type="button" className="sc-tool" aria-pressed={snap.tool === tool.id} title={tool.label} onClick={() => (engine?.setTool(tool.id), refresh())}>
                {tool.icon}
                <span>{tool.label.slice(0, 4)}</span>
              </button>
            ))}
            <Menu label="" icon={<Shapes size={16} />}>
              <MenuLabel>Formes — un clic pose la forme</MenuLabel>
              {SHAPES.map((shape) => (
                <MenuItem
                  key={shape.id}
                  // `setTool('rect')` ne fabriquait rien du tout : les formes ne sont pas
                  // des outils, et l'atelier se retrouvait avec un outil inconnu — plus de
                  // sélection, plus de rectangle pointé-étendu, une planche morte. Un clic
                  // pose donc la forme, sous le curseur si l'atelier en a un.
                  onClick={() => {
                    const instance = engineRef.current;
                    if (!instance) return;
                    instance.addShape(shape.id as 'rect', instance.pointer());
                    refresh();
                  }}
                >
                  {shape.label}
                </MenuItem>
              ))}
            </Menu>
          </div>
          <div className="sc-rail__group">
            <span className="sc-rail__label">Poser</span>
            <button
              type="button"
              className="sc-tool"
              title="Zone de texte — ou l'outil Texte, puis un clic n'importe où sur le plan"
              onClick={() => {
                const instance = engineRef.current;
                if (!instance) return;
                instance.addText('Votre texte', instance.pointer());
                refresh();
              }}
            >
              <Type size={16} />
              <span>Texte</span>
            </button>
            <button type="button" className="sc-tool" title="Image de la GED" onClick={() => setSheet(sheet === 'ged' ? '' : 'ged')}>
              <ImageIcon size={16} />
              <span>GED</span>
            </button>
            <button type="button" className="sc-tool" title="Insérer un bloc HTML/CSS assaini" onClick={() => { setHtmlMode('block'); setSheet('html'); }}>
              <Code2 size={16} />
              <span>HTML</span>
            </button>
            <button type="button" className="sc-tool" title="Insérer une icône vectorielle" onClick={() => setSheet('icons')}>
              <Shapes size={16} />
              <span>Icône</span>
            </button>
            <button type="button" className="sc-tool" title="Gabarits" onClick={() => (sheet === 'gabarits' ? setSheet('') : void openTemplates())}>
              <LayoutTemplate size={16} />
              <span>Gabarit</span>
            </button>
          </div>
          <div className="sc-rail__group">
            <span className="sc-rail__label">Aide</span>
            <button type="button" className="sc-tool" aria-pressed={snap.grid.show} title="Grille et magnétisme" onClick={() => (engine?.setGrid({ show: !snap.grid.show, snap: !snap.grid.snap }), refresh())}>
              <Grid3x3 size={16} />
              <span>Grille</span>
            </button>
            <button type="button" className="sc-tool" aria-pressed={sheet === 'stats'} title="Statistiques de la planche" onClick={() => setSheet(sheet === 'stats' ? '' : 'stats')}>
              <Package size={16} />
              <span>États</span>
            </button>
          </div>
        </nav>

        <main className="sc-stage">
          <div className="sc-stage__head">
            {snap.tool === 'brush' || snap.tool === 'eraser' ? (
              <>
                <SliderField
                  label="Taille"
                  value={snap.brush.size}
                  min={1}
                  max={160}
                  onChange={(size) => {
                    engine?.setBrush({ size });
                    // Le curseur est « contrôlé » : sans relecture immédiate, le pouce
                    // restait collé à l'ancienne valeur et le réglage paraissait mort.
                    setSnap((value) => ({ ...value, brush: { ...value.brush, size } }));
                  }}
                  onCommit={(size) => engine?.setBrush({ size })}
                  unit="px"
                />
                <span
                  title={`Pointe de ${snap.brush.size} px${snap.tool === 'eraser' ? ` — la gomme gratte à ${Math.round(snap.brush.size * 1.6)} px` : ''}`}
                  style={{ width: 26, height: 26, display: 'grid', placeItems: 'center' }}
                >
                  <span
                    style={{
                      display: 'block',
                      width: Math.max(3, Math.min(22, snap.brush.size / 6)),
                      height: Math.max(3, Math.min(22, snap.brush.size / 6)),
                      borderRadius: '50%',
                      background: snap.tool === 'eraser' ? 'transparent' : snap.brush.color,
                      border: snap.tool === 'eraser' ? '1px dashed #94a3b8' : 'none',
                    }}
                  />
                </span>
                <SliderField
                  label="Fluidité"
                  value={snap.brush.smoothing}
                  min={0}
                  max={90}
                  step={5}
                  onChange={(smoothing) => {
                    engine?.setBrush({ smoothing });
                    setSnap((value) => ({ ...value, brush: { ...value.brush, smoothing } }));
                  }}
                  onCommit={(smoothing) => engine?.setBrush({ smoothing })}
                />
                <ColorField
                  label="Couleur"
                  value={snap.brush.color}
                  onChange={(color) => {
                    engine?.setBrush({ color });
                    setSnap((value) => ({ ...value, brush: { ...value.brush, color } }));
                  }}
                  onCommit={(color) => engine?.setBrush({ color })}
                />
              </>
            ) : (
              <>
                <Segmented
                  value={tab}
                  onChange={(next) => setTab(next as Tab)}
                  options={[
                    { value: 'objet', label: 'Objet' },
                    { value: 'calques', label: 'Calques' },
                    { value: 'fond', label: 'Fond' },
                    { value: 'graphique', label: 'Graphique' },
                    { value: 'ged', label: 'GED' },
                    { value: 'contenu', label: 'Blocs' },
                  ]}
                />
                <Icon label="Grille" pressed={snap.grid.show} onClick={() => (engine?.setGrid({ show: !snap.grid.show, snap: !snap.grid.snap }), refresh())}>
                  <Grid3x3 size={14} />
                </Icon>
                <Icon label="Ajuster le zoom" onClick={() => engine?.fitTo({ width: host.current?.clientWidth || 900, height: host.current?.clientHeight || 600 })}>
                  <Maximize2 size={14} />
                </Icon>
              </>
            )}
          </div>
          <div
            className="sc-host"
            ref={host}
            // Un fichier du poste lâché sur le plan est importé puis posé : c'est le
            // même chemin que le bouton « Importer » du navigateur de GED, et le
            // réflexe naturel de n'importe qui vient de Canva.
            onDragOver={(event) => {
              if (!Array.from(event.dataTransfer?.types || []).includes('Files')) return;
              event.preventDefault();
              setPlanOver(true);
            }}
            onDragLeave={(event) => {
              if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
              setPlanOver(false);
            }}
            onDrop={(event) => void dropOnPlan(event)}
            style={planOver ? { outline: '2px dashed rgba(163, 230, 53, 0.85)', outlineOffset: -4 } : undefined}
          >
            {failed ? (
              <div className="sc-host__empty">
                <span>Atelier indisponible : {failed}</span>
                <small style={{ color: '#64748b' }}>
                  Le canves n{'’'}a pas pu démarrer — le fichier, lui, est intact. Redémarrez sans rien perdre.
                </small>
                <button type="button" className="sc-btn sc-btn--primary" onClick={() => setRetryKey((value) => value + 1)}>
                  Redémarrer l{'’'}atelier
                </button>
              </div>
            ) : null}
            {!failed && !snap.layers.length ? (
              <div className="sc-host__empty">
                <LayoutTemplate size={22} />
                <span>Planche vide</span>
                <small style={{ color: '#64748b' }}>Un outil du rail de gauche, ou un gabarit, pour commencer.</small>
              </div>
            ) : null}
            <div className="sc-host__hint">{snap.layers.length ? `${snap.layers.length} calques · ${snap.history.past} étapes` : ''}</div>
          </div>
          {notice ? (
            <div className="sc-status">
              <span className={`sc-flag sc-flag--${notice.kind}`}>{notice.text}</span>
              <span className="sc-bar__spacer" />
              <button type="button" className="sc-btn sc-btn--ghost" onClick={() => setNotice(null)}>
                masquer
              </button>
            </div>
          ) : (
            <div className="sc-status">
              <span>
                {selection?.count ? `${selection.count} objet${selection.count > 1 ? 's' : ''} · poignées pour redimensionner, flèches pour ajuster` : 'aucune sélection · glissez un calque pour le déplacer, l’outil « Déplacer le plan » de la barre déplace la vue'} · zoom {Math.round(snap.zoom * 100)}% · grille {snap.grid.size}px{snap.grid.snap ? ' (magnétisme)' : ''}
              </span>
            </div>
          )}
        </main>

        <aside className="sc-panel">
          {tab === 'objet' && engine ? (
            <>
              <ObjectPanel engine={engine} props={props} canUngroup={!!selection && selection.count > 1} />
              {props?.text !== undefined && engine ? <TextPanel engine={engine} props={props} /> : null}
              {props?.src !== undefined ? <ImagePanel engine={engine} props={props} onPick={() => setSheet('ged')} /> : null}
              {selection?.hasPath ? <PathPanel engine={engine} count={snap.anchors} /> : null}
            </>
          ) : null}
          {tab === 'calques' && engine ? <LayerPanel engine={engine} layers={snap.layers} /> : null}
          {tab === 'contenu' && engine ? <ContentBlocksPanel engine={engine} layers={snap.layers} /> : null}
          {tab === 'fond' && engine ? <BackgroundPanel engine={engine} background={snap.background} /> : null}
          {tab === 'graphique' && engine ? <ChartPanel engine={engine} props={props} /> : null}
          {tab === 'ged' ? (
            <GedAssetBrowser
              height={520}
              onSelect={(asset) => void openGed(asset)}
              onImportAsset={(asset) => void openGed(asset)}
              types={['image', 'svg', 'canvas']}
              allowImport
            />
          ) : null}
          {slots.length && engine ? (
            <Card title="Zones du gabarit" icon={<Layers size={12} />}>
              {slots.map((slot) => (
                <SlotField
                  key={slot.id}
                  slot={slot}
                  onPick={(picked) => {
                    setSlotPick(picked);
                    setSheet('ged');
                  }}
                  onText={(value) => {
                    const layer = snap.layers.find((item) => item.slotId === slot.id);
                    if (!layer) return;
                    engine.selectIndex(layer.index);
                    if (slot.type === 'color') engine.setPaint('fill', { kind: 'solid', color: value });
                    else if (slot.type === 'image') void engine.replaceImage(value);
                    else engine.setText({ text: value });
                    refresh();
                  }}
                />
              ))}
            </Card>
          ) : null}
        </aside>
      </div>

      {sheet === 'gabarits' ? (
        <div className="sc-sheet">
          <Card title="Gabarits" icon={<LayoutTemplate size={12} />} actions={<Icon label="Fermer" onClick={() => setSheet('')}>✕</Icon>}>
            <div className="sc-grid" style={{ maxHeight: '58vh', width: 520 }}>
              <p className="sc-slot" style={{ color: '#64748b', fontSize: 12, margin: 0 }}>
                Un clic applique le gabarit sur la planche ouverte ; les zones modifiables se remplissent ensuite
                à droite, cadre par cadre.
              </p>
              {templates.map((template) => (
                <button key={template.id} type="button" className="sc-tile" onClick={() => void applyTemplate(template.id)}>
                  <span className="sc-tile__media">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {template.preview ? <img src={template.preview} alt="" /> : <LayoutTemplate size={18} style={{ color: '#334155' }} />}
                </span>
                  <span className="sc-tile__caption">
                    {template.title}
                    <small>
                      {template.format.width}×{template.format.height} · {template.category} · {template.slots?.length || 0} zone(s)
                    </small>
                  </span>
                </button>
              ))}
              {!templates.length ? <div className="sc-empty">Catalogue vide — posez un JSON dans `public/canvas/templates`.</div> : null}
            </div>
          </Card>
        </div>
      ) : null}

      {sheet === 'ged' ? (
        <div className="sc-sheet">
          <Card title="Importer depuis la GED — double-clic pour poser" icon={<ImageIcon size={12} />} actions={<Icon label="Fermer" onClick={() => setSheet('')}>✕</Icon>}>
            <GedAssetBrowser
              height={440}
              types={['image', 'svg', 'canvas']}
              onSelect={(asset) => void openGed(asset)}
              onImportAsset={(asset) => void openGed(asset)}
              allowOpenInStudio
              onOpenInStudio={(asset) => void openAsset(asset.file)}
              allowImport
            />
          </Card>
        </div>
      ) : null}

      {sheet === 'icons' ? (
        <div className="sc-sheet">
          <div style={{ width: 'min(720px, 96vw)', maxHeight: '88vh', overflow: 'auto' }}>
            <Card title="Icônes vectorielles — sélectionnez pour insérer" icon={<Shapes size={12} />} actions={<Icon label="Fermer" onClick={() => setSheet('')}>✕</Icon>}>
              <p style={{ margin: 0, color: '#93a1b8', fontSize: 12 }}>Chaque icône est ajoutée comme groupe SVG : déplacez-la, redimensionnez-la, puis modifiez ses formes ou ses couleurs dans le panneau Objet.</p>
              <div className="sc-grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(112px, 1fr))', maxHeight: '62vh' }}>
                {CANVAS_ICONS.map((icon) => (
                  <button key={icon.id} type="button" className="sc-tile" onClick={() => void insertCanvasIcon(icon)}>
                    <span className="sc-tile__media" style={{ display: 'grid', placeItems: 'center', minHeight: 92 }}>
                      {/* eslint-disable-next-line @next/next/no-img-element -- Icon snippets are static, bundled SVGs from CANVAS_ICONS. */}
                      <img src={`data:image/svg+xml,${encodeURIComponent(icon.svg)}`} alt="" width="44" height="44" />
                    </span>
                    <span className="sc-tile__caption">{icon.label}<small>SVG éditable</small></span>
                  </button>
                ))}
              </div>
            </Card>
          </div>
        </div>
      ) : null}

      {sheet === 'html' ? (
        <div className="sc-sheet">
          <div style={{ width: 'min(980px, 96vw)', maxHeight: '90vh', overflow: 'auto' }}>
            <Card title={htmlMode === 'block' ? 'Bloc HTML/CSS pour le canvas' : 'Code HTML/CSS d’intégration'} icon={<Code2 size={12} />} actions={<Icon label="Fermer" onClick={() => setSheet('')}>✕</Icon>}>
              <Segmented value={htmlMode} onChange={(value) => setHtmlMode(value as 'block' | 'embed')} options={[{ value: 'block', label: 'Insérer un bloc HTML' }, { value: 'embed', label: 'Code d’intégration HTML/CSS' }]} />
              {htmlMode === 'block' ? (
                <>
                  <p style={{ margin: 0, color: '#93a1b8', fontSize: 12 }}>Le HTML est filtré (scripts, événements, iframes et ressources distantes refusés), rendu en un calque image, puis déplaçable et redimensionnable sur le plan.</p>
                  <Row>
                    <Field label="Largeur"><input className="sc-input" type="number" min={64} max={3000} value={htmlWidth} onChange={(event) => setHtmlWidth(Math.min(3000, Math.max(64, Number(event.target.value) || 64)))} /></Field>
                    <Field label="Hauteur"><input className="sc-input" type="number" min={64} max={3000} value={htmlHeight} onChange={(event) => setHtmlHeight(Math.min(3000, Math.max(64, Number(event.target.value) || 64)))} /></Field>
                  </Row>
                  <div className="sc-grid" style={{ gridTemplateColumns: 'minmax(0,1fr) minmax(0,1fr)', maxHeight: 'none' }}>
                    <Field label="Fragment HTML">
                      <textarea className="sc-textarea" style={{ minHeight: 170, fontFamily: 'ui-monospace, monospace' }} value={htmlSource} onChange={(event) => { const next = event.target.value; setHtmlSource(next); try { setSafeHtmlPreview(sanitizeCanvasHtml(next)); } catch { setSafeHtmlPreview(''); } }} spellCheck={false} />
                    </Field>
                    <Field label="CSS du bloc">
                      <textarea className="sc-textarea" style={{ minHeight: 170, fontFamily: 'ui-monospace, monospace' }} value={htmlCss} onChange={(event) => { const next = event.target.value; setHtmlCss(next); setSafeCssPreview(sanitizeCanvasCss(next)); }} spellCheck={false} />
                    </Field>
                  </div>
                  <iframe title="Aperçu sécurisé du bloc HTML" sandbox="" srcDoc={`<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;padding:0;font-family:Arial,sans-serif}*{box-sizing:border-box}${safeCssPreview}</style></head><body>${safeHtmlPreview}</body></html>`} style={{ width: '100%', height: 210, border: '1px solid #26344d', background: '#fff' }} />
                  <Row wrap>
                    <button type="button" className="sc-btn sc-btn--primary" onClick={() => void insertHtmlBlock()}><Code2 size={13} /> Insérer le bloc sur le canvas</button>
                    <button type="button" className="sc-btn" onClick={() => { setHtmlSource(DEFAULT_HTML_SOURCE); setHtmlCss(DEFAULT_HTML_CSS); setSafeHtmlPreview(DEFAULT_HTML_SOURCE); setSafeCssPreview(DEFAULT_HTML_CSS); }}>Réinitialiser l’exemple</button>
                  </Row>
                </>
              ) : (
                <>
                  <p style={{ margin: 0, color: '#93a1b8', fontSize: 12 }}>Modifiez le code d’intégration. Le bac à sable de prévisualisation bloque les scripts ; les modifications sont copiées, elles ne changent pas les calques du canvas.</p>
                  <div className="sc-grid" style={{ gridTemplateColumns: 'minmax(0,1fr) minmax(0,1fr)', maxHeight: 'none' }}>
                    <Field label="HTML"><textarea className="sc-textarea" style={{ minHeight: 180, fontFamily: 'ui-monospace, monospace' }} value={embedHtml} onChange={(event) => setEmbedHtml(event.target.value)} spellCheck={false} /></Field>
                    <Field label="CSS"><textarea className="sc-textarea" style={{ minHeight: 180, fontFamily: 'ui-monospace, monospace' }} value={embedCss} onChange={(event) => setEmbedCss(event.target.value)} spellCheck={false} /></Field>
                  </div>
                  <iframe title="Aperçu isolé du code d’intégration" sandbox="" srcDoc={`<!doctype html><html><head><meta charset="utf-8"><style>${embedCss}</style></head><body>${embedHtml}</body></html>`} style={{ width: '100%', height: 240, border: '1px solid #26344d', background: '#fff' }} />
                  <Row wrap>
                    <button type="button" className="sc-btn sc-btn--primary" onClick={() => void copyEmbedCode()}><Code2 size={13} /> Copier HTML + CSS</button>
                    <button type="button" className="sc-btn" onClick={() => { setHtmlMode('block'); }}>Éditer le bloc canvas</button>
                  </Row>
                </>
              )}
            </Card>
          </div>
        </div>
      ) : null}

      {sheet === 'stats' ? (
        <div className="sc-sheet">
          <Card title="Cette planche" icon={<Package size={12} />} actions={<Icon label="Fermer" onClick={() => setSheet('')}>✕</Icon>}>
            <div className="sc-stats">
              <Stat label="Calques" value={snap.layers.length} />
              <Stat label="Sélection" value={selection?.count || 0} />
              <Stat label="Annulables" value={snap.history.past} />
              <Stat label="Poids" value={`${Math.round(snap.history.bytes / 1024)} Ko`} />
            </div>
            <Row wrap>
              <Field label="Format">
                <SelectField<string>
                  value={SOCIAL_PLATFORM_FORMATS.find((preset) => preset.width === snap.artboard.width && preset.height === snap.artboard.height)
                    ? `social:${SOCIAL_PLATFORM_FORMATS.find((preset) => preset.width === snap.artboard.width && preset.height === snap.artboard.height)?.id}`
                    : ARTBOARDS.find((preset) => preset.width === snap.artboard.width && preset.height === snap.artboard.height)
                      ? `atelier:${ARTBOARDS.find((preset) => preset.width === snap.artboard.width && preset.height === snap.artboard.height)?.id}`
                      : ''}
                  groups={[
                    {
                      label: 'Standards de l’atelier',
                      options: [
                        { value: '', label: 'Dimensions personnalisées / autre' },
                        ...ARTBOARDS.map((preset) => ({ value: `atelier:${preset.id}`, label: `${preset.label} · ${preset.width} × ${preset.height}` })),
                      ],
                    },
                    {
                      label: 'Réseaux sociaux · profils partagés',
                      options: SOCIAL_PLATFORM_FORMATS.map((preset) => ({ value: `social:${preset.id}`, label: `${preset.label} · ${preset.width} × ${preset.height}` })),
                    },
                  ]}
                  options={[]}
                  onChange={(value) => {
                    const [family, id] = value.split(':', 2);
                    const preset = family === 'social'
                      ? SOCIAL_PLATFORM_FORMATS.find((item) => item.id === id)
                      : ARTBOARDS.find((item) => item.id === id);
                    if (preset) {
                      resizeArtboard(preset.width, preset.height);
                      setNotice({ kind: 'info', text: 'Format modifié. Les calques existants restent à leur position : vérifiez leur composition pour ce ratio.' });
                    }
                  }}
                />
              </Field>
            </Row>
            <p className="sc-slot" style={{ color: '#94a3b8', fontSize: 11, margin: 0 }}>
              Les formats de plateformes sont partagés avec l’Atelier social. Le redimensionnement ne réorganise pas automatiquement les calques; ajustez-les et vérifiez les zones de sécurité avant export.
            </p>
            <Row>
              <Field label="Largeur">
                <NumberField label="" value={snap.artboard.width} min={64} max={6000} onChange={(width) => resizeArtboard(width, snap.artboard.height)} />
              </Field>
              <Field label="Hauteur">
                <NumberField label="" value={snap.artboard.height} min={64} max={6000} onChange={(height) => resizeArtboard(snap.artboard.width, height)} />
              </Field>
            </Row>
          </Card>
        </div>
      ) : null}
    </div>
  );

  if (typeof document === 'undefined') return null;
  // Social model editing is hosted inside its own accessible dialog; portaling the Canvas
  // to body here drops it from the host's flex layout (and can collapse the work area).
  return embedded ? body : createPortal(body, document.body);
}

function Stat({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="sc-stat">
      <b>{value}</b>
      <span>{label}</span>
    </div>
  );
}

/**
 * Un champ de zone du gabarit.
 *
 * `onPick` vaut pour les zones d'image et de couleur : taper une URL `/uploads/...` à
 * la main n'est pas un geste imaginable pour un maquettiste, et c'est pour ça que ces
 * cadres paraissaient « non modifiables ». Le bouton ouvre le navigateur de la GED en
 * mode « ce cadre » — le média choisi y atterrit, à la place du calque.
 */
function SlotField({
  slot,
  onText,
  onPick,
}: {
  slot: { id: string; type: 'text' | 'image' | 'color'; label: string; current: string; maxLength?: string | number };
  onText: (value: string) => void;
  onPick?: (slot: { id: string; type: 'text' | 'image' | 'color' }) => void;
}) {
  if (slot.type === 'color') {
    return (
      <div className="sc-slot">
        <ColorField label={slot.label} value={slot.current || '#0f172a'} onChange={onText} onCommit={onText} />
        {onPick ? (
          <button type="button" className="sc-btn sc-btn--sm" onClick={() => onPick(slot)} title="Prendre une couleur depuis un visuel de la GED">
            Depuis un visuel
          </button>
        ) : null}
      </div>
    );
  }
  if (slot.type === 'image') {
    return (
      <div className="sc-slot">
        <TextField label={`${slot.label} (URL GED)`} value={slot.current || ''} onChange={onText} />
        {onPick ? (
          <button type="button" className="sc-btn sc-btn--sm" onClick={() => onPick(slot)} title="Poser une image de la GED dans ce cadre">
            Choisir dans la GED
          </button>
        ) : null}
      </div>
    );
  }
  return <TextField label={slot.label} value={slot.current || ''} onChange={onText} />;
}

/**
 * L'élément sur lequel Fabric s'installe.
 *
 * Un élément **neuf, à chaque moteur**. Le raccourci qui réutilisait le `<canvas>` déjà
 * présent dans l'hôte produisait `fabric: Trying to initialize a canvas that has already
 * been initialized. Did you forget to dispose the canvas?` : Fabric marque l'élément d'un
 * attribut `data-fabric` à l'initialisation et refuse le second passage. Or notre hôte
 * React, lui, n'est pas démonté entre deux vies de l'atelier (changement d'asset à la
 * réédition, réouverture sans fermeture, et surtout un moteur mort à mi-chemin :
 * l'élément marqué restait en place et l'atelier devenait *définitivement* indisponible).
 * Un élément neuf ne peut pas être marqué — la classe de panne disparaît avec le raccourci.
 */
function ensureCanvas(host: HTMLDivElement): HTMLCanvasElement {
  purgeFabricDom(host);
  const canvas = document.createElement('canvas');
  host.appendChild(canvas);
  return canvas;
}

/** Détruit les vestiges d'un moteur précédent : conteneurs posés par Fabric, canvas marqués. */
function purgeFabricDom(host: HTMLDivElement) {
  host.querySelectorAll('.canvas-container').forEach((node) => node.remove());
  host.querySelectorAll('canvas[data-fabric]').forEach((node) => {
    node.removeAttribute('data-fabric');
    node.remove();
  });
}

async function pickSource({ instance, asset, templateId, document: initialDocument }: { instance: Engine; asset?: string | null; templateId?: string | null; document: unknown }) {
  if (asset) {
    // Un source introuvable ne doit PAS empêcher l'atelier de démarrer : on ouvre la
    // planche vide et on le dit. Avant, la 404 d'une fiche remontait jusqu'à l'effet
    // d'ouverture et l'écran afficher « L'atelier n'a pas pu démarrer » — pour un
    // fichier dont l'URL, elle, était simplement fausse.
    let summary: GedAssetSummary | null = null;
    let state: unknown = null;
    try {
      summary = (await readGedAsset(asset)).asset;
    } catch {
      summary = fallbackAsset(asset);
    }
    try {
      state = (await readGedAssetState(summary.file || asset)).state;
    } catch {
      state = null;
    }
    if (state) await instance.loadResilient(state);
    else if (summary.url) {
      try {
        if (/\.svg$/i.test(summary.url)) await instance.addSvg(await fetchSvgText(summary.url));
        else await instance.addImage(summary.url, { fit: 'contain', insetSize: true });
      } catch (error) {
        return {
          title: summary.title || summary.name,
          slots: [],
          notice: { kind: 'warn' as const, text: error instanceof Error ? error.message : `Image non chargeable : ${summary.url}` },
        };
      }
    }
    return {
      title: summary.title || summary.name,
      slots: resolveSlots(state || {}),
      notice: summary.file ? null : { kind: 'warn' as const, text: `Aucune fiche pour « ${asset} » : la planche repart du fichier tel qu'il est sur le disque.` },
    };
  }
  if (templateId) {
    try {
      const { meta, template } = await readGedTemplate(templateId);
      instance.setArtboard(meta.format.width, meta.format.height);
      const result = await instance.loadResilient(template);
      return {
        title: meta.title,
        slots: resolveSlots(template),
        notice: result.partial
          ? { kind: 'warn' as const, text: `Gabarit « ${meta.title} » chargé sans ses images (${result.dropped.length} visuel(s) introuvable(s) sur le disque).` }
          : { kind: 'info' as const, text: `Gabarit « ${meta.title} » chargé.` },
      };
    } catch {
      // Repli : `public/canvas` est servi en statique, donc le fichier se lit sans
      // API — c'est le chemin d'un gabarit posé à la main, sans entrée de catalogue.
      const direct = await fetchJsonFromStatic(templateId);
      if (!direct) {
        return { title: 'Nouvelle planche', slots: [], notice: { kind: 'warn' as const, text: `Gabarit « ${templateId} » illisible : ni le catalogue ni le fichier n'ont répondu.` } };
      }
      const size = (direct as { sariStudio?: { width?: number; height?: number } }).sariStudio;
      if (size?.width && size?.height) instance.setArtboard(size.width, size.height);
      await instance.loadResilient(direct);
      return { title: String(templateId), slots: resolveSlots(direct), notice: { kind: 'info' as const, text: 'Gabarit lu directement dans `public/canvas/templates` (catalogue muet).' } };
    }
  }
  if (initialDocument) {
    await instance.loadResilient(initialDocument);
    return { title: 'Nouvelle planche', slots: resolveSlots(initialDocument), notice: null };
  }
  return { title: 'Nouvelle planche', slots: [], notice: null };
}

/** Le catalogue, relu depuis l'espace statique quand l'API ne répond pas. */
async function guessTemplates(): Promise<GedTemplateSummary[]> {
  try {
    const response = await fetch('/canvas/templates/index.json', { cache: 'no-store' });
    if (!response.ok) return [];
    const body = (await response.json()) as { templates?: Record<string, never>[] };
    return (body.templates || []) as unknown as GedTemplateSummary[];
  } catch {
    return [];
  }
}

/** Une référence sans fiche : ce que l'atelier sait encore en tirer (l'URL sur le disque). */
function fallbackAsset(ref: string): GedAssetSummary {
  const clean = String(ref || '')
    .trim()
    .replace(/^https?:\/\/[^/]+/i, '')
    .replace(/^\/?uploads\//, '')
    .replace(/^\/+/, '');
  const name = clean.split('/').pop() || clean;
  const label = name.replace(/\.[^.]+$/, '');
  return {
    file: clean,
    name: label,
    title: label,
    alt: '',
    kind: /\.svg$/i.test(name) ? 'svg' : /\.(png|jpe?g|webp|avif|gif)$/i.test(name) ? 'image' : 'canvas',
    prefix: '',
    module: clean.includes('/') ? clean.split('/')[0] : 'ged',
    tags: [],
    width: 0,
    height: 0,
    size: 0,
    bytes: 0,
    mime: '',
    url: `/uploads/${clean}`,
    createdAt: '',
    updatedAt: '',
    version: 1,
    editable: false,
    editableFormat: null,
    stateFile: null,
    render: null,
    source: null,
    history: [],
    isVisual: true,
    extra: {},
  };
}

/** Un SVG de la GED, en texte : c'est ainsi qu'il devient modifiable et pas rasterisé. */
async function fetchSvgText(url: string): Promise<string> {
  const response = await fetch(url, { cache: 'no-store' });
  if (!response.ok) throw new Error(`SVG non chargeable (${response.status}) : ${url}`);
  return response.text();
}

/** Un gabarit relu depuis l'espace statique, quand le catalogue ne répond pas. */
async function fetchJsonFromStatic(id: string): Promise<Record<string, unknown> | null> {
  const clean = String(id || '').replace(/[^a-z0-9-]/gi, '');
  if (!clean) return null;
  for (const url of [`/canvas/templates/${clean}.json`, `/uploads/canvas/${clean}.json`]) {
    try {
      const response = await fetch(url, { cache: 'no-store' });
      if (!response.ok) continue;
      const body = (await response.json()) as Record<string, unknown>;
      if (body && (Array.isArray(body.objects) || body.sariStudio || body.background || body.version)) return body;
    } catch {
      /* fichier absent : on essaie l'adresse suivante */
    }
  }
  return null;
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

function dataUrlToBlob(url: string): Blob {
  const [head, body = ''] = url.split(',');
  const mime = head.match(/:(.*?);/)?.[1] || 'application/octet-stream';
  if (head.includes('base64')) {
    const binary = atob(body);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
    return new Blob([bytes], { type: mime });
  }
  return new Blob([decodeURIComponent(body)], { type: mime });
}

function slug(value: string): string {
  const clean = value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return clean || 'planche';
}
