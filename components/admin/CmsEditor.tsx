'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useLocale, useMessages, useTranslations } from 'next-intl';
import { ArrowLeft, ChevronDown, Copy, Eye, Save, Trash2 } from 'lucide-react';
import PixelGridLoader from '@/components/admin/PixelGridLoader';
import { renderField } from '@/components/admin/fields/FieldKit';
import ConsultValue from '@/components/admin/ConsultValue';
import IconMark from '@/components/admin/IconMark';
import { useToast } from '@/components/admin/Toast';
import { cmsAdminCreate, cmsAdminDelete, cmsAdminFetch, cmsAdminList, cmsAdminUpdate } from '@/lib/cms-admin';
import type { CmsModule } from '@/lib/cms-modules';
import { slugify } from '@/lib/slugify';
import { CmsError } from '@/lib/cms';
import { loadAdminSettings } from '@/lib/admin-settings';
import { isTranslatableField, loadFicheLocale, saveFicheLocale } from '@/lib/fiche-i18n';
import { useAdminLabels } from '@/lib/admin-labels';
import { normalizeMediaUrl } from '@/lib/media-url';

const LANGS = [
  { id: 'fr', label: 'FR' },
  { id: 'en', label: 'EN' },
  { id: 'ar', label: 'AR' },
] as const;

type CmsRecord = Record<string, unknown>;

function isLocaleSibling(moduleKey: string, source: CmsRecord, candidate: CmsRecord, locale: string): boolean {
  if (String(candidate.locale ?? '') !== locale) return false;
  // Les slides hero n'ont pas d'ID de groupe compatible avec les autres modules;
  // leur ordre est la clé stable entre les langues.
  if (moduleKey === 'hero') return String(candidate.sortOrder ?? '') === String(source.sortOrder ?? '');

  const sourceLegacyId = String(source.legacyId ?? '');
  const candidateLegacyId = String(candidate.legacyId ?? '');
  if (sourceLegacyId && sourceLegacyId === candidateLegacyId) return true;

  // Rattrapage des pages créées avant l'ajout du legacyId. À propos est unique
  // par locale; les pages légales sont identifiées par catégorie; parentId ou le
  // slug d'origine servent de clés stables pour les autres pages.
  if (moduleKey === 'pages') {
    if (source.id != null && String(candidate.parentId ?? '') === String(source.id)) return true;
    if (String(source.kind ?? '') === 'about') return String(candidate.kind ?? '') === 'about';
    if (String(source.kind ?? '') === 'legal') {
      return String(candidate.kind ?? '') === 'legal'
        && String(candidate.category ?? '') === String(source.category ?? '');
    }
    return source.slug != null && String(source.slug) !== ''
      && String(candidate.slug ?? '') === String(source.slug);
  }
  if (moduleKey === 'legal') {
    return String(candidate.kind ?? '') === 'legal'
      && String(candidate.category ?? '') === String(source.category ?? '');
  }
  if (sourceLegacyId) return false;
  if (moduleKey === 'menus') return String(candidate.location ?? '') === String(source.location ?? '');
  if (source.slug != null && String(source.slug) !== '') {
    return String(candidate.slug ?? '') === String(source.slug);
  }
  return false;
}

function translationListQueries(moduleKey: string, source: CmsRecord): Record<string, string>[] {
  const filters: Record<string, unknown>[] = [];
  if (source.legacyId != null && String(source.legacyId) !== '') {
    filters.push({ legacyId: source.legacyId });
  }
  if (moduleKey === 'hero') filters.push({ sortOrder: source.sortOrder });
  else if (moduleKey === 'pages') {
    if (source.id != null) filters.push({ parentId: source.id });
    if (String(source.kind ?? '') === 'about') filters.push({ kind: 'about' });
    else if (String(source.kind ?? '') === 'legal') {
      filters.push({ kind: 'legal', category: source.category });
    } else if (source.slug != null && String(source.slug) !== '') {
      filters.push({ slug: source.slug });
    }
  } else if (moduleKey === 'legal') {
    filters.push({ kind: 'legal', category: source.category });
  } else if (moduleKey === 'menus') filters.push({ location: source.location });
  else if (source.slug != null && String(source.slug) !== '') filters.push({ slug: source.slug });

  const uniqueFilters = [...new Map(filters.map((filter) => [JSON.stringify(filter), filter])).values()];
  return (uniqueFilters.length ? uniqueFilters : [{}]).map((filter) => ({
    filter: JSON.stringify(filter),
  }));
}

