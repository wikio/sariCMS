'use client';

import { useEffect, useState } from 'react';
import { useLocale, useMessages, useTranslations } from 'next-intl';
import type { FieldSpec } from '@/lib/cms-modules';
import { getAuthors, getProducts } from '@/lib/data';
import { resolveColor } from '@/lib/colors';
import { useDateFormat } from '@/lib/use-date-format';
import { normalizeMediaUrl } from '@/lib/media-url';
import HtmlEditor from '@/components/admin/fields/HtmlEditor';
import IconMark from '@/components/admin/IconMark';
import ProcessFlow, { normalizeSteps } from '@/components/admin/ProcessFlow';

function asList(value: unknown): string[] {
  if (Array.isArray(value)) return value.map((item) => (typeof item === 'string' ? item : formatObject(item)));
  if (typeof value === 'string' && value) return value.split(',').map((s) => s.trim());
  return [];
}

function formatObject(value: unknown): string {
  if (value == null || value === '') return '—';
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (Array.isArray(value)) return value.map(formatObject).join(', ');
  if (typeof value === 'object') {
    const row = value as Record<string, unknown>;
    if (row.q || row.a) return `${row.q || 'Question'} — ${row.a || ''}`;
    if (row.name && row.choices) return `${row.name} : ${asList(row.choices).join(', ')}`;
    if (row.time || row.title) return [row.time, row.title].filter(Boolean).join(' · ');
    if (row.label || row.title) return String(row.label || row.title);
    return Object.entries(row)
      .filter(([, v]) => v != null && v !== '')
      .map(([k, v]) => `${k} : ${formatObject(v)}`)
      .join(' · ');
  }
  return String(value);
}

