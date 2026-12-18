'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Check, Copy, KeyRound, Plus, RefreshCw, Trash2, X } from 'lucide-react';
import PixelGridLoader from '@/components/admin/PixelGridLoader';
import { useToast } from '@/components/admin/Toast';
import Drawer from '@/components/admin/Drawer';
import SearchField from '@/components/admin/SearchField';
import DateText from '@/components/shared/DateText';
import { cmsAdminCreate, cmsAdminDelete, cmsAdminFetch, cmsAdminList, cmsAdminUpdate } from '@/lib/cms-admin';
import { CmsError } from '@/lib/cms';

/**
 * Administration des clés d'API pour applications tierces.
 *
 * Une clé n'est affichée qu'une seule fois — à la création ou à la
 * régénération — puisque le serveur ne conserve que son SHA-256. Tout le reste
 * de l'écran ne montre que le préfixe public (`sk_live_…`).
 */

const ACTIONS = ['create', 'read', 'update', 'delete', 'admin'] as const;

/** Miroir de `RESOURCES` côté Nest — libellés français pour la grille. */
const RESOURCES: Array<[string, string]> = [
  ['users', 'Utilisateurs'],
  ['roles', 'Rôles'],
  ['permissions', 'Permissions'],
  ['pages', 'Pages'],
  ['faqs', 'FAQ'],
  ['testimonials', 'Témoignages'],
  ['menus', 'Menus'],
  ['contact', 'Contact'],
  ['translations', 'Traductions'],
  ['audit', 'Journal'],
  ['settings', 'Réglages'],
  ['news', 'Actualités'],
  ['authors', 'Auteurs'],
  ['events', 'Événements'],
  ['products', 'Produits'],
  ['services', 'Services'],
  ['partners', 'Partenaires'],
  ['careers', 'Offres d’emploi'],
  ['solutions', 'Solutions'],
  ['hero', 'Hero'],
  ['dashboard', 'Tableau de bord'],
  ['orders', 'Commandes'],
  ['quotes', 'Devis'],
  ['applications', 'Candidatures'],
  ['home', 'Accueil'],
  ['newsletter', 'Newsletter'],
  ['payments', 'Encaissements'],
  ['coupons', 'Coupons'],
  ['taxes', 'Taxes'],
  ['apiKeys', 'Clés API'],
];

const ACTION_LABELS: Record<string, string> = {
  create: 'Créer',
  read: 'Lire',
  update: 'Modifier',
  delete: 'Supprimer',
  admin: 'Admin',
};

interface ApiKeyRow extends Record<string, unknown> {
  id?: unknown;
  name?: string;
  keyPrefix?: string;
  scopes?: unknown;
  active?: boolean;
  expiresAt?: string | null;
  lastUsedAt?: string | null;
  createdAt?: string;
}

interface Draft {
  mode: 'create' | 'edit';
  id?: string;
  name: string;
  expiresInDays: string;
  scopes: Set<string>;
}

const emptyDraft = (): Draft => ({ mode: 'create', name: '', expiresInDays: '', scopes: new Set() });

/** Les ids sont numériques (MySQL) ou UUID (JSON) : tout comparer en chaîne. */
const key = (v: unknown) => String(v ?? '');

function scopesOf(row: ApiKeyRow): string[] {
  return Array.isArray(row.scopes) ? row.scopes.map((s) => String(s)) : [];
}

