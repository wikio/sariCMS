'use client';

import { useMemo, useState } from 'react';
import { CanvasStudio } from '@/components/canvas/CanvasStudio';
import { resolveSlots } from '@/lib/canvas/document';
import { saveGedTemplate } from '@/lib/ged/client';
import { createSocialCanvasTemplate } from '@/lib/canvas/social-template';
import { SOCIAL_BASE_DESIGNS, SOCIAL_DEFAULT_DESIGN_COLORS, SOCIAL_DEFAULT_DESIGN_LAYOUT, SOCIAL_STUDIO_VARIANTS } from '@/config/socialVisualDesigns.js';
import type { SocialDesignVariant, SocialVisualDesign, SocialVisualLayout } from '@/lib/social-publishing';

type PublishingProfile = { id: string; label: string; width: number; height: number };
type Props = {
  designs: SocialVisualDesign[];
  publishingProfiles: PublishingProfile[];
  onSave: (designs: SocialVisualDesign[]) => Promise<void>;
};

function newId(name: string) {
  const stem = name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 38) || 'modele';
  return `${stem}-${crypto.randomUUID().slice(0, 8)}`;
}

export default function SocialVisualTemplateManager({ designs, publishingProfiles, onSave }: Props) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<SocialVisualDesign | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [canvasVariantIndex, setCanvasVariantIndex] = useState<number | null>(null);
  const [canvasDocument, setCanvasDocument] = useState<unknown>(null);
  const profiles = useMemo(() => [
    ...SOCIAL_STUDIO_VARIANTS,
    ...publishingProfiles.map((profile) => ({ key: `publisher:${profile.id}`, label: `Programmation · ${profile.label}`, width: profile.width, height: profile.height })),
  ], [publishingProfiles]);

  const cloneBase = (style: string, label: string) => {
    const id = newId(label);
    const item: SocialVisualDesign = {
      id,
      name: `${label} · copie`,
      style,
      colors: { ...SOCIAL_DEFAULT_DESIGN_COLORS },
      layout: { ...SOCIAL_DEFAULT_DESIGN_LAYOUT, blocks: { ...SOCIAL_DEFAULT_DESIGN_LAYOUT.blocks } },
      variants: profiles.map((variant) => ({ ...variant })),
      updatedAt: new Date().toISOString(),
    };
    setDraft(item);
    setEditingId(id);
    setError('');
  };

  const cloneDesign = async (source: SocialVisualDesign) => {
    const id = newId(source.name);
    setBusy(true);
    setError('');
    try {
      // Les variantes Canvas sont des fichiers séparés : une copie ne doit jamais
      // conserver l'identifiant du modèle source, sinon « enregistrer » l'écraserait.
      const variants = await Promise.all(source.variants.map(async (variant) => {
        if (!variant.canvasTemplateId) return { ...variant };
        const suffix = variant.key.split(':').slice(1).join('-').replace(/[^a-z0-9-]/gi, '-').slice(0, 18) || 'format';
        const copiedTemplateId = `social-${id.slice(0, 34)}-${suffix}`.slice(0, 63).replace(/-+$/g, '');
        try {
          const response = await fetch(`/api/admin/ged/templates?id=${encodeURIComponent(variant.canvasTemplateId)}`, { cache: 'no-store' });
          const payload = await response.json();
          if (!response.ok || !payload?.template || !payload?.meta) throw new Error(payload?.error || `Composition Canvas « ${variant.label} » introuvable.`);
          await saveGedTemplate({
            id: copiedTemplateId,
            meta: { ...payload.meta, title: `${source.name} · ${variant.label}`.slice(0, 120) },
            template: payload.template,
          });
          return { ...variant, canvasTemplateId: copiedTemplateId };
        } catch {
          // La copie des réglages reste exploitable : si le fichier Canvas source a
          // disparu, l'éditeur créera une composition de départ avec ses blocs visibles.
          return { ...variant, canvasTemplateId: undefined };
        }
      }));
      setDraft({ ...source, id, name: `${source.name} · copie`, layout: { ...source.layout, blocks: { ...source.layout.blocks } }, variants, updatedAt: new Date().toISOString() });
      setEditingId(id);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Impossible de cloner ce modèle.');
    } finally {
      setBusy(false);
    }
  };

  const editDesign = (design: SocialVisualDesign) => {
    setDraft({ ...design, colors: { ...design.colors }, layout: { ...design.layout, blocks: { ...design.layout.blocks } }, variants: design.variants.map((variant) => ({ ...variant })) });
    setEditingId(design.id);
    setError('');
  };

  const saveDraft = async () => {
    if (!draft || !draft.name.trim()) { setError('Donnez un nom au modèle.'); return; }
    if (!draft.variants.length) { setError('Ajoutez au moins une variante de format.'); return; }
    setBusy(true);
    setError('');
    try {
      const clean = { ...draft, name: draft.name.trim(), updatedAt: new Date().toISOString() };
      const next = [...designs.filter((item) => item.id !== clean.id), clean].slice(0, 50);
      await onSave(next);
      setDraft(null);
      setEditingId(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Enregistrement impossible.');
    } finally {
      setBusy(false);
    }
  };

  const removeDesign = async (id: string) => {
    const next = designs.filter((item) => item.id !== id);
    setBusy(true);
    try { await onSave(next); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Suppression impossible.'); }
    finally { setBusy(false); }
  };

  const updateVariant = (index: number, changes: Partial<SocialDesignVariant>) => {
    if (!draft) return;
    setDraft({ ...draft, variants: draft.variants.map((variant, position) => position === index ? { ...variant, ...changes } : variant) });
  };

  const updateLayout = <K extends keyof SocialVisualLayout,>(key: K, value: SocialVisualLayout[K]) => {
    if (!draft) return;
    setDraft({ ...draft, layout: { ...draft.layout, [key]: value } });
  };

  const openCanvasEditor = async (index: number) => {
    const variant = draft?.variants[index];
    if (!variant) return;
    setError('');
    if (!variant.canvasTemplateId) {
      // Modèle cloné depuis la bibliothèque visuelle sans fichier Canvas dédié :
      // traduire ses options en objets Fabric réels, pas en une planche blanche.
      setCanvasDocument(createSocialCanvasTemplate(draft!, variant));
      setCanvasVariantIndex(index);
      return;
    }
    try {
      const response = await fetch(`/api/admin/ged/templates?id=${encodeURIComponent(variant.canvasTemplateId)}`, { cache: 'no-store' });
      const payload = await response.json();
      if (!response.ok || !payload?.template) throw new Error(payload?.error || 'Impossible de charger la composition Canvas.');
      setCanvasDocument(payload.template);
      setCanvasVariantIndex(index);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Impossible de charger la composition Canvas.');
    }
  };

  const saveCanvasVariant = async ({ document, width, height, name }: { document: unknown; width: number; height: number; name: string }) => {
    if (!draft || canvasVariantIndex == null) throw new Error('Aucun format Canvas sélectionné.');
    const variant = draft.variants[canvasVariantIndex];
    if (!variant) throw new Error('Cette variante de format n’existe plus.');
    const templateId = variant.canvasTemplateId || `social-${draft.id.slice(0, 25)}-${variant.key.slice(variant.key.indexOf(':') + 1, variant.key.indexOf(':') + 26)}`.replace(/-+$/g, '');
    const slots = resolveSlots(document).slice(0, 50).map((slot) => ({ id: slot.id, type: slot.type, label: slot.label, target: slot.id, default: slot.current, maxLength: slot.maxLength }));
    await saveGedTemplate({
      id: templateId,
      meta: {
        title: `${name || draft.name} · ${variant.label}`.slice(0, 120),
        description: 'Composition libre liée à la bibliothèque des modèles sociaux.',
        category: 'Social',
        format: { width, height, name: variant.label.slice(0, 80), orientation: width === height ? 'carré' : width > height ? 'paysage' : 'portrait' },
        palette: Object.values(draft.colors), preview: null, tags: ['social', 'canvas'], slots,
      },
      template: document,
    });
    const nextDraft = { ...draft, variants: draft.variants.map((item, index) => index === canvasVariantIndex ? { ...item, canvasTemplateId: templateId, width, height } : item), updatedAt: new Date().toISOString() };
    await onSave([...designs.filter((item) => item.id !== nextDraft.id), nextDraft]);
    setDraft(nextDraft);
    setError('');
  };

  return (
    <section className="ad-card space-y-4 p-4" aria-labelledby="social-design-library-title">
      <div>
        <h2 id="social-design-library-title" className="text-lg font-black">Bibliothèque des modèles visuels</h2>
        <p className="text-sm opacity-75">Les modèles intégrés restent disponibles. Clonez-en un pour créer une copie, puis modifiez les blocs affichés, leur disposition, leur forme, la palette et les dimensions par format. La même mise en page alimente les rendus sociaux et le canvas animé.</p>
      </div>
      {error && <p role="alert" className="rounded border border-red-300 bg-red-50 p-2 text-sm text-red-800">{error}</p>}
      {draft && editingId && <div className="space-y-4 rounded-xl border border-[var(--ad-accent)] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2"><strong>{designs.some((item) => item.id === editingId) ? 'Modifier ma copie' : 'Créer une copie'}</strong><button type="button" className="ad-btn ad-btn-ghost" onClick={() => { setDraft(null); setEditingId(null); }}>Annuler</button></div>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="space-y-1 text-sm"><span>Nom du nouveau modèle</span><input className="ad-input w-full" maxLength={80} value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} /></label>
          <label className="space-y-1 text-sm"><span>Style de départ</span><select className="ad-select w-full" value={draft.style} onChange={(event) => setDraft({ ...draft, style: event.target.value })}>{SOCIAL_BASE_DESIGNS.map((style) => <option key={style.id} value={style.id}>{style.label}</option>)}</select></label>
        </div>
        <fieldset className="grid gap-3 rounded-lg border border-[var(--ad-line)] p-3 sm:grid-cols-5"><legend className="px-1 text-sm font-semibold">Palette du modèle</legend>{(['background', 'primary', 'secondary', 'accent', 'foreground'] as const).map((token) => <label className="flex items-center gap-2 text-xs" key={token}><input type="color" value={draft.colors[token]} onChange={(event) => setDraft({ ...draft, colors: { ...draft.colors, [token]: event.target.value } })} /><span>{token}</span></label>)}</fieldset>
        <fieldset className="space-y-3 rounded-lg border border-[var(--ad-line)] p-3"><legend className="px-1 text-sm font-semibold">Blocs de contenu · afficher / masquer</legend><div className="flex flex-wrap gap-x-5 gap-y-2">{([['image', 'Image'], ['logo', 'Logo / marque'], ['title', 'Titre'], ['summary', 'Résumé'], ['topic', 'Sujet / catégorie'], ['metadata', 'Date, lieu et détails']] as const).map(([key, label]) => <label className="inline-flex items-center gap-2 text-sm" key={key}><input type="checkbox" checked={draft.layout.blocks[key]} onChange={(event) => updateLayout('blocks', { ...draft.layout.blocks, [key]: event.target.checked })} />{label}</label>)}</div></fieldset>
        <fieldset className="grid gap-3 rounded-lg border border-[var(--ad-line)] p-3 sm:grid-cols-2"><legend className="px-1 text-sm font-semibold">Disposition et forme des blocs</legend>
          <label className="space-y-1 text-sm"><span>Bloc principal</span><select className="ad-select w-full" value={draft.layout.panelPosition} onChange={(event) => updateLayout('panelPosition', event.target.value as SocialVisualLayout['panelPosition'])}>{[['top-left','Haut gauche'],['top-right','Haut droite'],['bottom-left','Bas gauche'],['bottom-right','Bas droite'],['center','Centre']].map(([value,label]) => <option key={value} value={value}>{label}</option>)}</select></label>
          <label className="space-y-1 text-sm"><span>Résumé</span><select className="ad-select w-full" value={draft.layout.summaryPosition} onChange={(event) => updateLayout('summaryPosition', event.target.value as SocialVisualLayout['summaryPosition'])}>{[['auto','Dans le bloc principal'],['top-left','Haut gauche'],['top-right','Haut droite'],['bottom-left','Bas gauche'],['bottom-right','Bas droite'],['center','Centre']].map(([value,label]) => <option key={value} value={value}>{label}</option>)}</select></label>
          <label className="space-y-1 text-sm"><span>Logo / marque</span><select className="ad-select w-full" value={draft.layout.logoPosition} onChange={(event) => updateLayout('logoPosition', event.target.value as SocialVisualLayout['logoPosition'])}>{[['top-left','Haut gauche'],['top-right','Haut droite'],['bottom-left','Bas gauche'],['bottom-right','Bas droite'],['center','Centre']].map(([value,label]) => <option key={value} value={value}>{label}</option>)}</select></label>
          <label className="space-y-1 text-sm"><span>Forme du panneau</span><select className="ad-select w-full" value={draft.layout.panelShape} onChange={(event) => updateLayout('panelShape', event.target.value as SocialVisualLayout['panelShape'])}><option value="rounded">Arrondi</option><option value="square">Carré</option><option value="pill">Capsule</option></select></label>
          <label className="space-y-1 text-sm"><span>Alignement du texte</span><select className="ad-select w-full" value={draft.layout.textAlign} onChange={(event) => updateLayout('textAlign', event.target.value as SocialVisualLayout['textAlign'])}><option value="start">Début de ligne</option><option value="center">Centré</option><option value="end">Fin de ligne</option></select></label>
          <label className="space-y-1 text-sm"><span>Opacité du panneau · {Math.round(draft.layout.panelOpacity * 100)}%</span><input className="w-full" type="range" min="0.15" max="0.9" step="0.05" value={draft.layout.panelOpacity} onChange={(event) => updateLayout('panelOpacity', Number(event.target.value))} /></label>
          <label className="space-y-1 text-sm"><span>Échelle du titre · {Math.round(draft.layout.titleScale * 100)}%</span><input className="w-full" type="range" min="0.65" max="1.6" step="0.05" value={draft.layout.titleScale} onChange={(event) => updateLayout('titleScale', Number(event.target.value))} /></label>
          <label className="space-y-1 text-sm"><span>Échelle du résumé · {Math.round(draft.layout.summaryScale * 100)}%</span><input className="w-full" type="range" min="0.65" max="1.6" step="0.05" value={draft.layout.summaryScale} onChange={(event) => updateLayout('summaryScale', Number(event.target.value))} /></label>
        </fieldset>
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2"><strong className="text-sm">Variantes de format / dimensions</strong><button type="button" className="ad-btn ad-btn-ghost" disabled={draft.variants.length >= 30} onClick={() => { const key = `custom:${newId(draft.name)}`; setDraft({ ...draft, variants: [...draft.variants, { key, label: 'Format personnalisé', width: 1200, height: 630 }] }); }}>Ajouter une dimension</button></div>
          <div className="max-h-80 space-y-2 overflow-auto">
            {draft.variants.map((variant, index) => <div key={variant.key} className="grid gap-2 rounded-lg bg-black/5 p-2 sm:grid-cols-[minmax(0,1fr)_110px_110px_auto_auto]">
              <label className="space-y-1 text-xs"><span>Profil / nom</span><input className="ad-input w-full" maxLength={80} value={variant.label} onChange={(event) => updateVariant(index, { label: event.target.value })} /></label>
              <label className="space-y-1 text-xs"><span>Largeur px</span><input className="ad-input w-full" type="number" min={320} max={2560} step={1} value={variant.width} onChange={(event) => updateVariant(index, { width: Math.max(320, Math.min(2560, Number(event.target.value) || 320)) })} /></label>
              <label className="space-y-1 text-xs"><span>Hauteur px</span><input className="ad-input w-full" type="number" min={320} max={2560} step={1} value={variant.height} onChange={(event) => updateVariant(index, { height: Math.max(320, Math.min(2560, Number(event.target.value) || 320)) })} /></label>
              <button type="button" className="ad-btn ad-btn-primary self-end" onClick={() => void openCanvasEditor(index)}>Éditer dans Canvas{variant.canvasTemplateId ? ' · configuré' : ''}</button>
              <button type="button" className="ad-btn ad-btn-ghost self-end" aria-label={`Retirer ${variant.label}`} disabled={draft.variants.length <= 1} onClick={() => setDraft({ ...draft, variants: draft.variants.filter((_, itemIndex) => itemIndex !== index) })}>Retirer</button>
            </div>)}
          </div>
        </div>
        <button type="button" className="ad-btn ad-btn-primary" disabled={busy} onClick={() => void saveDraft()}>{busy ? 'Enregistrement…' : designs.some((item) => item.id === editingId) ? 'Enregistrer les modifications' : 'Créer le modèle'}</button>
      </div>}

      {canvasVariantIndex != null && draft ? <div className="fixed inset-0 z-[100] bg-slate-950/80 p-2 sm:p-6" role="dialog" aria-modal="true" aria-label="Éditeur Canvas du modèle social">
        <div className="mx-auto flex h-full max-w-[1600px] flex-col overflow-hidden rounded-xl bg-white">
          <div className="flex items-center justify-between gap-3 border-b px-4 py-3"><div><strong>Canvas libre · {draft.name}</strong><p className="m-0 text-xs opacity-70">{draft.variants[canvasVariantIndex]?.label} · l’exemple charge l’image en haut, le panneau et le titre/résumé au bas, le sujet et la date dans le panneau, le logo en haut et une forme d’accent. Chaque élément est un calque éditable et réordonnable.</p></div><button type="button" className="ad-btn ad-btn-ghost" onClick={() => { setCanvasVariantIndex(null); setCanvasDocument(null); }}>Fermer</button></div>
          <div className="min-h-0 flex-1"><CanvasStudio open onClose={() => { setCanvasVariantIndex(null); setCanvasDocument(null); }} document={canvasDocument} artboard={{ width: draft.variants[canvasVariantIndex]?.width || 1200, height: draft.variants[canvasVariantIndex]?.height || 630 }} allowInsert={false} onTemplateSave={saveCanvasVariant} embedded /></div>
        </div>
      </div> : null}

      <div className="space-y-2">
        <h3 className="text-sm font-bold">Mes modèles · {designs.length}</h3>
        {designs.length ? <div className="grid gap-2 sm:grid-cols-2">{designs.map((design) => <div key={design.id} className="rounded-lg border border-[var(--ad-line)] p-3"><div className="flex items-start justify-between gap-2"><div className="min-w-0"><strong className="block truncate">{design.name}</strong><small className="opacity-65">{design.style} · {design.variants.length} variante(s)</small></div><div className="flex gap-1"><button type="button" className="ad-btn ad-btn-ghost !px-2" onClick={() => editDesign(design)}>Modifier</button><button type="button" className="ad-btn ad-btn-ghost !px-2" disabled={busy} onClick={() => void cloneDesign(design)}>Cloner</button><button type="button" className="ad-btn ad-btn-ghost !px-2" disabled={busy} onClick={() => void removeDesign(design.id)}>Supprimer</button></div></div></div>)}</div> : <p className="rounded-lg bg-black/5 p-3 text-sm opacity-75">Aucun modèle personnalisé pour le moment. Choisissez un modèle intégré et cliquez sur « Cloner ».</p>}
      </div>

      <details className="rounded-xl border border-[var(--ad-line)] p-3">
        <summary className="cursor-pointer text-sm font-bold">Modèles intégrés · cloner pour personnaliser ({SOCIAL_BASE_DESIGNS.length})</summary>
        <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{SOCIAL_BASE_DESIGNS.map((style) => <div key={style.id} className="flex items-center justify-between gap-2 rounded-lg border border-[var(--ad-line)] p-2"><span className="min-w-0"><strong className="block truncate text-sm">{style.label}</strong><small className="opacity-65">{style.id}</small></span><button type="button" className="ad-btn ad-btn-ghost shrink-0" onClick={() => cloneBase(style.id, style.label)}>Cloner</button></div>)}</div>
      </details>
    </section>
  );
}
