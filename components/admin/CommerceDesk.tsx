'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { Eye, FileCheck2, History, LayoutGrid, Link2, List as ListIcon, MessageSquareText, Plus, Printer, Reply, Trash2, Upload } from 'lucide-react';
import { isOrderPaid, loadOrders, loadQuotes, saveOrders, saveQuotes, type Order, type OrderInvoice, type Quote, type CommerceItem } from '@/lib/crm-store';
import { loadCoupons, loadTaxes, loadPayments, type Coupon, type TaxRule } from '@/lib/shop-store';
import { hydrateShop } from '@/lib/shop-sync';
import { paymentTypeLabel, normalizeOrderPaymentType, isPaidOrAbove, syncPaymentsFromOrder } from '@/lib/payments';
import { loadAdminSettings } from '@/lib/admin-settings';
import { loadShopConfig, formatZoneLabel, type ShopConfig } from '@/lib/shop-config';
import { computeTotals, money } from '@/lib/commerce-math';
import { useToast } from '@/components/admin/Toast';
import SearchField from '@/components/admin/SearchField';
import Drawer from '@/components/admin/Drawer';
import GeoBadge from '@/components/admin/GeoBadge';
import MessageComposer from '@/components/admin/MessageComposer';
import QuoteResponseComposer from '@/components/admin/QuoteResponseComposer';
import { sendModuleMail } from '@/lib/mail';
import { getConfig } from '@/lib/data';
import { orderPdfHtml, printHtml, quotePdfHtml, withTotals } from '@/lib/pdf-templates';
import { nextCodeFor } from '@/lib/codes';
import { fetchInvoiceFromErp } from '@/lib/erp';
import DateText from '@/components/shared/DateText';

type Kind = 'orders' | 'quotes';
type Row = (Order | Quote) & { history?: Array<{ status: string; at: string; note?: string }>; phone?: string; company?: string; coupon?: string; quoteId?: number; orderId?: number; zone?: string; ip?: string; address?: string };

/** ISO → `aaaa-mm-jj` pour un `<input type="date">` ; vide si absente ou illisible. */
function inputDate(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toISOString().slice(0, 10);
}

/** `aaaa-mm-jj` → ISO ; chaîne vide si le champ est vidé. */
function fromInputDate(value: string): string {
  if (!value) return '';
  const d = new Date(`${value}T12:00:00`);
  return Number.isNaN(d.getTime()) ? '' : d.toISOString();
}

/**
 * Renseignements d'expédition et de règlement d'une ligne, prêts pour les
 * gabarits du Centre de courrier.
 *
 * Une valeur absente reste une chaîne vide : mieux vaut un « Suivi : » vide
 * qu'un numéro inventé. Les dates sont rendues en jj/mm/aaaa ; une valeur
 * illisible est reprise telle quelle plutôt que transformée en « Invalid Date ».
 */
function shipmentOf(row: Row): {
  trackingNumber: string;
  carrier: string;
  shippedAt: string;
  deliveredAt: string;
  paidAt: string;
} {
  const r = row as unknown as {
    trackingNumber?: string;
    carrier?: string;
    shippedAt?: string;
    deliveredAt?: string;
    paidAt?: string;
  };
  const date = (v?: string): string => {
    if (!v) return '';
    const d = new Date(v);
    if (Number.isNaN(d.getTime())) return v;
    return d.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
  };
  return {
    trackingNumber: r.trackingNumber || '',
    carrier: r.carrier || '',
    shippedAt: date(r.shippedAt),
    deliveredAt: date(r.deliveredAt),
    paidAt: date(r.paidAt),
  };
}

const ORDER_STATUS = [
  { value: 'pending', label: 'En attente' },
  { value: 'pending_payment', label: 'En attente de paiement' },
  { value: 'paid', label: 'Payée' },
  { value: 'processing', label: 'Préparation' },
  { value: 'shipped', label: 'Expédiée' },
  { value: 'delivered', label: 'Livrée' },
  { value: 'cancelled', label: 'Annulée' },
];
const QUOTE_STATUS = [
  { value: 'draft', label: 'Brouillon' },
  { value: 'submitted', label: 'Soumis' },
  { value: 'processing', label: 'En cours de traitement' },
  { value: 'replied', label: 'Répondu' },
  { value: 'revision', label: 'Révision demandée' },
  { value: 'accepted', label: 'Accepté' },
  { value: 'rejected', label: 'Refusé' },
  { value: 'transformed', label: 'Transformé en commande' },
  { value: 'expired', label: 'Expiré' },
  { value: 'cancelled', label: 'Annulé' },
];