export default function AdminApiKeysPage() {
  const { showToast } = useToast();
  const [rows, setRows] = useState<ApiKeyRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [q, setQ] = useState('');
  const [draft, setDraft] = useState<Draft | null>(null);
  const [secret, setSecret] = useState<{ title: string; value: string } | null>(null);

  const fail = useCallback(
    (err: unknown) => showToast(err instanceof CmsError ? err.message : 'Enregistrement impossible', 'error'),
    [showToast],
  );

  const fetchRows = useCallback(
    () => cmsAdminList<ApiKeyRow>('api-keys', { sortBy: 'createdAt' }),
    [],
  );

  // Chargement initial : les setState vivent dans les callbacks de la promesse,
  // jamais dans le corps de l'effet (règle react-hooks/set-state-in-effect).
  useEffect(() => {
    let alive = true;
    fetchRows()
      .then((list) => {
        if (alive) setRows(list);
      })
      .catch((err: unknown) => {
        if (alive) showToast(err instanceof CmsError ? err.message : 'Impossible de charger les clés', 'error');
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [fetchRows, showToast]);

  /** Rechargement après une mutation — hors effet, pas de contrainte d'effet. */
  const refresh = useCallback(async () => {
    try {
      setRows(await fetchRows());
    } catch (err) {
      fail(err);
    }
  }, [fetchRows, fail]);

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    if (!needle) return rows;
    return rows.filter((r) =>
      `${r.name ?? ''} ${r.keyPrefix ?? ''} ${scopesOf(r).join(' ')}`.toLowerCase().includes(needle),
    );
  }, [rows, q]);

  const saveDraft = async () => {
    if (!draft) return;
    const name = draft.name.trim();
    const scopes = Array.from(draft.scopes);
    if (!name || name.length < 2) {
      showToast('Nom requis (2 caractères minimum)', 'error');
      return;
    }
    if (!scopes.length) {
      showToast('Cochez au moins un droit ou « Tout autoriser »', 'error');
      return;
    }
    setSaving(true);
    try {
      if (draft.mode === 'create') {
        const days = Number(draft.expiresInDays);
        const created = await cmsAdminCreate<ApiKeyRow & { apiKey?: string }>('api-keys', {
          name,
          scopes,
          expiresInDays: Number.isFinite(days) && days >= 1 ? days : undefined,
        });
        setDraft(null);
        if (created.apiKey) {
          setSecret({ title: `Clé créée — ${name}`, value: created.apiKey });
        }
        showToast('Clé créée', 'success');
      } else if (draft.id) {
        await cmsAdminUpdate('api-keys', draft.id, { name, scopes });
        setDraft(null);
        showToast('Clé mise à jour', 'success');
      }
      await refresh();
    } catch (err) {
      fail(err);
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (row: ApiKeyRow) => {
    try {
      await cmsAdminUpdate('api-keys', key(row.id), { active: !row.active });
      await refresh();
    } catch (err) {
      fail(err);
    }
  };

  const regenerate = async (row: ApiKeyRow) => {
    const ok = window.confirm(
      `Régénérer la clé « ${row.name} » ? L’ancienne valeur cessera immédiatement de fonctionner.`,
    );
    if (!ok) return;
    try {
      const result = await cmsAdminFetch<{ apiKey?: string }>(`/api-keys/${key(row.id)}/regenerate`, {
        method: 'POST',
      });
      if (result.apiKey) {
        setSecret({ title: `Nouvelle clé — ${row.name ?? ''}`.trim(), value: result.apiKey });
      }
      showToast('Clé régénérée', 'success');
      await refresh();
    } catch (err) {
      fail(err);
    }
  };

  const remove = async (row: ApiKeyRow) => {
    const ok = window.confirm(`Supprimer la clé « ${row.name} » ? Elle sera définitivement inutilisable.`);
    if (!ok) return;
    try {
      await cmsAdminDelete('api-keys', key(row.id));
      showToast('Clé supprimée', 'success');
      await refresh();
    } catch (err) {
      fail(err);
    }
  };

  const copySecret = async () => {
    if (!secret) return;
    try {
      await navigator.clipboard.writeText(secret.value);
      showToast('Clé copiée dans le presse-papiers', 'success');
    } catch {
      showToast('Copie impossible : sélectionnez la valeur manuellement', 'error');
    }
  };

  if (loading) {
    return (
      <div className="ad-card">
        <PixelGridLoader label="API" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="ad-breadcrumb">Intégration / Clés API</div>
          <h1 className="text-3xl font-black">Clés d’API</h1>
          <p className="text-sm" style={{ color: 'var(--ad-muted)' }}>
            Applications locales ou distantes qui appellent l’API — accès limité aux droits cochés.
          </p>
        </div>
        <button className="ad-btn ad-btn-primary" onClick={() => setDraft(emptyDraft())}>
          <Plus className="w-4 h-4" /> Nouvelle clé
        </button>
      </header>

      <div className="ad-card p-3">
        <SearchField
          value={q}
          onChange={setQ}
          onSubmit={() => undefined}
          showSubmit
          placeholder="Rechercher un nom, un préfixe ou un droit…"
        />
      </div>

      {!shown.length ? (
        <div className="ad-card text-sm" style={{ color: 'var(--ad-muted)' }}>
          {rows.length
            ? 'Aucune clé ne correspond à la recherche.'
            : 'Aucune clé pour l’instant. Créez une première clé pour donner accès à une application.'}
        </div>
      ) : (
        <div className="ad-card overflow-x-auto ad-rise">
          <table className="ad-table">
            <thead>
              <tr>
                <th>Nom</th>
                <th>Clé</th>
                <th>Droits</th>
                <th>État</th>
                <th>Dernière utilisation</th>
                <th>Expiration</th>
                <th className="text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((row) => {
                const scopes = scopesOf(row);
                const wildcard = scopes.includes('*');
                return (
                  <tr key={key(row.id)}>
                    <td className="font-semibold">{row.name}</td>
                    <td>
                      <code className="text-xs opacity-80">{row.keyPrefix}…</code>
                    </td>
                    <td>
                      {wildcard ? (
                        <span className="ad-chip ad-chip-warn">Tout autoriser (*)</span>
                      ) : (
                        <span className="flex flex-wrap gap-1">
                          {scopes.slice(0, 3).map((s) => (
                            <span key={s} className="ad-chip ad-chip-mute text-[11px]">
                              {s}
                            </span>
                          ))}
                          {scopes.length > 3 && (
                            <span className="ad-chip ad-chip-mute text-[11px]">+{scopes.length - 3}</span>
                          )}
                          {!scopes.length && <span className="text-xs opacity-60">—</span>}
                        </span>
                      )}
                    </td>
                    <td>
                      <button
                        className={`ad-btn ${row.active ? 'ad-btn-primary' : 'ad-btn-ghost'} px-2 py-1 text-xs`}
                        onClick={() => void toggleActive(row)}
                        title={row.active ? 'Désactiver sans supprimer' : 'Réactiver'}
                      >
                        {row.active ? 'Active' : 'Révoquée'}
                      </button>
                    </td>
                    <td className="text-sm">
                      <DateText value={row.lastUsedAt} />
                    </td>
                    <td className="text-sm">
                      <DateText value={row.expiresAt} fallback="Jamais" />
                    </td>
                    <td>
                      <div className="flex justify-end gap-1">
                        <button
                          className="ad-btn ad-btn-ghost px-2"
                          title="Modifier le nom et les droits"
                          onClick={() =>
                            setDraft({
                              mode: 'edit',
                              id: key(row.id),
                              name: row.name ?? '',
                              expiresInDays: '',
                              scopes: new Set(scopes),
                            })
                          }
                        >
                          <KeyRound className="w-3.5 h-3.5" />
                        </button>
                        <button
                          className="ad-btn ad-btn-ghost px-2"
                          title="Régénérer la clé (l’ancienne valeur meurt)"
                          onClick={() => void regenerate(row)}
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                        </button>
                        <button
                          className="ad-btn ad-btn-ghost px-2"
                          title="Supprimer"
                          onClick={() => void remove(row)}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <Drawer
        open={Boolean(draft)}
        title={draft?.mode === 'edit' ? 'Modifier la clé' : 'Nouvelle clé d’API'}
        subtitle={
          draft?.mode === 'edit'
            ? 'Renommer ou restreindre les droits — la valeur de la clé ne change pas.'
            : 'La valeur en clair s’affichera une seule fois, à la création.'
        }
        width={680}
        onClose={() => setDraft(null)}
        footer={
          <div className="flex justify-end gap-2">
            <button className="ad-btn ad-btn-ghost" onClick={() => setDraft(null)} disabled={saving}>
              Annuler
            </button>
            <button className="ad-btn ad-btn-primary" onClick={() => void saveDraft()} disabled={saving}>
              {draft?.mode === 'edit' ? 'Enregistrer' : 'Créer la clé'}
            </button>
          </div>
        }
      >
        {draft && (
          <div className="space-y-4">
            <label className="block space-y-1.5">
              <span className="text-[11px] font-black uppercase tracking-[0.14em]" style={{ color: 'var(--ad-muted)' }}>
                Nom de l’application
              </span>
              <input
                className="ad-input w-full"
                placeholder="Ex. : Site vitrine, Script de synchro, Application mobile…"
                value={draft.name}
                onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                maxLength={120}
              />
            </label>

            {draft.mode === 'create' && (
              <label className="block space-y-1.5">
                <span
                  className="text-[11px] font-black uppercase tracking-[0.14em]"
                  style={{ color: 'var(--ad-muted)' }}
                >
                  Durée de vie (jours) — vide = n’expire jamais
                </span>
                <input
                  className="ad-input w-full"
                  type="number"
                  min={1}
                  max={3650}
                  placeholder="Sans expiration"
                  value={draft.expiresInDays}
                  onChange={(e) => setDraft({ ...draft, expiresInDays: e.target.value })}
                />
              </label>
            )}

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span
                  className="text-[11px] font-black uppercase tracking-[0.14em]"
                  style={{ color: 'var(--ad-muted)' }}
                >
                  Droits accordés
                </span>
                <button
                  className={`ad-btn ${draft.scopes.has('*') ? 'ad-btn-primary' : 'ad-btn-ghost'} px-2 py-1 text-xs`}
                  onClick={() => {
                    const next = new Set(draft.scopes);
                    if (next.has('*')) next.delete('*');
                    else {
                      next.clear();
                      next.add('*');
                    }
                    setDraft({ ...draft, scopes: next });
                  }}
                >
                  Tout autoriser (*)
                </button>
              </div>
              <p className="text-[11px]" style={{ color: 'var(--ad-muted)' }}>
                Une clé ne peut que ce qui est coché ici : toute autre route renvoie 403. « Tout autoriser »
                donne l’accès complet — à réserver aux cas où aucun autre réglage ne convient.
              </p>
              <div className="ad-card overflow-x-auto max-h-[46vh] overflow-y-auto">
                <table className="ad-table">
                  <thead>
                    <tr>
                      <th>Ressource</th>
                      {ACTIONS.map((a) => (
                        <th key={a} className="text-center">
                          {ACTION_LABELS[a]}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {RESOURCES.map(([res, label]) => (
                      <tr key={res}>
                        <td className="text-sm">{label}</td>
                        {ACTIONS.map((act) => {
                          const scope = `${res}:${act}`;
                          const on = draft.scopes.has(scope) || draft.scopes.has('*');
                          const locked = draft.scopes.has('*');
                          return (
                            <td key={act} className="text-center">
                              <button
                                aria-pressed={on}
                                aria-label={`${label}: ${ACTION_LABELS[act]}`}
                                title={`${label} : ${ACTION_LABELS[act]}`}
                                disabled={locked}
                                onClick={() => {
                                  const next = new Set(draft.scopes);
                                  if (next.has(scope)) next.delete(scope);
                                  else next.add(scope);
                                  setDraft({ ...draft, scopes: next });
                                }}
                                className={`w-7 h-7 rounded-lg inline-flex items-center justify-center ${
                                  on ? 'ad-btn-primary' : 'ad-btn-ghost'
                                } ${locked ? 'opacity-50 cursor-not-allowed' : ''}`}
                              >
                                {on && <Check className="w-3.5 h-3.5" />}
                              </button>
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </Drawer>

      {secret && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center p-4"
          style={{ background: 'rgba(0,0,0,.65)' }}
          role="dialog"
          aria-modal="true"
        >
          <div className="ad-card w-full max-w-xl space-y-4 p-5 ad-rise">
            <div className="flex items-center gap-2">
              <KeyRound className="w-5 h-5" style={{ color: 'var(--ad-accent)' }} />
              <h2 className="text-lg font-black">{secret.title}</h2>
            </div>
            <p className="text-sm" style={{ color: 'var(--ad-muted)' }}>
              Copiez-la <strong>maintenant</strong> : le serveur ne garde que son empreinte et ne la
              réaffichera jamais. Placez-la dans la configuration de l’application appelante.
            </p>
            <code
              className="block p-3 rounded-xl text-sm break-all select-all"
              style={{ background: 'var(--ad-sidebar, #101014)', color: 'var(--ad-sidebar-ink, #f5f5f5)' }}
            >
              {secret.value}
            </code>
            <div className="flex justify-end gap-2">
              <button
                className="ad-btn ad-btn-ghost"
                onClick={() => setSecret(null)}
              >
                <X className="w-4 h-4" /> Fermer
              </button>
              <button className="ad-btn ad-btn-primary" onClick={() => void copySecret()}>
                <Copy className="w-4 h-4" /> Copier la clé
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