export default function CmsEditor({ mod, id }: { mod: CmsModule; id: string }) {
  const locale = useLocale();
  const messages = useMessages() as Record<string, unknown>;
  const tEditor = useTranslations('admin.editor');
  const tTitles = useTranslations('admin.titles');
  const tFields = useTranslations('admin.careersFields');

  // Libellés traduits (sections + champs + placeholders) — namespace `admin.fields`,
  // avec repli sur les anciens namespaces puis sur le libellé du module.
  const labels = useAdminLabels(mod.key);
  const groupName = (g: string) => labels.group(g);
  const fieldLabel = (field: { key: string; label: string }) => labels.field(field.key, field.label);
  const translatedSingular = (() => {
    const SINGULARS: Record<string, string> = {
      services: 'singular_service', products: 'singular_product', events: 'singular_event',
      news: 'singular_news', careers: 'singular_career', solutions: 'singular_solution',
      pages: 'singular_page', partners: 'singular_partner', testimonials: 'singular_testimonial',
      galleries: 'singular_gallery', legal: 'singular_legal', hero: 'singular_hero', contents: 'singular_content',
    };
    const k = SINGULARS[mod.key];
    if (!k) return mod.singular;
    try { const r = tTitles(k); return typeof r === 'string' ? r : mod.singular; } catch { return mod.singular; }
  })();

  // Translate option labels (e.g. Brouillon→Draft, Publié→Published, % Pourcentage→% Percentage, etc.)
  const OPTION_LABEL_KEYS: Record<string, string> = {
    'Brouillon': 'statusDraft', 'Publié': 'statusPublished', 'Archivé': 'statusArchived',
    'Selon la configuration globale': 'applyInherit', 'Postuler sans connexion': 'applyOptional',
    'Connexion obligatoire': 'applyRequired',
  };
  const translateOptionLabel = (fieldKey: string, value: string, label: string) => {
    const adminMessages = messages.admin as Record<string, unknown> | undefined;
    const editorDict = adminMessages?.editor as Record<string, unknown> | undefined;
    if (editorDict && typeof editorDict === 'object') {
      const specificKey = `option_${fieldKey}_${value}`;
      if (typeof editorDict[specificKey] === 'string' && editorDict[specificKey]) return editorDict[specificKey];
      const genericKey = `option_${value}`;
      if (typeof editorDict[genericKey] === 'string' && editorDict[genericKey]) return editorDict[genericKey];
    }
    const key = OPTION_LABEL_KEYS[label];
    if (!key) return label;
    try { const r = tFields(key); return typeof r === 'string' ? r : label; } catch { return label; }
  };

  // Translate field options + placeholders
  const translatedFields = useMemo(() => mod.fields.map((f) => {
    const ph = labels.placeholder(f.key, f.placeholder);
    const nextOptions = f.options && Array.isArray(f.options)
      ? f.options.map((opt: { value: string; label: string }) => ({
          ...opt,
          label: typeof opt.label === 'string' ? translateOptionLabel(f.key, opt.value, opt.label) : opt.label,
        }))
      : f.options;
    return {
      ...f,
      ...(ph !== undefined ? { placeholder: ph } : {}),
      ...(nextOptions ? { options: nextOptions } : {}),
    };
  }), [mod.fields, messages, labels, translateOptionLabel]);

  const router = useRouter();
  const params = useSearchParams();
  const consult = params.get('consult') === '1';
  const { showToast } = useToast();
  const settings = loadAdminSettings();
  const [record, setRecord] = useState<Record<string, unknown> | null>(() =>
    id === 'new' ? { ...mod.defaults, locale: settings.defaultLocale } : null,
  );
  const [loading, setLoading] = useState(id !== 'new');
  const [saving, setSaving] = useState(false);
  const [slugLocked, setSlugLocked] = useState(false);
  const [tab, setTab] = useState(settings.defaultLocale);
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({});
  const [overlays, setOverlays] = useState<Record<string, Record<string, unknown>>>({});
  const [localizedRecords, setLocalizedRecords] = useState<CmsRecord[]>([]);

  const transKeys = useMemo(
    () => mod.fields.filter((f) => isTranslatableField(f.kind, f.i18n)).map((f) => f.key),
    [mod.fields],
  );

  useEffect(() => {
    if (id === 'new') return;
    (async () => {
      try {
        const row = await cmsAdminFetch<Record<string, unknown>>(`/${mod.resource}/${id}?view=block`);
        
        // Migration: copier date vers publicationDate si publicationDate est vide (pour news)
        if (mod.key === 'news' && row.date && !row.publicationDate) {
          row.publicationDate = row.date;
        }
        
        setRecord(row);
        setSlugLocked(Boolean(row.slug));
        const rowLocale = String(row.locale ?? locale ?? settings.defaultLocale).toLowerCase();
        const activeRowLocale = LANGS.find((lang) => lang.id === rowLocale)?.id;
        setTab(activeRowLocale ?? settings.defaultLocale);

        // Les variantes de langue sont de vraies fiches CMS, reliées par
        // legacyId (ou par la clé stable du module quand il n'existe pas).
        let siblings: CmsRecord[] = [];
        const queries = translationListQueries(mod.key, row);
        try {
          const lists = await Promise.all(queries.map(async (query) => {
            try {
              return await cmsAdminList<CmsRecord>(mod.resource, query);
            } catch (error) {
              console.warn(
                `[cms-editor] translation query failed module=${mod.key} sourceId=${String(row.id)} filter=${query.filter} error=${error instanceof Error ? error.message : String(error)}`,
              );
              return [];
            }
          }));
          const all = [...new Map(lists.flat().map((candidate) => [String(candidate.id), candidate])).values()];
          siblings = all.filter((candidate) => String(candidate.id) !== String(row.id)
            && LANGS.some((lang) => isLocaleSibling(mod.key, row, candidate, lang.id)));
          console.info(
            `[cms-editor] translations loaded module=${mod.key} sourceId=${String(row.id)} sourceLocale=${String(row.locale ?? settings.defaultLocale)} legacyId=${String(row.legacyId ?? 'none')} parentId=${String(row.parentId ?? 'none')} queries=${queries.length} candidates=${all.length} siblings=${siblings.length} locales=${siblings.map((item) => String(item.locale ?? '?')).join(',') || 'none'}`,
          );
        } catch (error) {
          siblings = [];
          console.warn(`[cms-editor] translations load failed module=${mod.key} sourceId=${String(row.id)} error=${error instanceof Error ? error.message : String(error)}`);
        }
        setLocalizedRecords(siblings);

        const next: Record<string, Record<string, unknown>> = {};
        const translatableKeys = mod.fields.filter((f) => isTranslatableField(f.kind, f.i18n)).map((f) => f.key);
        const localizedImageKeys = mod.fields.filter((f) => f.kind === 'image').map((f) => f.key);
        for (const lang of LANGS) {
          const sibling = siblings.find((candidate) => isLocaleSibling(mod.key, row, candidate, lang.id));
          const translated: Record<string, unknown> = lang.id === String(row.locale ?? '')
            ? {}
            : loadFicheLocale(mod.resource, String(row.id), lang.id);
          if (sibling && lang.id !== String(row.locale ?? '')) {
            for (const key of [...translatableKeys, ...localizedImageKeys]) {
              if (sibling[key] !== undefined && sibling[key] !== null) translated[key] = sibling[key];
            }
          }
          next[lang.id] = translated;
        }
        setOverlays(next);
      } catch (err) {
        showToast(err instanceof CmsError ? err.message : tEditor('recordNotFound'), 'error');
      } finally {
        setLoading(false);
      }
    })();
  }, [id, mod.key, locale]);

  const groups = useMemo(() => {
    const map = new Map<string, typeof translatedFields>();
    for (const field of translatedFields) {
      const g = groupName(field.group || '');
      if (!map.has(g)) map.set(g, []);
      map.get(g)!.push(field);
    }
    return Array.from(map.entries());
  }, [translatedFields]);

  // La fiche ouverte est la source active de l'éditeur, quelle que soit la
  // langue par défaut globale : l'onglet actif doit suivre sa propre locale.
  const sourceLocale = String(record?.locale ?? settings.defaultLocale).toLowerCase();
  const isSourceLocale = tab === sourceLocale;

  const valueOf = (key: string) => {
    const field = mod.fields.find((f) => f.key === key);
    const translatable = field ? isTranslatableField(field.kind, field.i18n) : false;
    
    // Les images de traductions sont stockées sur leurs propres fiches, comme
    // les textes. Afficher la valeur de la fiche sœur quand elle existe; sinon
    // garder l'image source comme valeur de repli, sans l'enregistrer en traduction.
    if (!isSourceLocale && field?.kind === 'image') {
      const overlay = overlays[tab] || {};
      if (overlay[`${key}Keep`] === 'replace') {
        return normalizeMediaUrl(overlay[key] ?? '');
      }
      const translatedImage = normalizeMediaUrl(overlay[key]);
      return translatedImage || normalizeMediaUrl(record?.[key]);
    }

    if (!isSourceLocale && translatable) {
      const overlay = overlays[tab] || {};
      const overlayValue = overlay[key];
      
      // Pour les slugs, icônes et couleurs, fallback sur la version par défaut si pas de traduction
      if (field?.kind === 'slug' || field?.kind === 'icon' || field?.kind === 'color') {
        return overlayValue ?? record?.[key] ?? '';
      }
      
      return overlayValue ?? '';
    }
    
    return record?.[key];
  };

  const originOf = (key: string) => {
    if (isSourceLocale) return undefined;
    return record?.[key];
  };

  const set = (key: string, value: unknown) => {
    const field = mod.fields.find((f) => f.key === key);
    const translatable = field ? isTranslatableField(field.kind, field.i18n) : false;
    // Toujours mettre les clés *Keep dans overlays (pour "Remplacer dans cette traduction")
    const isKeepKey = key.endsWith('Keep');
    // Pour les champs image en traduction, TOUJOURS stocker dans overlays pour ne pas écraser l'original
    const isImageInTranslation = !isSourceLocale && field?.kind === 'image';
    
    if (!isSourceLocale && (translatable || isKeepKey || isImageInTranslation)) {
      setOverlays((prev) => {
        const newOverlays = { ...prev, [tab]: { ...(prev[tab] || {}), [key]: value } };
        
        // Générer automatiquement le slug dans la traduction si on modifie le champ source
        const slugField = mod.fields.find((f) => f.kind === 'slug');
        if (slugField && !slugLocked && slugField.slugFrom === key) {
          newOverlays[tab]![slugField.key] = slugify(String(value || ''));
        }
        
        return newOverlays;
      });
      return;
    }
    
    setRecord((prev) => {
      const next = { ...(prev || {}), [key]: value };
      const slugField = mod.fields.find((f) => f.kind === 'slug');
      if (slugField && !slugLocked && slugField.slugFrom === key) {
        next[slugField.key] = slugify(String(value || ''));
      }
      return next;
    });
  };

  const switchLang = (lang: string) => {
    setTab(lang as 'fr' | 'en' | 'ar');
  };

  const save = async () => {
    if (!record) return;
    const missing = mod.fields.filter((f) => f.required && !String(record[f.key] ?? '').trim());
    if (missing.length) {
      showToast(tEditor('requiredFields', { fields: missing.map((f) => fieldLabel(f)).join(', ') }), 'error');
      return;
    }
    setSaving(true);
    let persistedPrimaryId: string | null = null;
    try {
      const payload: Record<string, unknown> = { ...record, locale: record.locale || settings.defaultLocale };
      
      // Générer automatiquement le slug s'il est vide (version par défaut)
      const slugField = mod.fields.find((f) => f.kind === 'slug');
      if (slugField && !String(payload[slugField.key] || '').trim()) {
        const sourceField = slugField.slugFrom || 'title';
        const sourceValue = String(payload[sourceField] || payload.name || '');
        if (sourceValue.trim()) {
          payload[slugField.key] = slugify(sourceValue);
        }
      }
      
      // Supprimer date du payload pour news et events (utiliser seulement publicationDate/startDate)
      if ((mod.key === 'news' || mod.key === 'events') && 'date' in payload) {
        delete payload.date;
      }
      
      // Solutions : icône, couleur et produits associés doivent toujours partir
      // dans le payload, sinon un champ vidé ne serait jamais effacé côté API.
      if (mod.key === 'solutions') {
        if (!('icon' in payload)) payload.icon = null;
        if (!('color' in payload)) payload.color = null;
        payload.productIds = Array.isArray(payload.productIds) ? payload.productIds : [];
      }
      
      // Convertir publicationDate en objet Date si c'est une chaîne
      if (mod.key === 'news' && payload.publicationDate && typeof payload.publicationDate === 'string') {
        payload.publicationDate = new Date(payload.publicationDate);
      }
      
      if (mod.key === 'products') {
        if (!String(payload.slug || '').trim()) payload.slug = slugify(String(payload.name || ''));
        // Référence laissée vide : le serveur l'attribue sur son compteur partagé.
        // Un numéro généré ici serait un compteur par navigateur — deux postes
        // publiant la même référence, la base sans contrainte d'unicité pour le
        // refuser. `pick()` écarte de toute façon une chaîne vide pour `sku`.
      }
      const saved = await (id === 'new' || !record.id
        ? cmsAdminCreate(mod.resource, payload)
        : cmsAdminUpdate(mod.resource, String(record.id), payload));
      const newId = String((saved as { id?: string }).id || record.id);
      persistedPrimaryId = newId || null;
      const sourceRecord: CmsRecord = { ...payload, ...(saved as CmsRecord), id: newId };
      const sourceLocale = String(sourceRecord.locale || settings.defaultLocale);
      console.info(
        `[cms-editor] primary saved module=${mod.key} id=${newId} locale=${sourceLocale} status=${String(sourceRecord.status ?? 'unknown')} legacyId=${String(sourceRecord.legacyId ?? 'none')} parentId=${String(sourceRecord.parentId ?? 'none')}`,
      );
      const savedSiblings: CmsRecord[] = [];
      const syncedOverlays: Record<string, Record<string, unknown>> = {};

      // Une seule action « Enregistrer » publie la fiche de base et écrit aussi
      // ses traductions en fiches de la base, une par locale. Les anciens champs
      // localStorage servent seulement de migration au premier enregistrement.
      for (const lang of LANGS) {
        if (lang.id === sourceLocale) continue;
        const overlay = overlays[lang.id] || {};
        const sibling = localizedRecords.find((candidate) =>
          isLocaleSibling(mod.key, sourceRecord, candidate, lang.id),
        );
        const imageKeys = mod.fields
          .filter((field) => field.kind === 'image' && overlay[`${field.key}Keep`] === 'replace')
          .map((field) => field.key);
        const translatedKeys = [...new Set([...transKeys, ...imageKeys])]
          .filter((key) => Object.prototype.hasOwnProperty.call(overlay, key));
        const hasTranslation = translatedKeys.some((key) => {
          const value = overlay[key];
          return value !== undefined && value !== null && (typeof value !== 'string' || value.trim() !== '');
        });

        // Ne pas créer une fiche vide simplement parce que la fiche FR est
        // publiée. Une fiche déjà existante, elle, hérite bien de son statut.
        if (!sibling && !hasTranslation) {
          console.info(`[cms-editor] translation skipped module=${mod.key} locale=${lang.id} reason=no-translated-fields`);
          continue;
        }

        const translatedPatch: CmsRecord = {};
        for (const key of translatedKeys) translatedPatch[key] = overlay[key];
        const localizedStatus = sourceRecord.status ?? 'draft';
        try {
          const localized = sibling
            ? await cmsAdminUpdate(mod.resource, String(sibling.id), {
                ...translatedPatch,
                legacyId: sourceRecord.legacyId,
                parentId: sibling.parentId
                  ?? (sourceRecord.id ? Number(sourceRecord.id) : undefined),
                isDefault: lang.id === settings.defaultLocale,
                locale: lang.id,
                status: localizedStatus,
              })
            : await cmsAdminCreate(mod.resource, {
                ...sourceRecord,
                ...translatedPatch,
                id: undefined,
                legacyId: sourceRecord.legacyId,
                parentId: undefined,
                isDefault: lang.id === settings.defaultLocale,
                locale: lang.id,
                status: localizedStatus,
                // Les références produits sont uniques : la version traduite
                // reçoit sa propre référence attribuée par le serveur.
                ...(mod.key === 'products' ? { sku: undefined } : {}),
              });
          savedSiblings.push(localized as CmsRecord);
          syncedOverlays[lang.id] = translatedPatch;
          console.info(
            `[cms-editor] translation saved module=${mod.key} operation=${sibling ? 'update' : 'create'} locale=${lang.id} id=${String((localized as CmsRecord).id ?? 'unknown')} status=${String((localized as CmsRecord).status ?? localizedStatus)} legacyId=${String((localized as CmsRecord).legacyId ?? sourceRecord.legacyId ?? 'none')} parentId=${String((localized as CmsRecord).parentId ?? 'none')}`,
          );
        } catch (error) {
          console.error(
            `[cms-editor] translation save failed module=${mod.key} operation=${sibling ? 'update' : 'create'} locale=${lang.id} legacyId=${String(sourceRecord.legacyId ?? 'none')} error=${error instanceof Error ? error.message : String(error)}`,
          );
          throw error;
        }
      }

      if (savedSiblings.length) {
        setLocalizedRecords((previous) => [
          ...previous.filter((item) => !savedSiblings.some((savedItem) => String(savedItem.id) === String(item.id))),
          ...savedSiblings,
        ]);
        setOverlays((previous) => ({ ...previous, ...syncedOverlays }));
      }
      showToast(tEditor('recordSaved'), 'success');
      if (id === 'new') router.replace(`/${locale}/admin/${mod.path}/${newId}`);
      else setRecord(saved as Record<string, unknown>);
    } catch (err) {
      // Si la fiche principale a été créée mais qu'une traduction échoue, garder
      // les saisies en local pour reprise, puis rouvrir la fiche persistée.
      if (id === 'new' && persistedPrimaryId) {
        for (const [lang, fields] of Object.entries(overlays)) {
          saveFicheLocale(mod.resource, persistedPrimaryId, lang, fields);
        }
        router.replace(`/${locale}/admin/${mod.path}/${persistedPrimaryId}`);
      }
      showToast(err instanceof CmsError ? err.message : tEditor('saveImpossible'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const duplicate = async () => {
    if (!record) return;
    try {
      const copy = {
        ...record,
        id: undefined,
        slug: slugify(`${record[mod.titleKey] || 'copie'}-copie`),
        [mod.titleKey]: `${record[mod.titleKey] || ''} ${tEditor('copySuffix')}`,
        status: 'draft',
        // Pas de `sku` : la copie reçoit sa propre référence à l'enregistrement.
      };
      const saved = await cmsAdminCreate(mod.resource, copy);
      showToast(tEditor('recordDuplicated'), 'success');
      router.push(`/${locale}/admin/${mod.path}/${(saved as { id: string }).id}`);
    } catch (err) {
      showToast(err instanceof CmsError ? err.message : tEditor('duplicateImpossible'), 'error');
    }
  };

  const remove = async () => {
    if (!record?.id || !confirm(tEditor('confirmTrash'))) return;
    await cmsAdminDelete(mod.resource, String(record.id));
    router.push(`/${locale}/admin/${mod.path}`);
  };

  if (loading || !record) return <div className="ad-card"><PixelGridLoader label={tEditor('record')} /></div>;

  const Icon = mod.icon;
  const previewImg = mod.imageKey ? normalizeMediaUrl(valueOf(mod.imageKey)) : '';
  const iconName = String(record.icon || '');
  const translatedCount = transKeys.filter((k) => {
    const v = overlays[tab]?.[k];
    return v != null && String(v) !== '';
  }).length;

  return (
    <div className="space-y-4 pb-24">
      <div className="flex flex-wrap items-center justify-between gap-3 ad-rise">
        <div>
          <button className="text-xs font-bold uppercase tracking-widest mb-1 flex items-center gap-1" style={{ color: 'var(--ad-muted)' }} onClick={() => router.push(`/${locale}/admin/${mod.path}`)}>
            <ArrowLeft className="w-3 h-3" /> {(() => { try { return tTitles(mod.key); } catch { return mod.label; } })()}
          </button>
          <h1 className="text-2xl font-black flex items-center gap-2">
            {iconName ? <IconMark name={iconName} className="w-6 h-6" /> : <Icon className="w-6 h-6" style={{ color: 'var(--ad-accent)' }} />}
            {consult ? tEditor('consultation') : ''}{id === 'new' ? tEditor('newItem', { singular: translatedSingular }) : String(record[mod.titleKey] || tEditor('record'))}
          </h1>
        </div>
        <div className="flex flex-wrap gap-2">
          {record.id ? (
            <>
              <button className="ad-btn ad-btn-ghost" onClick={() => router.push(`/${locale}/admin/${mod.path}/${record.id}${consult ? '' : '?consult=1'}`)}>
                <Eye className="w-4 h-4" /> {consult ? tEditor('editMode') : tEditor('consultMode')}
              </button>
              {!consult && <button className="ad-btn ad-btn-ghost" onClick={duplicate}><Copy className="w-4 h-4" /> {tEditor('duplicate')}</button>}
              <button className="ad-btn ad-btn-danger" onClick={remove}><Trash2 className="w-4 h-4" /></button>
            </>
          ) : null}
        </div>
      </div>

      <div className="ad-card p-3 space-y-2 ad-rise">
        <div className="flex flex-wrap gap-2">
          {LANGS.map((lang) => {
            const done = transKeys.filter((k) => {
              const v = lang.id === sourceLocale ? record[k] : overlays[lang.id]?.[k];
              return v != null && String(v) !== '';
            }).length;
            const pct = transKeys.length ? Math.round((done / transKeys.length) * 100) : 100;
            return (
              <button key={lang.id} type="button" className={`ad-btn ${tab === lang.id ? 'ad-btn-primary' : 'ad-btn-ghost'}`} onClick={() => switchLang(lang.id)}>
                {lang.label} {lang.id === sourceLocale ? tEditor('origin') : ''}
                <span className="ad-chip ad-chip-acc">{pct}%</span>
              </button>
            );
          })}
        </div>
        {!isSourceLocale && (
          <p className="text-sm" style={{ color: 'var(--ad-muted)' }}>
            {tEditor('translationBanner', { lang: tab.toUpperCase(), count: translatedCount, origin: sourceLocale.toUpperCase() })}
          </p>
        )}
      </div>

      <nav className="flex flex-wrap gap-1 ad-rise">
        {groups.map(([group]) => (
          <button key={group} type="button" className="ad-btn ad-btn-ghost" onClick={() => {
            setOpenGroups((p) => ({ ...p, [group]: true }));
            document.getElementById(`sec-${group}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }}>
            {groupName(group)}
          </button>
        ))}
      </nav>

      {previewImg && (
        <div className="overflow-hidden p-3 ad-rise" style={{ border: '1px solid var(--ad-line)', background: 'var(--ad-surface)' }}>
          <img src={previewImg} alt="" className="max-h-56 max-w-full object-contain mx-auto" />
        </div>
      )}

      {groups.map(([group, fields], i) => {
        const htmlHeavy = fields.some((f) => f.kind === 'html' || f.kind === 'process');
        const open = openGroups[group] !== false;
        const compare = !isSourceLocale && !consult;
        return (
          <section id={`sec-${group}`} key={group} className="ad-card p-5 ad-rise scroll-mt-28" style={{ animationDelay: `${i * 40}ms` }}>
            <button type="button" className="ad-section-title w-full justify-between" onClick={() => setOpenGroups((p) => ({ ...p, [group]: !open }))}>
              {groupName(group)} <ChevronDown className={`w-4 h-4 transition ${open ? '' : '-rotate-90'}`} />
            </button>
            {open && (
              consult ? (
                <div className={htmlHeavy ? 'space-y-4' : 'grid md:grid-cols-2 gap-4'}>
                  {fields.map((field) => (
                    <div key={field.key} className={field.wide || field.kind === 'html' || field.kind === 'process' ? 'md:col-span-2' : ''}>
                      <div className="text-[11px] font-black uppercase tracking-widest mb-1" style={{ color: 'var(--ad-muted)' }}>{fieldLabel(field)}</div>
                      <ConsultValue spec={field} value={valueOf(field.key)} />
                    </div>
                  ))}
                </div>
              ) : compare ? (
                <div className="space-y-4">
                  {fields.map((field) => {
                    const locked = ['sku', 'id', 'status', 'price', 'inStock', 'locale', 'stockQty', 'stockFinal'].includes(field.key);
                    return (
                      <div key={`${tab}-${field.key}`} className="ad-compare">
                        <div>
                          <div className="text-[11px] font-black uppercase tracking-widest mb-1" style={{ color: 'var(--ad-muted)' }}>{fieldLabel(field)} · {sourceLocale.toUpperCase()}</div>
                          <ConsultValue spec={field} value={record[field.key]} />
                        </div>
                        <div>
                          {locked || (field.kind === 'image' && overlays[tab]?.[`${field.key}Keep`] !== 'replace') ? (
                            <div className="space-y-2">
                              <ConsultValue spec={field} value={field.kind === 'image' ? valueOf(field.key) : record[field.key]} />
                              {field.kind === 'image' && (
                                <button className="ad-btn ad-btn-ghost" onClick={() => {
                                  set(field.key + 'Keep', 'replace');
                                  set(field.key, ''); // Initialiser à vide pour permettre l'upload d'une nouvelle image
                                }}>{tEditor('replaceInTranslation')}</button>
                              )}
                              {locked && <p className="text-[11px]" style={{ color: 'var(--ad-muted)' }}>{tEditor('sharedFieldLocked')}</p>}
                            </div>
                          ) : (
                            renderField(field, valueOf(field.key), (v) => set(field.key, v), record, { t: tEditor, moduleKey: mod.key, valueOf, setField: set })
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className={htmlHeavy ? 'space-y-4' : 'grid md:grid-cols-2 gap-4'}>
                  {fields.map((field) => (
                    <div
                      key={`${tab}-${field.key}`}
                      className={field.wide || field.kind === 'html' || field.kind === 'process' || field.kind === 'price' ? 'md:col-span-2' : ''}
                      onFocus={() => field.kind === 'slug' && setSlugLocked(true)}
                    >
                      {field.key === 'locale' ? (
                        <div className="space-y-1.5">
                          <div className="text-[11px] font-black uppercase tracking-widest" style={{ color: 'var(--ad-muted)' }}>{fieldLabel(field)}</div>
                          <ConsultValue spec={field} value={tab} />
                          <p className="text-[11px]" style={{ color: 'var(--ad-muted)' }}>{tEditor('lockedOnActiveLang')}</p>
                        </div>
                      ) : renderField(field, valueOf(field.key), (v) => set(field.key, v), record, { origin: originOf(field.key), originLocale: sourceLocale, t: tEditor, moduleKey: mod.key, valueOf, setField: set })}
                    </div>
                  ))}
                </div>
              )
            )}
          </section>
        );
      })}

      {!consult && (
        <div className="fixed bottom-0 left-0 right-0 z-20 border-t px-5 py-3 flex justify-end gap-2" style={{ background: 'var(--ad-surface)', borderColor: 'var(--ad-line)' }}>
          <button className="ad-btn ad-btn-ghost" onClick={() => router.push(`/${locale}/admin/${mod.path}`)}>{tEditor('cancel')}</button>
          {record.id ? <button className="ad-btn ad-btn-ghost" onClick={() => router.push(`/${locale}/admin/${mod.path}/${record.id}?consult=1`)}><Eye className="w-4 h-4" /> {tEditor('consultMode')}</button> : null}
          <button className="ad-btn ad-btn-primary" disabled={saving} onClick={save}><Save className="w-4 h-4" /> {saving ? '…' : tEditor('save')}</button>
        </div>
      )}
    </div>
  );
}