export default function CommerceDesk({ kind }: { kind: Kind }) {
  const locale = useLocale();
  const t = useTranslations('admin.commerce');
  const { showToast } = useToast();
  const [rows, setRows] = useState<Row[]>([]);
  const [q, setQ] = useState('');
  const [draft, setDraft] = useState('');
  const [status, setStatus] = useState('');
  const [view, setView] = useState<'list' | 'cards'>('list');
  const [open, setOpen] = useState<Row | null>(null);
  const [consult, setConsult] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [note, setNote] = useState('');
  const [messageTo, setMessageTo] = useState<Row | null>(null);
  const [respondTo, setRespondTo] = useState<Row | null>(null);
  const [invoiceBusy, setInvoiceBusy] = useState(false);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const toggleSelect = (id: number) => setSelected(prev => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const clearSelection = () => setSelected(new Set());
  
  // Traduction des statuts (commandes et devis)
  const translateOrderStatus = (statusValue: string) => {
    const orderStatusMap: Record<string, string> = {
      pending: t('statusPending'),
      pending_payment: t('statusPendingPayment'),
      paid: t('statusPaid'),
      processing: t('statusProcessing'),
      shipped: t('statusShipped'),
      delivered: t('statusDelivered'),
      cancelled: t('statusCancelled'),
    };
    return orderStatusMap[statusValue] || statusValue;
  };
  const translateQuoteStatus = (statusValue: string) => {
    const quoteStatusMap: Record<string, string> = {
      draft: t('statusDraft'),
      submitted: t('statusSubmitted'),
      processing: t('statusProcessingQuote'),
      replied: t('statusReplied'),
      revision: t('statusRevision'),
      accepted: t('statusAccepted'),
      rejected: t('statusRejected'),
      transformed: t('statusTransformed'),
      expired: t('statusExpired'),
      cancelled: t('statusCancelledQuote'),
    };
    return quoteStatusMap[statusValue] || statusValue;
  };
  const translateStatus = (statusValue: string) =>
    kind === 'orders' ? translateOrderStatus(statusValue) : translateQuoteStatus(statusValue);

  // Traduction des types de paiement (liste, cartes, fiche)
  const translatePaymentType = (raw: unknown): string => {
    const norm = normalizeOrderPaymentType(String(raw || 'pending'));
    const map: Record<string, string> = {
      pending: t('paymentPending'),
      cib: t('paymentCib'),
      'card-intl': t('paymentIntl'),
      transfer: t('paymentTransfer'),
      paypal: t('paymentPaypal'),
      check: t('paymentCheck'),
      cod: t('paymentCod'),
      other: t('paymentOther'),
    };
    return map[norm] || paymentTypeLabel(norm, locale);
  };
  
  const statuses = kind === 'orders' ? ORDER_STATUS : QUOTE_STATUS;
  const title = kind === 'orders' ? t('orders') : t('quotes');
  // Initialisés sur le cache (comportement d'avant), puis remplacés par ce que
  // renvoie la base. Voir lib/shop-sync.ts.
  const [taxes, setTaxes] = useState<TaxRule[]>(() => loadTaxes());
  const [coupons, setCoupons] = useState<Coupon[]>(() => loadCoupons());
  const [shopConfig, setShopConfig] = useState<ShopConfig | null>(null);
  useEffect(() => {
    setShopConfig(loadShopConfig());
    setTaxes(loadTaxes());
    setCoupons(loadCoupons());
    let alive = true;
    void hydrateShop().then(() => {
      if (!alive) return;
      setTaxes(loadTaxes());
      setCoupons(loadCoupons());
    });
    const h=()=>setShopConfig(loadShopConfig());
    window.addEventListener('sari-shop-config-changed',h);
    return ()=>{ alive = false; window.removeEventListener('sari-shop-config-changed',h); };
  }, []);

  useEffect(() => {
    const loaded = (kind === 'orders' ? loadOrders() : loadQuotes()) as Row[];
    if (kind === 'quotes') {
      // Expiration automatique : les devis encore actifs au-delà de leur validité passent en « Expiré ».
      const settings = loadAdminSettings();
      const today = Date.now();
      const ACTIVE = ['submitted', 'processing', 'replied', 'revision', 'pending', 'sent', 'draft'];
      const expired = loaded.map((r) => {
        const st = String(r.status);
        if (!ACTIVE.includes(st) || !r.date) return r;
        const days = (today - new Date(r.date).getTime()) / 86400000;
        if (days > settings.quote.validityDays) {
          return {
            ...r,
            status: 'expired' as never,
            history: [...(r.history || []), { status: 'expired', at: new Date().toISOString(), note: 'Expiré automatiquement' }],
          };
        }
        return r;
      });
      setRows(expired);
      saveQuotes(expired as Quote[]);
    } else {
      setRows(loaded);
    }
  }, [kind]);

  useEffect(() => {
    const refreshFromServer = () => {
      setRows((kind === 'orders' ? loadOrders() : loadQuotes()) as Row[]);
    };
    window.addEventListener('sari-threads-changed', refreshFromServer);
    return () => window.removeEventListener('sari-threads-changed', refreshFromServer);
  }, [kind]);

  const persist = (next: Row[]) => {
    setRows(next);
    if (kind === 'orders') saveOrders(next as Order[]);
    else saveQuotes(next as Quote[]);
  };
  const batchDelete = () => {
    if (!selected.size) return;
    if (!confirm(t("deleteConfirm", {count: String(selected.size)}))) return;
    persist(rows.filter(r => !selected.has(r.id)));
    clearSelection();
    showToast(t("batchDeleted", { count: selected.size }), 'success');
  };
  const batchStatus = (nextStatus: string) => {
    if (!selected.size || !nextStatus) return;
    let orderCreated = 0;
    const next = rows.map(r => {
      if (!selected.has(r.id)) return r;
      // devis accepté -> transformation auto
      if (kind === 'quotes' && nextStatus === 'accepted') {
        const settings = loadAdminSettings().quote;
        if (settings.autoTransformToOrder) {
          const created = convertToOrder(r);
          orderCreated += 1;
          return { ...r, status: 'transformed' as never, orderId: created.id, history: [...(r.history||[]), { status: 'transformed', at: new Date().toISOString(), note: t('transformedNote', { id: created.id }) }] } as Row;
        }
      }
      return { ...r, status: nextStatus as never, history: [...(r.history||[]), { status: nextStatus, at: new Date().toISOString(), note: 'Batch' }] } as Row;
    });
    persist(next);
    clearSelection();
    showToast(
      orderCreated
        ? t("batchUpdatedOrders", { count: selected.size, orders: orderCreated })
        : t("batchStatusUpdated", { status: translateStatus(nextStatus), count: selected.size }),
      'success',
    );
  };

  const saveOpen = (next: Row) => {
    // — Validations bloquantes avant sauvegarde (évite débordements NaN et incohérences) —
    const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(next.email || ''));
    if (!next.client || String(next.client).trim().length < 2) { showToast(t("clientRequired", {defaultMessage: "Client requis (≥2 caractères)"}), 'error'); return; }
    if (!emailOk) { showToast(t("emailInvalid", {defaultMessage: "Email client invalide"}), 'error'); return; }
    const items = (next.items || []) as any[];
    if (!items.length) { showToast(t("atLeastOneLine", {defaultMessage: "Au moins une ligne d’article requise"}), 'error'); return; }
    for (let idx = 0; idx < items.length; idx++) {
      const it = items[idx] as any;
      if (!it.name || String(it.name).trim().length < 2) { showToast(t("lineNameRequired", {line: String(idx+1)}), 'error'); return; }
      if (!Number.isFinite(Number(it.quantity)) || Math.floor(it.quantity) !== Number(it.quantity) || it.quantity < 1 || it.quantity > 9999) { showToast(t("lineQtyInvalid", {line: String(idx+1)}), 'error'); return; }
      if (!Number.isFinite(Number(it.price)) || it.price < 0 || it.price > 10000000) { showToast(t("linePriceInvalid", {line: String(idx+1)}), 'error'); return; }
      const d = Number(it.discountValue ?? it.discount ?? 0);
      if (!Number.isFinite(d) || d < 0) { showToast(t("lineDiscountInvalid", {line: String(idx+1)}), 'error'); return; }
      if (it.discountType === 'percent' && d > 100) { showToast(t("lineDiscountPercentMax", {line: String(idx+1)}), 'error'); return; }
      if (it.discountType === 'fixed' && d * Number(it.quantity) > Number(it.price) * Number(it.quantity) + 1e-9) { showToast(t("lineDiscountFixedExceeded", {line: String(idx+1)}), 'error'); return; }
      if (it.vatRate !== undefined && it.vatRate !== null && it.vatRate !== '' && (Number(it.vatRate) < 0 || Number(it.vatRate) > 100)) { showToast(t("lineVatInvalid", {line: String(idx+1)}), 'error'); return; }
      if (it.shippingFee !== undefined && it.shippingFee !== null && Number(it.shippingFee) < 0) { showToast(t("lineShippingInvalid", {line: String(idx+1)}), 'error'); return; }
    }
    if ((next as any).globalDiscount !== undefined && (next as any).globalDiscount !== null && (next as any).globalDiscount !== '' && Number((next as any).globalDiscount) < 0) { showToast(t("globalDiscountInvalid"), 'error'); return; }
    if ((next as any).shippingFee !== undefined && (next as any).shippingFee !== null && (next as any).shippingFee !== '' && Number((next as any).shippingFee) < 0) { showToast(t("globalShippingInvalid"), 'error'); return; }

    const baseTotals = computeTotals(next.items || [], taxes, coupons.find((c) => c.code === next.coupon), { zone: (next as any).zone || (next as any).deliveryZone, shopConfig });
    const round2 = (n: number) => Math.round(n * 100) / 100;
    // Si l'admin a saisi une valeur manuelle, elle prime sur le calcul auto (instantané vitrine/PDF)
    const manualGD = (next as any).globalDiscount;
    const manualSF = (next as any).shippingFee;
    const hasManualGD = manualGD !== undefined && manualGD !== null && manualGD !== '' && Number.isFinite(Number(manualGD));
    const hasManualSF = manualSF !== undefined && manualSF !== null && manualSF !== '' && Number.isFinite(Number(manualSF));
    // Totaux effectifs avec overrides
    let effGlobalDiscount = hasManualGD ? round2(Number(manualGD)) : round2(baseTotals.globalDiscount);
    let effGlobalShipping = hasManualSF ? round2(Number(manualSF)) : round2(baseTotals.globalShipping);
    // Recalcule discount/taxable/shipping/total avec les overrides (garde productDiscount/coupon/taxes de base)
    let effDiscount = round2(baseTotals.productDiscount + effGlobalDiscount + baseTotals.couponDiscount);
    let effShipping = round2(baseTotals.productShipping + effGlobalShipping);
    // Recalcule taxes sur base taxable ajustée (taux proportionnel) — on ré-applique computeTotals avec discount manuel via shopConfig hack
    // Simpler: garde taxLines de base mais ajuste le total TTC : taxable = subtotal - discount
    let effTaxable = Math.max(0, round2(baseTotals.subtotal - effDiscount));
    // Si discount a changé, on ré-estime les taxes proportionnellement (évite un saut brutal)
    let effTaxTotal = round2(baseTotals.taxTotal);
    if (baseTotals.subtotal > 0) {
      const baseTaxable = Math.max(0, baseTotals.subtotal - baseTotals.discount);
      if (baseTaxable > 0 && effTaxable !== baseTaxable) {
        // proportion
        effTaxTotal = round2(baseTotals.taxTotal * (effTaxable / baseTaxable));
      } else if (baseTaxable === 0 && effTaxable > 0) {
        // recalc via applyTaxes would be idéal, on garde base
      }
    }
    // Total TTC = taxable + taxes non incluses + livraison ; on approxime avec effTaxTotal (inclut déjà included)
    // On distingue added (non incluse) vs included : garde ratio
    const addedRatio = baseTotals.taxTotal ? (baseTotals.taxLines.filter((t:any)=>!t.included).reduce((s:number,t:any)=>s+t.amount,0) / (baseTotals.taxTotal||1)) : 0;
    const effAdded = round2(effTaxTotal * addedRatio);
    const effTotal = round2(effTaxable + effAdded + effShipping);
    const effTaxLines = baseTotals.taxLines.map((t:any)=> ({ ...t, amount: round2(t.amount * (effTaxTotal / (baseTotals.taxTotal||1) || 1)) }));
    const withTotal = { ...next, total: effTotal, subtotal: round2(baseTotals.subtotal), taxTotal: effTaxTotal, shippingFee: effShipping, discountTotal: effDiscount, productDiscount: round2(baseTotals.productDiscount), globalDiscount: effGlobalDiscount, couponDiscount: round2(baseTotals.couponDiscount), productShipping: round2(baseTotals.productShipping), globalShipping: effGlobalShipping, taxLines: effTaxLines } as any;
    persist(rows.map((r) => r.id === next.id ? withTotal : r));
    setOpen(withTotal);
    showToast(t('saved', { title }), 'success');
  };

  const setStatusOf = (id: number, nextStatus: string) => {
    const quoteSettings = loadAdminSettings().quote;
    let orderId: number | undefined;
    let effectiveStatus = nextStatus;
    if (kind === 'quotes' && nextStatus === 'accepted' && quoteSettings.autoTransformToOrder) {
      const quote = rows.find((r) => r.id === id);
      if (quote) {
        const created = convertToOrder(quote);
        orderId = created.id;
        effectiveStatus = 'transformed';
      }
    }
    const current = rows.find((r) => r.id === id);
    /**
     * Horodatage métier + renseignements d'expédition.
     *
     * Les gabarits du Centre de courrier demandent `suivi_colis`, `transporteur`
     * et `date_livraison` ; la fiche ne proposait aucun champ pour les saisir,
     * donc les messages partaient avec des variables vides. On les demande au
     * moment du changement d'étape, qui est précisément l'instant où
     * l'administrateur a l'information sous les yeux.
     *
     * Les valeurs déjà enregistrées ne sont jamais écrasées (`||=`) : un
     * aller-retour de statut ne réinitialise pas l'historique réel.
     */
    const stamps: Record<string, string> = {};
    let trackingNumber = ('trackingNumber' in (current || {}) ? String((current as never as { trackingNumber?: string }).trackingNumber || '') : '');
    let carrier = ('carrier' in (current || {}) ? String((current as never as { carrier?: string }).carrier || '') : '');
    if (kind === 'orders') {
      const nowIso = new Date().toISOString();
      if (isPaidOrAbove(effectiveStatus)) {
        stamps.paidAt = (current as never as { paidAt?: string })?.paidAt || nowIso;
      }
      if (effectiveStatus === 'shipped' || effectiveStatus === 'delivered') {
        stamps.shippedAt = (current as never as { shippedAt?: string })?.shippedAt || nowIso;
      }
      if (effectiveStatus === 'shipped') {
        if (!trackingNumber) {
          trackingNumber = (typeof window !== 'undefined'
            ? window.prompt(t('askTracking', { defaultMessage: 'Numéro de suivi du colis (laisser vide pour envoyer sans suivi) :' }) || '')
            : '') || '';
        }
        if (!carrier) {
          carrier = (typeof window !== 'undefined'
            ? window.prompt(t('askCarrier', { defaultMessage: 'Transporteur (ex. : Yalidine, EMS, Maystro) :' }) || '')
            : '') || '';
        }
      }
      if (effectiveStatus === 'delivered') {
        stamps.deliveredAt = (current as never as { deliveredAt?: string })?.deliveredAt || nowIso;
      }
    }

    const next = rows.map((r) => r.id === id ? {
      ...r,
      status: effectiveStatus as never,
      ...(orderId ? { orderId } : {}),
      ...stamps,
      ...(trackingNumber ? { trackingNumber } : {}),
      ...(carrier ? { carrier } : {}),
      // Une commande réglée doit entraîner sa ligne de paiement.
      ...(kind === 'orders' && isPaidOrAbove(effectiveStatus) ? { paid: true } : {}),
      history: [...(r.history || []), { status: effectiveStatus, at: new Date().toISOString(), note }],
    } : r);
    persist(next);
    const updated = next.find((r) => r.id === id);
    // Le journal des paiements suit le statut de la commande.
    if (kind === 'orders' && updated) {
      const promoted = syncPaymentsFromOrder({
        id: updated.id,
        code: 'code' in updated ? String(updated.code || '') : '',
        status: effectiveStatus,
      });
      if (promoted > 0) {
        showToast(t('paymentsSynced', { count: promoted, defaultMessage: `${promoted} paiement(s) rattaché(s) validé(s).` }), 'success');
      }
    }
    if (updated) setOpen(updated);
    setNote('');
    showToast(orderId ? t('quoteAcceptedOrderCreated', { id: orderId }) : t('statusUpdated'), 'success');
    if (updated) notifyByStatus(updated, effectiveStatus);
  };

  /**
   * Envoie l'email correspondant au nouveau statut, via le centre de courrier
   * (Paramètres → « Emails & notifications », réglages dans `data/mail/*.json`).
   *
   * Trois règles reprises de l'audit des envois SMTP
   * (`docs/AUDIT-EMAILS-SMTP-2026-09-18.md` §4.1, §4.2) :
   *
   * 1. **`pending` ne déclenche plus rien.** « En attente » est un état interne :
   *    la confirmation part au passage en préparation. Auparavant `pending` et
   *    `processing` mappent tous deux sur `order_confirmed`, et le client
   *    recevait deux fois le même message.
   * 2. **L'envoi est idempotent.** La clé `${kind}-${id}-${événement}` est
   *    confrontée au journal serveur : un aller-retour de statut ne renvoie rien.
   * 3. **Un échec n'est plus avalé.** Le `.catch(() => {})` laissait croire que le
   *    client était prévenu ; ici l'administrateur voit pourquoi le message n'est
   *    pas parti. Un événement volontairement désactivé reste silencieux — c'est
   *    un réglage, pas une panne.
   */
  const notifyByStatus = async (row: Row, statusValue: string) => {
    const eventMap: Record<string, string> = kind === 'orders'
      ? { processing: 'order_confirmed', paid: 'order_payment', shipped: 'order_shipped', delivered: 'order_delivered', cancelled: 'order_cancelled' }
      : { replied: 'quote_sent', accepted: 'quote_accepted', transformed: 'quote_accepted', expired: 'quote_expired' };
    const event = eventMap[statusValue];
    if (!event) return;

    const cfg = await getConfig(locale).catch(() => null);
    const origin = typeof window === 'undefined' ? '' : window.location.origin;
    const vars: Record<string, string | number> = {
      nom_societe: cfg?.meta.companyName || 'SARI Système',
      adresse_societe: cfg?.meta.address || '',
      telephone_societe: cfg?.meta.phone || '',
      email_societe: cfg?.meta.email || '',
      site_societe: origin,
      nom_client: row.client || '',
      email_client: row.email || '',
      telephone_client: row.phone || '',
      societe_client: row.company || '',
      numero_commande: ('code' in row && row.code) || String(row.id),
      numero_devis: ('reference' in row && row.reference) || String(row.id),
      numero_facture: ('invoice' in row && row.invoice?.number) || '',
      montant_ttc: money(Number(row.total)),
      date_document: row.date || '',
      // Renseignements d'expédition et de règlement saisis dans la fiche commande.
      // Sans eux, `order_shipped` / `order_delivered` partaient avec des
      // variables vides alors que le gabarit les mentionne.
      suivi_colis: shipmentOf(row).trackingNumber,
      transporteur: shipmentOf(row).carrier,
      date_expedition: shipmentOf(row).shippedAt,
      date_livraison: shipmentOf(row).deliveredAt,
      date_paiement: shipmentOf(row).paidAt,
      lien_espace_client: `${origin}/${locale}/dashboard`,
      lien_document: `${origin}/${locale}/dashboard`,
    };

    const result = await sendModuleMail({
      event,
      to: String(row.email || ''),
      toName: row.client || undefined,
      dedupeKey: `${kind}-${row.id}-${event}`,
      vars,
    }).catch((err: unknown) => ({
      sent: false,
      reason: 'transport_error' as const,
      detail: err instanceof Error ? err.message : String(err),
    }));

    if (result.sent) {
      showToast(t('emailSent', { email: String(row.email || '') }), 'success');
    } else if (result.reason === 'disabled' || result.reason === 'master_off') {
      // Désactivé dans les paramètres : aucun toast, l'administrateur l'a voulu.
    } else {
      showToast(t('emailNotSent', { reason: result.detail || String(result.reason || '') }), 'error');
    }
  };

  const convertToOrder = (quote: Row): Order => {
    const all = loadOrders();
    const seqIds = all.map((o) => Number(o.id) || 0).filter((n) => n > 0 && n < 1000000);
    const maxSeq = seqIds.length ? Math.max(...seqIds) : 1010;
    const newOrder: Order = {
      id: maxSeq + 1,
      code: nextCodeFor('order', all.map((o) => o.code || '')),
      client: quote.client,
      email: quote.email,
      phone: quote.phone,
      company: quote.company,
      date: new Date().toISOString().slice(0, 10),
      status: 'pending',
      total: Number(quote.total) || 0,
      items: (quote.items || []).map((it) => ({ ...it })),
      address: quote.address,
      zone: quote.zone,
      ip: quote.ip,
      quoteId: quote.id,
    };
    saveOrders([newOrder, ...all]);
    return newOrder;
  };

  /** Lie une facture à la commande ouverte (upload manuel). */
  const linkManualInvoice = (fileName: string) => {
    if (!open || kind !== 'orders') return;
    const invoice: OrderInvoice = {
      number: nextCodeFor('invoice', loadOrders().flatMap((o) => o.invoice?.number ? [o.invoice.number] : [])),
      url: fileName,
      fileName,
      source: 'manual',
      linkedAt: new Date().toISOString(),
    };
    persist(rows.map((r) => (r.id === open.id ? ({ ...r, invoice } as Row) : r)));
    setOpen({ ...open, invoice } as Row);
    showToast(t('invoiceLinked'), 'success');
  };

  /** Récupère automatiquement la facture via l'API ERP. */
  const linkInvoiceFromErp = async () => {
    if (!open || kind !== 'orders') return;
    const order = open as Order;
    setInvoiceBusy(true);
    try {
      const result = await fetchInvoiceFromErp(order.code || `#${order.id}`, order.id);
      const invoice: OrderInvoice = {
        number: result.number,
        url: result.url,
        fileName: result.fileName,
        source: 'api',
        linkedAt: new Date().toISOString(),
      };
      persist(rows.map((r) => (r.id === order.id ? ({ ...r, invoice } as Row) : r)));
      setOpen({ ...open, invoice } as Row);
      showToast(t('invoiceLinkedErp'), 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : t('erpLinkFailed'), 'error');
    } finally {
      setInvoiceBusy(false);
    }
  };

  const shown = useMemo(() => rows.filter((r) => {
    if (status && r.status !== status) return false;
    if (!q.trim()) return true;
    return `${r.client} ${r.email} ${r.id} ${r.company || ''}`.toLowerCase().includes(q.toLowerCase());
  }), [rows, q, status]);
  const isAllSelected = shown.length > 0 && shown.every(r => selected.has(r.id));
  const toggleAll = (on: boolean) => setSelected(on ? new Set(shown.map(r => r.id)) : new Set());

  const related = open ? rows.filter((r) => r.email === open.email && r.id !== open.id) : [];
  const orders = kind === 'quotes' ? loadOrders() : [];
  const quotes = kind === 'orders' ? loadQuotes() : [];
  const linkedQuote = open && 'quoteId' in open && open.quoteId ? quotes.find((qte) => qte.id === open.quoteId) : undefined;
  const linkedOrder = open && 'orderId' in open && open.orderId ? orders.find((ord) => ord.id === open.orderId) : undefined;
  const rawTotals = open ? computeTotals(open.items || [] as any, taxes, coupons.find((c) => c.code === (open as any).coupon), { zone: (open as any).zone || (open as any).deliveryZone, shopConfig }) : null;
  const totals = (() => {
    if (!open || !rawTotals) return rawTotals;
    const manualGD = (open as any).globalDiscount;
    const manualSF = (open as any).shippingFee;
    const hasManualGD = manualGD !== undefined && manualGD !== null && manualGD !== '' && Number.isFinite(Number(manualGD));
    const hasManualSF = manualSF !== undefined && manualSF !== null && manualSF !== '' && Number.isFinite(Number(manualSF));
    if (!hasManualGD && !hasManualSF) return rawTotals;
    const round2 = (n:number)=> Math.round(n*100)/100;
    const effGlobalDiscount = hasManualGD ? round2(Number(manualGD)) : rawTotals.globalDiscount;
    const effGlobalShipping = hasManualSF ? round2(Number(manualSF)) : rawTotals.globalShipping;
    const effDiscount = round2(rawTotals.productDiscount + effGlobalDiscount + rawTotals.couponDiscount);
    const effShipping = round2(rawTotals.productShipping + effGlobalShipping);
    const effTaxable = Math.max(0, round2(rawTotals.subtotal - effDiscount));
    let effTaxTotal = rawTotals.taxTotal;
    if (rawTotals.subtotal > 0) {
      const baseTaxable = Math.max(0, rawTotals.subtotal - rawTotals.discount);
      if (baseTaxable > 0 && effTaxable !== baseTaxable) effTaxTotal = round2(rawTotals.taxTotal * (effTaxable / baseTaxable));
    }
    const addedRatio = rawTotals.taxTotal ? (rawTotals.taxLines.filter((t:any)=>!t.included).reduce((s:number,t:any)=>s+t.amount,0) / (rawTotals.taxTotal||1)) : 0;
    const effAdded = round2(effTaxTotal * addedRatio);
    const effTotal = round2(effTaxable + effAdded + effShipping);
    const effTaxLines = rawTotals.taxLines.map((t:any)=> ({ ...t, amount: round2(t.amount * (effTaxTotal / (rawTotals.taxTotal||1) || 1)) }));
    return { ...rawTotals, globalDiscount: effGlobalDiscount, globalShipping: effGlobalShipping, discount: effDiscount, shipping: effShipping, taxTotal: effTaxTotal, taxLines: effTaxLines, total: effTotal } as any;
  })();
  const stats = {
    total: rows.length,
    amount: rows.reduce((s, r) => s + Number(r.total || 0), 0),
    pending: rows.filter((r) => r.status === 'pending' || r.status === 'sent' || r.status === 'processing').length,
  };

  const patchItem = (i: number, patch: Partial<CommerceItem>) => {
    if (!open) return;
    const items = (open.items || []).map((it, idx) => idx === i ? { ...it, ...patch } : it);
    setOpen({ ...open, items });
  };

  /** Génère le PDF (template HTML prédéfini) du document ouvert. */
  const printRow = async (row: Row) => {
    const cfg = await getConfig(locale);
    const company = {
      name: cfg.meta.companyName,
      tagline: cfg.meta.tagline,
      phone: cfg.meta.phone,
      email: cfg.meta.email,
      address: cfg.meta.address,
      logo: cfg.meta.logo,
    };
    /*
     * Le PDF doit afficher les mêmes montants que la fiche.
     *
     * La fiche n'affiche PAS les totaux stockés sur la ligne : elle les
     * recalcule à chaque rendu (`totals`, issu de `computeTotals` sur
     * `open.items`, taxes et coupons de la boutique inclus, avec les remises
     * et frais de livraison saisis à la main). `printRow` recevait la ligne
     * brute : dès qu'un document ne portait pas `taxLines` / `globalDiscount` /
     * `shippingFee` en base, le PDF n'avait rien à montrer alors que la fiche,
     * elle, affichait tout. On lui donne donc exactement ce que la fiche a
     * sous les yeux. (`row` est toujours `open` aux deux appels — la garde
     * évite de plaquer des totaux calculés pour un autre document.)
     */
    const printable = withTotals(row, row === open ? (totals as any) : null);
    const html = kind === 'quotes'
      ? quotePdfHtml(printable as Quote, company, locale)
      : orderPdfHtml(printable as Order, company, locale);
    const title = kind === 'quotes'
      ? (('reference' in row && row.reference) || t('quotePdfTitle', { id: row.id }))
      : (('code' in row && row.code) || t('orderPdfTitle', { id: row.id }));
    printHtml(title, html);
  };

  return (
    <div className="space-y-4">
      <div className="ad-card p-3 text-xs leading-relaxed" style={{ borderColor: 'color-mix(in srgb, var(--ad-accent) 25%, var(--ad-line))', background: 'color-mix(in srgb, var(--ad-accent) 4%, transparent)' }}>
        <strong>{kind === 'orders' ? t('howItWorksTitleOrder') : t('howItWorksTitleQuote')}</strong>{' '}
        {kind==='orders' ? (
          <>{t("howItWorksOrder")}</>
        ) : (
          <>{t("howItWorksQuote")}</>
        )}
      </div>
      <header className="flex flex-col md:flex-row md:items-end justify-between gap-3 ad-rise">
        <div>
          <div className="text-[11px] uppercase tracking-[0.22em] font-black" style={{ color: 'var(--ad-muted)' }}>{t("breadcrumb")}</div>
          <h1 className="text-3xl font-black tracking-tight">{title}</h1>
        </div>
        <div className="flex" style={{ border: '1px solid var(--ad-line)' }}>
          <button type="button" className={`ad-btn ad-btn-icon ${view === 'list' ? 'ad-btn-primary' : 'ad-btn-ghost'}`} onClick={() => setView('list')}><ListIcon className="w-4 h-4" /></button>
          <button type="button" className={`ad-btn ad-btn-icon ${view === 'cards' ? 'ad-btn-primary' : 'ad-btn-ghost'}`} onClick={() => setView('cards')}><LayoutGrid className="w-4 h-4" /></button>
        </div>
      </header>

      <div className="grid grid-cols-3 gap-3">
        {[[stats.total, title], [money(stats.amount), t('amount')], [stats.pending, t('inProgress')]].map(([v, l]) => (
          <div key={String(l)} className="ad-card p-4">
            <div className="text-2xl font-black tabular-nums">{v}</div>
            <div className="text-xs" style={{ color: 'var(--ad-muted)' }}>{l}</div>
          </div>
        ))}
      </div>

      <div className="ad-card p-3 space-y-3">
        <SearchField value={draft} onChange={setDraft} onSubmit={() => setQ(draft)} showSubmit placeholder={t('searchPlaceholder')} />
        <select className="ad-select sm:w-56" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">{t('allStatuses')}</option>
          {statuses.map((s) => <option key={s.value} value={s.value}>{translateStatus(s.value)}</option>)}
        </select>
      </div>

      {selected.size > 0 && (
        <div className="ad-card p-3 flex flex-wrap items-center gap-2" style={{ borderColor: 'var(--ad-accent)', background: 'color-mix(in srgb, var(--ad-accent) 8%, transparent)' }}>
          <span className="font-black text-sm">{t("batchSelected", {count: String(selected.size)})}</span>
          <select className="ad-select w-48" defaultValue="" onChange={e=>{ const v=e.target.value; if(v) { batchStatus(v); e.target.value=''; } }}>
            <option value="">{t("batchChangeStatus")}</option>
            {statuses.map(s=> <option key={s.value} value={s.value}>{translateStatus(s.value)}</option>)}
          </select>
          <button className="ad-btn ad-btn-danger" onClick={batchDelete}><Trash2 className="w-4 h-4"/> {t("batchDelete")}</button>
          <button className="ad-btn ad-btn-ghost" onClick={clearSelection}>{t("batchCancel")}</button>
          <span className="text-xs ml-auto" style={{color:'var(--ad-muted)'}}>{t("batchHint")}</span>
        </div>
      )}
      {view === 'list' ? (
        <div className="ad-card overflow-x-auto">
          <table className="ad-table">
            <thead><tr><th><input type="checkbox" checked={isAllSelected} onChange={e=>toggleAll(e.target.checked)} aria-label={t("selectAll")} /></th><th>{t('columnNumber')}</th><th>{t('columnClient')}</th><th>{t('columnDate')}</th><th>{t('columnTotalTTC')}</th><th>{t("payment")}</th><th>{t('columnInvoice')}</th><th>{t('columnStatus')}</th><th></th></tr></thead>
            <tbody>
              {shown.map((row) => (
                <tr key={row.id} style={selected.has(row.id) ? { background: 'color-mix(in srgb, var(--ad-accent) 6%, transparent)' } : undefined}>
                  <td><input type="checkbox" checked={selected.has(row.id)} onChange={()=>toggleSelect(row.id)} aria-label={t("selectItem", {id: String(row.id)})} /></td>
                  <td className="font-mono text-sm">{('reference' in row && row.reference) || ('code' in row && row.code) || `#${row.id}`}</td>
                  <td><div className="font-bold">{row.client}</div><div className="text-xs" style={{ color: 'var(--ad-muted)' }}>{row.email}</div></td>
                  <td><DateText value={row.date} dateOnly /></td>
                  <td className="font-black whitespace-nowrap">{money(Number(row.total))}</td>
                  <td><span className="ad-chip ad-chip-acc font-mono text-xs whitespace-nowrap">{translatePaymentType((row as any).payment)}</span></td>
                  <td>{'invoice' in row && row.invoice ? <span className="ad-chip ad-chip-ok">{row.invoice.number}</span> : <span style={{ color: 'var(--ad-muted)' }}>—</span>}</td>
                  <td><span className={`ad-chip ${row.status === 'delivered' || row.status === 'accepted' ? 'ad-chip-ok' : row.status === 'cancelled' || row.status === 'rejected' ? 'ad-chip-mute' : 'ad-chip-warn'}`}>{translateStatus(row.status)}</span></td>
                  <td className="text-right whitespace-nowrap">
                    <button className="ad-btn ad-btn-icon ad-btn-ghost" title={t("messageToClient")} onClick={() => setMessageTo(row)}><MessageSquareText className="w-4 h-4" /></button>
                    <button className="ad-btn ad-btn-ghost" onClick={() => { setConsult(true); setOpen(row); }}><Eye className="w-4 h-4" />{t("view")}</button>
                    <button className="ad-btn ad-btn-ghost" onClick={() => { setConsult(false); setOpen(row); }}>{t("edit")}</button>
                    <button className="ad-btn ad-btn-icon ad-btn-danger ml-1" title={t("delete")} onClick={() => persist(rows.filter((r) => r.id !== row.id))}><Trash2 className="w-4 h-4" /></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-3">
          {shown.map((row) => (
            <article key={row.id} className="ad-card p-4 space-y-2" style={selected.has(row.id) ? { borderColor: 'var(--ad-accent)', boxShadow: '0 0 0 1px var(--ad-accent)' } : undefined}>
              <div className="flex justify-between"><label className="flex items-center gap-1.5 font-mono text-xs"><input type="checkbox" checked={selected.has(row.id)} onChange={()=>toggleSelect(row.id)} />{('code' in row && (row as any).code) || `#${row.id}`}</label><span className="ad-chip ad-chip-acc">{translateStatus(row.status)}</span></div>
              <h3 className="font-black">{row.client}</h3>
              <div className="text-xs font-mono" style={{color:'var(--ad-muted)'}}>{translatePaymentType((row as any).payment)}</div>
              <div className="font-black" style={{ color: 'var(--ad-accent)' }}>{money(Number(row.total))}</div>
              <div className="flex gap-2">
                <button className="ad-btn ad-btn-ghost flex-1" onClick={() => { setConsult(true); setOpen(row); }}>{t("consult")}</button>
                <button className="ad-btn ad-btn-icon ad-btn-ghost" title={t("messageToClient")} onClick={() => setMessageTo(row)}><MessageSquareText className="w-4 h-4" /></button>
              </div>
            </article>
          ))}
        </div>
      )}

      <Drawer
        open={!!open}
        title={`${title} ${open ? (('reference' in open && open.reference) || ('code' in open && open.code) || `#${open.id}`) : ''}`}
        subtitle={open?.client}
        onClose={() => { setOpen(null); setHistoryOpen(false); }}
        width={860}
        footer={consult ? (
          <>
            <button className="ad-btn ad-btn-ghost" onClick={() => open && setMessageTo(open)}><MessageSquareText className="w-4 h-4" /> {t("message")}</button>
            <button className="ad-btn ad-btn-ghost" onClick={() => open && printRow(open)}><Printer className="w-4 h-4" /> {t("pdf")}</button>
            <button className="ad-btn ad-btn-ghost" onClick={() => setOpen(null)}>{t("close")}</button>
            <button className="ad-btn ad-btn-primary" onClick={() => setConsult(false)}>{t("edit")}</button>
          </>
        ) : (
          <>
            <button className="ad-btn ad-btn-ghost" onClick={() => open && setMessageTo(open)}><MessageSquareText className="w-4 h-4" /> {t("message")}</button>
            <button className="ad-btn ad-btn-ghost" onClick={() => open && printRow(open)}><Printer className="w-4 h-4" /> {t("pdf")}</button>
            {kind === 'quotes' && (
              <button className="ad-btn ad-btn-ghost" onClick={() => open && setRespondTo(open)}><Reply className="w-4 h-4" /> {t("replyToQuote")}</button>
            )}
            <button className="ad-btn ad-btn-ghost" onClick={() => setOpen(null)}>{t("cancel")}</button>
            <button className="ad-btn ad-btn-primary" onClick={() => open && saveOpen(open)}>{t("save")}</button>
          </>
        )}
      >
        {open && totals && (
          <>
            <div className="flex flex-wrap gap-1">
              {statuses.map((s, i) => (
                <button key={s.value} type="button" disabled={consult} className={`ad-btn ${open.status === s.value ? 'ad-btn-primary' : 'ad-btn-ghost'}`} onClick={() => setStatusOf(open.id, s.value)}>
                  {i + 1}. {translateStatus(s.value)}
                </button>
              ))}
            </div>
            {!consult && (
              <label className="block space-y-1.5">
                <span className="field-label">{t("stepComment")}</span>
                <input className="ad-input" placeholder={t('notePlaceholder')} value={note} onChange={(e) => setNote(e.target.value)} />
              </label>
            )}

            <div className="grid grid-cols-2 gap-3 text-sm">
              <div><span style={{ color: 'var(--ad-muted)' }}>{t('columnClient')}</span><div className="font-bold">{open.client}</div></div>
              <div>
                <span style={{ color: 'var(--ad-muted)' }}>{t("clientSheet")}</span>
                <div><Link className="underline" href={`/${locale}/admin/clients`}>{open.email}</Link></div>
              </div>
              <div><span style={{ color: 'var(--ad-muted)' }}>{t("phone")}</span><div>{open.phone || '—'}</div></div>
              <div><span style={{ color: 'var(--ad-muted)' }}>{t("company")}</span><div>{open.company || '—'}</div></div>
              <div><span style={{ color: 'var(--ad-muted)' }}>{t("date")}</span><div className="font-bold"><DateText value={open.date} dateOnly /></div></div>
              <div><span style={{ color: 'var(--ad-muted)' }}>{t("payment")}</span>
                {consult ? <div className="font-bold">{translatePaymentType((open as any).payment)}</div> : (
                  <select className="ad-select mt-1 w-full" value={(open as any).payment || 'pending'} onChange={(e)=>{ const v=e.target.value; const next={...open, payment:v} as any; setOpen(next); try{ const all=loadOrders(); const upd=all.map((o:any)=> String(o.id)===String(open.id) ? {...o, payment:v} : o); saveOrders(upd); }catch{} try{ const ctxRaw=localStorage.getItem('sari_orders_ctx'); if(ctxRaw){ const ctx=JSON.parse(ctxRaw); const updCtx=ctx.map((o:any)=> String(o.id)===String(open.id) ? {...o, payment:v} : o); localStorage.setItem('sari_orders_ctx', JSON.stringify(updCtx)); window.dispatchEvent(new Event('sari_orders_ctx_changed')); } }catch{} persist(rows.map(r=> String(r.id)===String(open.id) ? {...r, payment:v} as any : r)); showToast(t("paymentUpdated"),'success'); }}>
                    <option value="pending">{t("paymentPending")}</option>
                    <option value="cib">{t("paymentCib")}</option>
                    <option value="card-intl">{t("paymentIntl")}</option>
                    <option value="transfer">{t("paymentTransfer")}</option>
                    <option value="paypal">{t("paymentPaypal")}</option>
                    <option value="check">{t("paymentCheck")}</option>
                    <option value="cod">{t("paymentCod")}</option>
                    <option value="other">{t("paymentOther")}</option>
                  </select>
                )}</div>
              <div className="col-span-2"><span style={{ color: 'var(--ad-muted)' }}>{t("address")}</span><div>{open.address || '—'}</div></div>
              <div className="col-span-2">
                <span style={{ color: 'var(--ad-muted)' }}>{t("countryIp")}</span>
                <div><GeoBadge ip={open.ip} /></div>
              </div>
            </div>

            {kind === 'quotes' && (
              <div className="ad-card p-3 space-y-1 text-sm" style={{ borderColor: 'color-mix(in srgb, var(--ad-accent) 35%, var(--ad-line))' }}>
                <div className="font-black flex items-center gap-2" style={{ color: 'var(--ad-accent)' }}>{t("quoteConversion")}</div>
                {linkedOrder ? (
                  <div>
                    {t("linkedOrder")}{' '}
                    <button className="underline font-bold" onClick={() => { setOpen(null); window.location.href = `/${locale}/admin/orders`; }}>
                      #{linkedOrder.id} · {translateOrderStatus(linkedOrder.status)} · {money(Number(linkedOrder.total))}
                    </button>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <div style={{ color: 'var(--ad-muted)' }}>{t("noLinkedOrder")}</div>
                    {!consult && open.status === 'accepted' && (
                      <button className="ad-btn ad-btn-ghost" onClick={() => {
                        const created = convertToOrder(open);
                        const next = rows.map((r) => r.id === open.id ? {
                          ...r,
                          orderId: created.id,
                          status: 'transformed' as never,
                          history: [...(r.history || []), { status: 'transformed', at: new Date().toISOString(), note: t('transformedNote', { id: created.id }) }],
                        } as Row : r);
                        persist(next);
                        const updated = next.find((r) => r.id === open.id);
                        if (updated) setOpen(updated);
                        showToast(t('orderCreated', { id: created.id }), 'success');
                      }}>{t("convertToOrder")}</button>
                    )}
                  </div>
                )}
              </div>
            )}

            {linkedQuote && (
              <div className="ad-origin">{t("originQuote")} <button className="underline font-bold" onClick={() => { window.location.href = `/${locale}/admin/quotes`; }}>#{linkedQuote.id} · {translateQuoteStatus(linkedQuote.status)} · {money(linkedQuote.total)}</button></div>
            )}

            {kind === 'orders' && (
              <div className="ad-card p-3 space-y-2 text-sm" style={{ borderColor: 'color-mix(in srgb, var(--ad-accent) 35%, var(--ad-line))' }}>
                <div className="font-black flex items-center gap-2" style={{ color: 'var(--ad-accent)' }}>
                  <FileCheck2 className="w-4 h-4" /> {t("invoicing")}
                </div>
                {'invoice' in open && open.invoice ? (
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="ad-chip ad-chip-ok">{open.invoice.number}</span>
                      <span style={{ color: 'var(--ad-muted)' }}>· {open.invoice.source === 'api' ? t('invoiceSourceApi') : t('invoiceSourceManual')}</span>
                    </div>
                    {open.invoice.url && (
                      <a className="underline inline-flex items-center gap-1" href={open.invoice.url} target="_blank" rel="noopener noreferrer">
                        <Link2 className="w-3.5 h-3.5" /> {open.invoice.fileName || t('viewInvoice')}
                      </a>
                    )}
                    {!consult && (
                      <div className="flex gap-2 pt-1">
                        <button className="ad-btn ad-btn-ghost" onClick={linkInvoiceFromErp} disabled={invoiceBusy}>
                          <Link2 className="w-4 h-4" /> {invoiceBusy ? '…' : t('relinkViaErp')}
                        </button>
                        <label className="ad-btn ad-btn-ghost cursor-pointer">
                          <Upload className="w-4 h-4" /> {t('replaceUpload')}
                          <input type="file" className="hidden" onChange={(e) => e.target.files?.[0]?.name && linkManualInvoice(e.target.files[0].name)} />
                        </label>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="space-y-2">
                    {isOrderPaid(open as Order) ? (
                      <div className="flex flex-wrap gap-2">
                        <button className="ad-btn ad-btn-primary" onClick={linkInvoiceFromErp} disabled={invoiceBusy}>
                          <Link2 className="w-4 h-4" /> {invoiceBusy ? t('fetchingErp') : t('linkAutoErp')}
                        </button>
                        <label className="ad-btn ad-btn-ghost cursor-pointer">
                          <Upload className="w-4 h-4" /> {t('uploadSalesInvoice')}
                          <input type="file" className="hidden" onChange={(e) => e.target.files?.[0]?.name && linkManualInvoice(e.target.files[0].name)} />
                        </label>
                      </div>
                    ) : (
                      <div style={{ color: 'var(--ad-muted)' }}>
                        {t('invoiceLinkRequirement')}
                        {!consult && (
                          <label className="ml-2 inline-flex items-center gap-1 cursor-pointer">
                            <input type="checkbox" checked={Boolean((open as Order).paid)} onChange={(e) => { const v = e.target.checked; persist(rows.map((r) => r.id === open.id ? ({ ...r, paid: v } as Row) : r)); setOpen({ ...open, paid: v } as Row); }} />
                            {t("markAsPaid")}
                          </label>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            <button type="button" className="ad-btn ad-btn-ghost" onClick={() => setHistoryOpen((v) => !v)}>
              <History className="w-4 h-4" /> {t("otherOrders", {title: title.toLowerCase(), count: String(related.length)})}
            </button>
            {historyOpen && (
              <ul className="text-sm space-y-1 ad-card p-3">
                {related.length === 0 && <li style={{ color: 'var(--ad-muted)' }}>{t("noOtherDocs")}</li>}
                {related.map((r) => (
                  <li key={r.id} className="flex justify-between">
                    <button className="underline" onClick={() => setOpen(r)}>#{r.id} · <DateText value={r.date} dateOnly /> · {translateStatus(r.status)}</button>
                    <strong>{money(Number(r.total))}</strong>
                  </li>
                ))}
              </ul>
            )}

            <h3 className="ad-section-title">{t("linesTitle")}</h3>
            {!consult && (
              <p className="text-xs" style={{ color: 'var(--ad-muted)' }}>
                {t("linesHint")}
              </p>
            )}
            <div className="space-y-3">
              {(open.items || []).map((it: any, i: number) => (
                <div key={i} className="ad-card p-3 space-y-2 text-sm border" style={{borderColor:'var(--ad-line)'}}>
                  <div className="grid grid-cols-12 gap-2 md:gap-3 items-end">
                    <div className="col-span-12 sm:col-span-6 md:col-span-3">
                      <label className="block">
                        <span className="field-label">{t("article")} <span className="text-red-500">*</span></span>
                        {consult ? <div className="font-bold pt-1.5 truncate">{it.name || '—'}</div> : <input className="ad-input w-full min-w-0 truncate" placeholder={t('itemNamePlaceholder')} value={it.name} onChange={(e) => patchItem(i, { name: e.target.value.slice(0, 80) })} required maxLength={80} aria-invalid={!it.name || String(it.name).trim().length < 2} title={!it.name ? t('itemNameRequiredTitle') : ''} />}
                      </label>
                    </div>
                    <div className="col-span-4 sm:col-span-3 md:col-span-2">
                      <label className="block">
                        <span className="field-label">{t("qty")} <span className="text-red-500">*</span></span>
                        {consult ? <div className="pt-1.5 text-center font-bold">× {it.quantity}</div> : <input className="ad-input w-full text-center tabular-nums font-semibold" type="number" inputMode="numeric" step="1" min={1} max={9999} value={it.quantity} onChange={(e) => { let v = Math.floor(Number(e.target.value) || 0); v = Math.max(1, Math.min(9999, v)); patchItem(i, { quantity: v }); }} onBlur={(e)=>{ let v=Math.floor(Number((e.target as HTMLInputElement).value)||1); if(v<1) patchItem(i,{quantity:1}); }} title={t("qtyTitle")} aria-invalid={Number(it.quantity) < 1} />}
                      </label>
                    </div>
                    <div className="col-span-8 sm:col-span-3 md:col-span-2">
                      <label className="block">
                        <span className="field-label">{t("unitPriceHt")} <span className="text-red-500">*</span></span>
                        {consult ? <div className="pt-1.5 font-mono text-right">{Number(it.price).toLocaleString('fr-FR', {minimumFractionDigits:2, maximumFractionDigits:2})}</div> : <input className="ad-input w-full text-right tabular-nums font-mono" type="number" inputMode="decimal" step="0.01" min={0} max={10000000} value={it.price} onChange={(e) => { let v = Number(e.target.value); if (isNaN(v)) v = 0; v = Math.max(0, Math.min(10000000, Math.round(v*100)/100)); patchItem(i, { price: v }); }} title={t("unitPriceTitle")} aria-invalid={Number(it.price) < 0} />}
                      </label>
                    </div>
                    <div className="col-span-8 sm:col-span-8 md:col-span-3">
                      <label className="block">
                        <span className="field-label">{t("discount")}</span>
                        {consult ? <div className="pt-1.5 font-mono">-{Number(it.discountValue ?? it.discount ?? 0).toLocaleString('fr-FR', {minimumFractionDigits:2, maximumFractionDigits:2})}{it.discountType==='fixed'?' DA':'%'}</div> : (
                          <div className="flex gap-1.5 items-stretch">
                            <input className="ad-input flex-1 min-w-[84px] max-w-[140px] text-right tabular-nums font-mono" type="number" inputMode="decimal" step="0.01" min={0} max={it.discountType==='percent'?100: Number(it.price)*Number(it.quantity)} placeholder="0.00" value={it.discountValue ?? it.discount ?? 0} onChange={(e) => { let v = Number(e.target.value); if (isNaN(v)) v = 0; const cap = it.discountType==='percent'?100: Math.max(0, Number(it.price)*Number(it.quantity)); v = Math.max(0, Math.min(cap, Math.round(v*100)/100)); patchItem(i, { discountValue: v, discount: v }); }} title={it.discountType==='percent' ? t("discountPercentTitle") : t("discountFixedTitle")} />
                            <select className="ad-select w-10 flex-shrink-0 text-center !px-0 !py-0 text-xs font-bold" style={{ paddingRight: '1.1rem', minWidth: '40px' }} value={it.discountType||'percent'} onChange={e=>patchItem(i,{discountType:e.target.value as any})} title={t("discountTypeTitle")}>
                              <option value="percent">%</option>
                              <option value="fixed">DA</option>
                            </select>
                          </div>
                        )}
                      </label>
                    </div>
                    <div className="col-span-4 sm:col-span-4 md:col-span-2 font-black text-right flex items-center justify-end self-end h-[2.75rem] pb-1 whitespace-nowrap tabular-nums bg-gray-50 dark:bg-[#1e1e1e] border border-gray-200 dark:border-gray-700 rounded px-2 ml-1" style={{ minWidth: '92px' }} title={t("lineTotalHtTitle")}>{((Number(it.quantity) * Number(it.price)) - (it.discountType==='fixed' ? (Number(it.discountValue||it.discount||0)*Number(it.quantity)) : (Number(it.quantity) * Number(it.price) * (Number(it.discountValue||it.discount||0)/100)))).toLocaleString('fr-FR', {minimumFractionDigits:2, maximumFractionDigits:2})}</div>
                  </div>
                  <div className="grid grid-cols-12 gap-2 md:gap-3 items-end">
                    <div className="col-span-6 sm:col-span-3 md:col-span-3">
                      <label className="block">
                        <span className="field-label">{t("vatRate")}</span>
                        {consult ? <div className="pt-1 text-xs font-mono">{it.vatRate ?? it.taxRate ?? '—'}{it.vatIncluded?` (${t("vatInclShort")})`:''}</div> : (
                          <div className="flex gap-1 items-center">
                            <input className="ad-input flex-1 min-w-0 text-right tabular-nums" type="number" inputMode="decimal" step="0.01" min={0} max={100} placeholder="19.00" value={it.vatRate ?? it.taxRate ?? ''} onChange={e=>{ const raw=e.target.value; if(raw===''){ patchItem(i,{vatRate:undefined, taxRate:undefined}); return;} let v=Number(raw); if(isNaN(v)) return; v=Math.max(0, Math.min(100, Math.round(v*100)/100)); patchItem(i,{vatRate:v, taxRate:v});}} title={t("vatTitle")} aria-invalid={it.vatRate!==undefined && (Number(it.vatRate)<0 || Number(it.vatRate)>100)} />
                            <label className="flex items-center gap-1 text-xs whitespace-nowrap shrink-0"><input type="checkbox" checked={!!it.vatIncluded} onChange={e=>patchItem(i,{vatIncluded:e.target.checked})}/>{t("vatInclShort")}</label>
                          </div>
                        )}
                      </label>
                    </div>
                    <div className="col-span-6 sm:col-span-5 md:col-span-4">
                      <label className="block">
                        <span className="field-label">{t("itemShipping")}</span>
                        {consult ? <div className="pt-1 text-xs font-mono">{it.shippingFee?`${Number(it.shippingFee).toLocaleString('fr-FR',{minimumFractionDigits:2, maximumFractionDigits:2})} DA ${it.shippingType==='per_qty'?t('shippingPerQtyShort'):it.shippingType==='free'?t('shippingFreeShort'):t('shippingFixedShort')}`:'—'}</div> : (
                          <div className="flex gap-1 items-stretch">
                            <input className="ad-input flex-1 min-w-[56px] text-right tabular-nums" type="number" inputMode="decimal" step="0.01" min={0} max={100000} placeholder="0.00" value={it.shippingFee ?? 0} onChange={e=>{ let v=Number(e.target.value); if(isNaN(v)) v=0; v=Math.max(0, Math.min(100000, Math.round(v*100)/100)); patchItem(i,{shippingFee:v});}} title={t("shippingTitle")} />
                            <select className="ad-select w-20 flex-shrink-0 text-center text-xs !px-1" value={it.shippingType||'fixed'} onChange={e=>patchItem(i,{shippingType:e.target.value as any})} title={t("shippingModeTitle")}>
                              <option value="fixed">{t("shippingFixedShort")}</option>
                              <option value="per_qty">{t("shippingPerQtyShort")}</option>
                              <option value="free">{t("shippingFreeShort")}</option>
                            </select>
                          </div>
                        )}
                      </label>
                    </div>
                    <div className="col-span-10 sm:col-span-3 md:col-span-4">
                      <label className="block">
                        <span className="field-label">{t("zonesEmptyAll")}</span>
                        {consult ? <div className="pt-1 text-xs font-mono truncate">{(it.zones||[]).join(', ') || '—'}</div> : <input className="ad-input w-full min-w-0 font-mono text-xs truncate" placeholder="DZ-16,DZ-31" value={(it.zones||[]).join(',')} onChange={e=>patchItem(i,{zones:e.target.value.split(',').map((s:string)=>s.trim()).filter(Boolean).slice(0,10).map(s=>s.slice(0,12))})} pattern="^[A-Z0-9-, ]*$" title={t("zonesPatternTitle")} maxLength={80} />}
                      </label>
                    </div>
                    {!consult && <button className="ad-btn ad-btn-icon ad-btn-danger col-span-2 sm:col-span-1 md:col-span-1 self-end" onClick={() => setOpen({ ...open, items: (open.items || []).filter((_, j) => j !== i) })} title={t("deleteLine")} aria-label={t("deleteLine")}><Trash2 className="w-4 h-4" /></button>}
                  </div>
                </div>
              ))}
              {!consult && (
                <button className="ad-btn ad-btn-ghost" onClick={() => setOpen({ ...open, items: [...(open.items || []), { id: Date.now(), name: '', quantity: 1, price: 0 } as any] })}>
                  <Plus className="w-4 h-4" /> {t("addLine")}
                </button>
              )}
            </div>

            {!consult && (
              <div className="grid md:grid-cols-2 gap-3">
                <label className="block space-y-1.5">
                  <span className="field-label">{t("promoCodeLabel")}</span>
                  <input className="ad-input w-full min-w-0 font-mono uppercase tracking-wider" placeholder="SARI10" value={(open as any).coupon || open.coupon || ''} onChange={(e) => setOpen({ ...open, coupon: e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g,'').slice(0,20) } as any)} maxLength={20} pattern="^[A-Z0-9_-]*$" title={t("couponTitle")} />
                </label>
                <label className="block space-y-1.5">
                  <span className="field-label">{t("deliveryZone")}</span>
                  <select className="ad-select w-full min-w-0" value={(open as any).deliveryZone || (open as any).zone || ''} onChange={e=>setOpen({ ...open, deliveryZone: e.target.value, zone: e.target.value } as any)}>
                    <option value="">{t("selectPlaceholder")}</option>
                    {(shopConfig?.saleZones || []).map(z=> <option key={z.code} value={z.code}>{z.label} {z.code}{!z.active?` ${t("zoneUnavailable")}`:''}</option>)}
                  </select>
                </label>
              </div>
            )}
            {consult && (
              <div className="grid grid-cols-2 gap-3 text-sm">
                <div><span style={{color:'var(--ad-muted)'}}>{t("zoneLabel")}</span><div className="font-bold">{(open as any).deliveryZone || (open as any).zone || '—'} {(shopConfig && ((open as any).deliveryZone||(open as any).zone)) ? `· ${formatZoneLabel((open as any).deliveryZone||(open as any).zone)}` : ''}</div></div>
                <div><span style={{color:'var(--ad-muted)'}}>{t("coupon")}</span><div className="font-mono">{(open as any).coupon || '—'}</div></div>
              </div>
            )}

            {!consult && (
              <div className="space-y-3 border p-3 rounded-lg" style={{borderColor:'var(--ad-line)'}}>
                <div className="font-bold text-sm flex items-center gap-2">{t("feesAndDiscountsTitle")}</div>
                <div className="grid md:grid-cols-2 gap-3">
                  <label className="block space-y-1.5">
                    <span className="field-label">{t("globalShippingFee")}</span>
                    <input className="ad-input w-full min-w-0 text-right tabular-nums" type="number" inputMode="decimal" step="0.01" min={0} max={100000} value={(open as any).shippingFee ?? ''} placeholder={t("globalShippingPlaceholder")} onChange={e=>{ const raw=e.target.value; if(raw===''){ setOpen({ ...open, shippingFee: undefined } as any); return;} let v=Number(raw); if(isNaN(v)) return; v=Math.max(0, Math.min(100000, Math.round(v*100)/100)); setOpen({ ...open, shippingFee: v } as any);}} title={t("globalShippingTitle")} />
                  </label>
                  <label className="block space-y-1.5">
                    <span className="field-label">{t("globalDiscount")}</span>
                    <input className="ad-input w-full min-w-0 text-right tabular-nums" type="number" inputMode="decimal" step="0.01" min={0} max={1000000} value={(open as any).globalDiscount ?? ''} placeholder="0.00" onChange={e=>{ const raw=e.target.value; if(raw===''){ setOpen({ ...open, globalDiscount: undefined } as any); return;} let v=Number(raw); if(isNaN(v)) return; v=Math.max(0, Math.min(1000000, Math.round(v*100)/100)); setOpen({ ...open, globalDiscount: v } as any);}} title={t("globalDiscountTitle")} />
                  </label>
                </div>
                <p className="text-xs" style={{color:'var(--ad-muted)'}}>{t("feesHint")}</p>
                <label className="block space-y-1.5">
                  <span className="field-label">{t("deliveryAddress")}</span>
                  <input className="ad-input w-full min-w-0" placeholder={t("deliveryAddressPlaceholder")} value={(open as any).deliveryAddress || (open as any).address || ''} onChange={e=>setOpen({...open, deliveryAddress:e.target.value.slice(0,120), address:e.target.value.slice(0,120)} as any)} maxLength={120} title={t("addressTitle")} />
                </label>
                <div className="grid md:grid-cols-2 gap-3">
                  <label className="block space-y-1.5">
                    <span className="field-label">{t("clientNotes")}</span>
                    <textarea className="ad-textarea" rows={2} placeholder={t("clientNotesPlaceholder")} value={(open as any).notes || ''} onChange={e=>setOpen({...open, notes:e.target.value} as any)} />
                  </label>
                  <label className="block space-y-1.5">
                    <span className="field-label">{t("adminNotes")}</span>
                    <textarea className="ad-textarea" rows={2} placeholder={t("adminNotesPlaceholder")} value={(open as any).adminNotes || ''} onChange={e=>setOpen({...open, adminNotes:e.target.value} as any)} />
                  </label>
                </div>
                {kind === 'orders' && (
                  /*
                   * Expédition & règlement.
                   *
                   * Ces champs existaient dans les gabarits de mail
                   * (`suivi_colis`, `transporteur`, `date_livraison`) mais
                   * nulle part dans la fiche : les messages partaient donc avec
                   * des variables vides. Les dates se règlent aussi toutes
                   * seules au changement d'étape — ce bloc sert à corriger ou
                   * compléter après coup.
                   */
                  <div className="grid md:grid-cols-2 gap-3">
                    <label className="block space-y-1.5">
                      <span className="field-label">{t("trackingNumber")}</span>
                      <input className="ad-input w-full min-w-0" maxLength={80} placeholder={t("trackingPlaceholder")} value={(open as any).trackingNumber || ''} onChange={e=>setOpen({...open, trackingNumber:e.target.value.slice(0,80)} as any)} />
                    </label>
                    <label className="block space-y-1.5">
                      <span className="field-label">{t("carrier")}</span>
                      <input className="ad-input w-full min-w-0" maxLength={80} placeholder={t("carrierPlaceholder")} value={(open as any).carrier || ''} onChange={e=>setOpen({...open, carrier:e.target.value.slice(0,80)} as any)} />
                    </label>
                    <label className="block space-y-1.5">
                      <span className="field-label">{t("paidAt")}</span>
                      <input type="date" className="ad-input w-full min-w-0" value={inputDate((open as any).paidAt)} onChange={e=>setOpen({...open, paidAt:fromInputDate(e.target.value)} as any)} />
                    </label>
                    <label className="block space-y-1.5">
                      <span className="field-label">{t("shippedAt")}</span>
                      <input type="date" className="ad-input w-full min-w-0" value={inputDate((open as any).shippedAt)} onChange={e=>setOpen({...open, shippedAt:fromInputDate(e.target.value)} as any)} />
                    </label>
                    <label className="block space-y-1.5">
                      <span className="field-label">{t("deliveredAt")}</span>
                      <input type="date" className="ad-input w-full min-w-0" value={inputDate((open as any).deliveredAt)} onChange={e=>setOpen({...open, deliveredAt:fromInputDate(e.target.value)} as any)} />
                    </label>
                  </div>
                )}
                {shopConfig?.saleConditions && <div className="text-xs bg-amber-50 dark:bg-amber-900/20 border border-amber-200 p-2 rounded">{t("termsShort")} {shopConfig.saleConditions.slice(0,300)}{shopConfig.saleConditions.length>300?'…':''}</div>}
              </div>
            )}

            <div className="ad-card p-4 space-y-1 text-sm">
              {((open as any).globalDiscount !== undefined && (open as any).globalDiscount !== '' && (open as any).globalDiscount !== null) || ((open as any).shippingFee !== undefined && (open as any).shippingFee !== '' && (open as any).shippingFee !== null) ? <div className="text-xs px-2 py-1 rounded bg-amber-50 dark:bg-amber-900/20 border border-amber-200 text-amber-700">{t("manualValue")}</div> : null}
              <div className="flex justify-between"><span>{t("subtotalHT")}</span><strong>{money(totals.subtotal)}</strong></div>
              {totals.productDiscount>0 && <div className="flex justify-between" style={{color:'var(--ad-muted)'}}><span>{t("productDiscounts")}</span><strong>- {money(totals.productDiscount)}</strong></div>}
              {totals.globalDiscount>0 && <div className="flex justify-between" style={{color:'var(--ad-muted)'}}><span>{t("globalDiscountLabel")}{(open as any).globalDiscount!==undefined && (open as any).globalDiscount!=='' ? ` ${t("manual")}` : ''}</span><strong>- {money(totals.globalDiscount)}</strong></div>}
              {totals.couponDiscount>0 && <div className="flex justify-between" style={{color:'var(--ad-muted)'}}><span>{t("couponLabel")} {(open as any).coupon}</span><strong>- {money(totals.couponDiscount)}</strong></div>}
              {totals.discount>0 && totals.productDiscount===0 && totals.globalDiscount===0 && totals.couponDiscount===0 && <div className="flex justify-between"><span>{t("discountLabel")}</span><strong>- {money(totals.discount)}</strong></div>}
              {totals.productShipping>0 && <div className="flex justify-between"><span>{t("productShipping")}</span><strong>{money(totals.productShipping)}</strong></div>}
              {totals.globalShipping>0 && <div className="flex justify-between"><span>{t("zoneShipping", {zone: formatZoneLabel((open as any).deliveryZone || (open as any).zone || '')})}</span><strong>{money(totals.globalShipping)}</strong></div>}
              {totals.shipping>0 && <div className="flex justify-between"><span>{t("totalShipping")}</span><strong>{money(totals.shipping)}</strong></div>}
              {totals.shipping===0 && <div className="flex justify-between text-green-600"><span>{t("shipping")}</span><strong>{t("freeShipping")}</strong></div>}
              {totals.taxLines.map((t:any) => (
                <div key={t.id} className="flex justify-between" style={{ color: 'var(--ad-muted)' }}>
                  <span>{t.name} {t.included ? t("included") : ''} {t.mode === 'percent' ? `${t.rate}%` : ''}</span>
                  <span>{money(t.amount)}</span>
                </div>
              ))}
              <div className="flex justify-between"><span>{t("totalTaxes")}</span><strong>{money(totals.taxTotal)}</strong></div>
              <div className="flex justify-between text-base pt-2" style={{ borderTop: '1px solid var(--ad-line)' }}>
                <span className="font-black">{t('totalTTC')}</span>
                <span className="font-black" style={{ color: 'var(--ad-accent)' }}>{money(totals.total)}</span>
              </div>
              <p className="text-[11px]" style={{color:'var(--ad-muted)'}}>{t("calculation")}</p>
            </div>
          </>
        )}
      </Drawer>

      {messageTo && (
        <MessageComposer
          email={messageTo.email}
          name={messageTo.client}
          type="client"
          subject={
            kind === 'quotes'
              ? t('quoteEmailSubject', { ref: ('reference' in messageTo && messageTo.reference) || `#${messageTo.id}` })
              : t('orderEmailSubject', { ref: ('code' in messageTo && messageTo.code) || `#${messageTo.id}` })
          }
          context={
            kind === 'quotes'
              ? { kind: 'quote', id: messageTo.id, ref: ('reference' in messageTo && messageTo.reference) || undefined }
              : { kind: 'order', id: messageTo.id }
          }
          onClose={() => setMessageTo(null)}
        />
      )}

      {respondTo && (
        <QuoteResponseComposer
          quote={respondTo as Quote}
          onClose={() => setRespondTo(null)}
          onSave={(response) => {
            const next = rows.map((r) => (r.id === respondTo.id ? ({
              ...r,
              response,
              status: 'replied',
              history: [...(r.history || []), { status: 'replied', at: new Date().toISOString(), note: t('quoteRepliedNote') }],
            } as Row) : r));
            persist(next);
            const updated = next.find((r) => r.id === respondTo.id);
            if (updated) setOpen(updated);
            setRespondTo(null);
            showToast(t('quoteResponseSent'), 'success');
          }}
        />
      )}
    </div>
  );
}