export default function ConsultValue({ spec, value }: { spec: FieldSpec; value: unknown }) {
  const locale = useLocale();
  const t = useTranslations('admin.editor');
  const tCommon = useTranslations('admin.common');
  const messages = useMessages() as Record<string, any>;
  
  if (value == null || value === '') return <div className="text-sm" style={{ color: 'var(--ad-muted)' }}>—</div>;

  const lookupOption = (strValue: string): string | null => {
    const editor = messages?.admin?.editor;
    if (editor && typeof editor === 'object') {
      const specific = `option_${spec.key}_${strValue}`;
      if (typeof editor[specific] === 'string' && editor[specific].length > 0) return editor[specific];
      const generic = `option_${strValue}`;
      if (typeof editor[generic] === 'string' && editor[generic].length > 0) return editor[generic];
    }
    if (strValue === 'published') return tCommon('statusPublished');
    if (strValue === 'draft') return tCommon('statusDraft');
    if (strValue === 'archived') return tCommon('statusArchived');
    return null;
  };

  // Traduire les valeurs select (CDI, Salon, etc.) — silencieux si clé absente
  if (spec.kind === 'select') {
    const strValue = String(value);
    const option = spec.options?.find(o => o.value === strValue);
    const fallbackLabel = option?.label || strValue;
    
    // 1. Essayer depuis les traductions de taxonomie (localStorage)
    if (spec.taxonomy) {
      try {
        const { listTaxonomy } = require('@/lib/taxonomies');
        const terms = listTaxonomy(spec.taxonomy);
        const term = terms.find((t: any) => t.value === strValue);
        if (term?.translations) {
          const fromTax = term.translations[locale];
          if (fromTax) return <div className="text-sm font-semibold break-words">{fromTax}</div>;
        }
      } catch {}
    }
    
    // 2. Fallback: lookup dans messages JSON (option_ keys)
    const translated = lookupOption(strValue);
    if (translated) return <div className="text-sm font-semibold break-words">{translated}</div>;
    
    return <div className="text-sm font-semibold break-words">{fallbackLabel}</div>;
  }

  if (spec.kind === 'html') {
    return <HtmlEditor value={String(value || '')} onChange={() => undefined} readOnly />;
  }
  if (spec.kind === 'datetime') {
    // Sans ce cas, la valeur brute (« 2026-09-19T09:00:00.000Z ») tombait
    // dans le rendu générique et s'affichait telle quelle.
    return <DateValue value={value} />;
  }
  if (spec.kind === 'icon') {
    return <IconMark name={String(value)} className="w-6 h-6" showLabel />;
  }
  if (spec.kind === 'color') {
    const token = String(value);
    return (
      <div className="flex items-center gap-2 text-sm font-semibold">
        <span
          className="w-6 h-6 rounded"
          style={{ backgroundColor: resolveColor(token), border: '1px solid var(--ad-line)' }}
        />
        <span className="font-mono">{token}</span>
      </div>
    );
  }
  if (spec.kind === 'image') {
    const src = normalizeMediaUrl(value);
    return <img src={src} alt="" className="max-h-40 object-contain" />;
  }
  if (spec.kind === 'file') {
    const src = String(value);
    if (src.match(/\.(png|jpe?g|webp|gif|svg)(\?.*)?$/i)) {
      return <img src={src} alt="" className="max-h-40 object-contain" />;
    }
    return <a className="underline text-sm" href={src} target="_blank" rel="noreferrer">{src}</a>;
  }
  if (spec.kind === 'products') {
    const ids = Array.isArray(value) ? value.map((id) => String(id)) : [];
    if (!ids.length) return <div className="text-sm" style={{ color: 'var(--ad-muted)' }}>—</div>;
    return <ProductIdsPreview ids={ids} />;
  }
  if (spec.kind === 'author') {
    // Le champ stocke un identifiant : en consultation, l'afficher brut
    // (« 7 ») n'apprend rien. On résout le nom de la fiche.
    const id = value == null || value === '' ? '' : String(value);
    if (!id) return <div className="text-sm" style={{ color: 'var(--ad-muted)' }}>—</div>;
    return <AuthorIdPreview id={id} />;
  }
  if (spec.kind === 'gallery') {
    const items = asList(value).filter((src) => src.startsWith('/') || src.startsWith('http'));
    return (
      <div className="flex flex-wrap gap-2">
        {items.map((src) => <img key={src} src={src} alt="" className="h-16 w-16 object-contain" style={{ border: '1px solid var(--ad-line)' }} />)}
      </div>
    );
  }
  if (spec.kind === 'faq') {
    const items = Array.isArray(value) ? value : [];
    return (
      <ol className="space-y-2">
        {items.map((item, i) => {
          const row = typeof item === 'string' ? { q: item, a: '' } : item as { q?: string; a?: string };
          return (
            <li key={i} className="ad-card p-3">
              <div className="text-xs font-black" style={{ color: 'var(--ad-accent)' }}>Q{i + 1}. {row.q || '—'}</div>
              <p className="text-sm mt-1">{row.a || '—'}</p>
            </li>
          );
        })}
      </ol>
    );
  }
  if (spec.kind === 'specs') {
    const entries = value && typeof value === 'object' && !Array.isArray(value) ? Object.entries(value as Record<string, unknown>) : [];
    return (
      <dl className="space-y-1 text-sm">
        {entries.map(([k, v]) => (
          <div key={k} className="flex gap-2"><dt className="font-bold min-w-32">{k}</dt><dd>{formatObject(v)}</dd></div>
        ))}
      </dl>
    );
  }
  if (spec.kind === 'options') {
    const items = Array.isArray(value) ? value : [];
    return (
      <ul className="space-y-2">
        {items.map((item, i) => {
          const row = item as { name?: string; choices?: string[] };
          return (
            <li key={i} className="ad-card p-3 text-sm">
              <div className="font-black">{row.name || `Option ${i + 1}`}</div>
              <div style={{ color: 'var(--ad-muted)' }}>{asList(row.choices).join(' · ') || '—'}</div>
            </li>
          );
        })}
      </ul>
    );
  }
  if (spec.kind === 'agenda') {
    const items = Array.isArray(value) ? value : [];
    return (
      <ul className="space-y-1 text-sm">
        {items.map((item, i) => {
          const row = typeof item === 'string' ? { time: '', title: item } : item as { time?: string; title?: string };
          return <li key={i}><b>{row.time || '—'}</b> · {row.title || '—'}</li>;
        })}
      </ul>
    );
  }
  if (spec.kind === 'process' || spec.key === 'workflow') {
    return <ProcessFlow steps={normalizeSteps(value)} />;
  }
  if (spec.kind === 'list' || spec.kind === 'tags') {
    const items = asList(value);
    if (spec.key === 'workflow') return <ProcessFlow steps={normalizeSteps(value)} />;
    return (
      <ul className="flex flex-wrap gap-1">
        {items.map((item, i) => <li key={i} className="ad-chip ad-chip-acc">{item}</li>)}
      </ul>
    );
  }
  if (spec.kind === 'slides' || spec.kind === 'sections') {
    const items = Array.isArray(value) ? value : [];
    return (
      <ul className="space-y-2">
        {items.map((item, i) => {
          const row = item as Record<string, unknown>;
          return (
            <li key={i} className="ad-card p-3 text-sm">
              <div className="font-black">{String(row.title || `Bloc ${i + 1}`)}</div>
              {row.subtitle ? <div style={{ color: 'var(--ad-muted)' }}>{String(row.subtitle)}</div> : null}
              {row.description ? <p className="mt-1">{String(row.description)}</p> : null}
            </li>
          );
        })}
      </ul>
    );
  }
  if (spec.kind === 'rating') {
    return <div className="text-sm font-black">{'★'.repeat(Number(value) || 0)}{'☆'.repeat(Math.max(0, 5 - Number(value || 0)))}</div>;
  }
  if (spec.kind === 'toggle') {
    return <span className={`ad-chip ${value ? 'ad-chip-ok' : 'ad-chip-mute'}`}>{value ? tCommon('yes') : tCommon('no')}</span>;
  }
  // Traduire les valeurs radio (options statiques comme langue, statut)
  if (spec.kind === 'radio') {
    const strValue = String(value);
    const translated = lookupOption(strValue);
    if (translated) return <div className="text-sm font-semibold break-words">{translated}</div>;
    const option = spec.options?.find(o => o.value === strValue);
    return <div className="text-sm font-semibold break-words">{option?.label || strValue}</div>;
  }
  if (typeof value === 'object') {
    return <div className="text-sm">{formatObject(value)}</div>;
  }
  return <div className="text-sm font-semibold break-words">{String(value)}</div>;
}

/**
 * Aperçu en lecture seule des produits liés (champ `productIds`).
 * Les IDs sont résolus vers leur nom ; ceux qui n'existent plus restent
 * affichés sous forme de puce `#id` pour ne rien masquer à l'utilisateur.
 */
function ProductIdsPreview({ ids }: { ids: string[] }) {
  const locale = useLocale();
  const [products, setProducts] = useState<Array<{ id: string; name: string; image?: string }>>([]);

  useEffect(() => {
    let cancelled = false;
    getProducts(locale)
      .then((rows) => {
        if (cancelled) return;
        setProducts(rows.map((p) => ({ id: String(p.id), name: p.name, image: p.image })));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [locale]);

  const byId = new Map(products.map((p) => [p.id, p]));

  return (
    <ul className="flex flex-wrap gap-2">
      {ids.map((id) => {
        const product = byId.get(id);
        return (
          <li key={id} className="ad-chip ad-chip-acc inline-flex items-center gap-2">
            {product?.image ? <img src={product.image} alt="" className="w-4 h-4 rounded object-cover" /> : null}
            {product ? product.name : `#${id}`}
          </li>
        );
      })}
    </ul>
  );
}

/**
 * Nom de l'auteur derrière un identifiant.
 *
 * La fiche peut avoir été supprimée depuis : on affiche alors `#id` plutôt
 * qu'un vide, pour que la valeur enregistrée reste visible et corrigeable.
 */
function AuthorIdPreview({ id }: { id: string }) {
  const locale = useLocale();
  const [author, setAuthor] = useState<{ name: string; role?: string } | null>(null);

  useEffect(() => {
    let cancelled = false;
    getAuthors(locale)
      .then((rows) => {
        if (cancelled) return;
        const found = rows.find((a) => String(a.id) === id);
        setAuthor(found ? { name: found.name, role: found.role } : null);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [locale, id]);

  return (
    <div className="text-sm font-semibold">
      {author ? author.name : `#${id}`}
      {author?.role ? (
        <span className="font-normal ms-2" style={{ color: 'var(--ad-muted)' }}>{author.role}</span>
      ) : null}
    </div>
  );
}

/** Date mise en forme selon le format choisi dans les paramètres. */
function DateValue({ value }: { value: unknown }) {
  const { format } = useDateFormat();
  return <div className="text-sm font-semibold">{format(value, { fallback: '—' })}</div>;
}
