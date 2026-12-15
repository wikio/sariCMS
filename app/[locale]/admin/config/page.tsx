// app/admin/config/page.tsx
'use client';

import { useState, useEffect } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Settings, Phone, Share2, BarChart, Code, Download, Save, FolderOpen, Trash2 } from 'lucide-react';
import AdminLayout from '@/components/admin/AdminLayout';
import { useToast } from '@/components/admin/Toast';
import { findContactRow, fromRow, saveSiteContact, type SiteContact } from '@/lib/site-contact';
import GedPicker from '@/components/admin/GedPicker';

export default function AdminConfigPage() {
  const locale = useLocale();
  const t = useTranslations('admin');
  const tc = useTranslations('admin.configEditor');
  const { showToast } = useToast();

  const [configData, setConfigData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('general');
  const [gedTarget, setGedTarget] = useState<'headerLogo' | 'footerLogo' | null>(null);

  useEffect(() => {
    loadConfig();
  }, [locale]);

  const DEFAULTS: SiteContact = {
    meta: {
      companyName: 'SARI Système', tagline: 'Équipements Médicaux', logo: '/logo.png', headerLogo: '/logo.png', footerLogo: '/logo.png', footerLogoWidth: 0, footerLogoHeight: 48, footerLogoEffect: 'white',
      description: "Distribution d'équipements médicaux depuis plus de 20 ans", phone: '+213 21 23 45 67', email: 'contact@sari-systeme.dz', address: 'Alger, Algérie', hours: '',
      social: { facebook: 'https://facebook.com/sarisysteme', linkedin: 'https://linkedin.com/company/sari-systeme', twitter: 'https://twitter.com/sarisysteme', youtube: 'https://youtube.com/sarisysteme' },
    },
    stats: { clients: '500', experience: '20', support: '24/7', satisfaction: '98' },
  };

  /*
   * La fiche `contact_info` de la locale fait autorité : c'est elle que le rendu
   * serveur de l'en-tête et du pied de page applique, donc ce que voit un visiteur.
   *
   * L'écran lisait jusqu'ici `sari_config_<locale>` — le cache du poste — et
   * n'écrivait que là : une configuration saisie ici ne changeait jamais la vitrine
   * d'autrui. Le cache local ne sert plus que de rattrapage, pour qu'une base encore
   * vierge reçoive la saisie antérieure au lieu de l'écraser sous des valeurs par
   * défaut.
   */
  const loadConfig = async () => {
    setLoading(true);
    const stored = (() => {
      try {
        const raw = localStorage.getItem(`sari_config_${locale}`);
        return raw ? (JSON.parse(raw) as Partial<SiteContact>) : null;
      } catch {
        return null; // un cache illisible ne doit pas empêcher la fiche de s'afficher
      }
    })();
    const withDefaults = (part: Partial<SiteContact> | null): SiteContact => {
      const meta = { ...DEFAULTS.meta, ...((part && part.meta) || {}) };
      if (part?.meta?.headerLogo === undefined) meta.headerLogo = part?.meta?.logo || meta.headerLogo;
      if (part?.meta?.footerLogo === undefined) meta.footerLogo = part?.meta?.logo || meta.footerLogo;
      return { meta, stats: { ...DEFAULTS.stats, ...((part && part.stats) || {}) }, extras: part?.extras };
    };
    try {
      const row = await findContactRow(locale);
      if (row) {
        setConfigData(fromRow(row));
      } else if (stored) {
        const seeded = withDefaults(stored);
        setConfigData(seeded);
        // Premier contact de cette locale avec la base : on y monte ce que le poste
        // portait, sinon la fiche resterait absente pour les visiteurs.
        await saveSiteContact(locale, seeded).catch(() => undefined);
      } else {
        setConfigData(DEFAULTS);
      }
    } catch {
      // Le réseau a manqué : afficher la copie locale plutôt qu'un formulaire vide,
      // car un enregistrement sur vide effacerait la fiche en base.
      showToast(tc('loadError'), 'warning');
      setConfigData(withDefaults(stored));
    } finally {
      setLoading(false);
    }
  };

  const handleFieldChange = (section: string, field: string, value: any) => {
    setConfigData((prev: any) => ({
      ...prev,
      [section]: { ...(prev[section] || {}), [field]: value }
    }));
  };

  const handleSocialChange = (platform: string, value: string) => {
    setConfigData((prev: any) => ({
      ...prev,
      meta: {
        ...(prev.meta || {}),
        social: { ...((prev.meta || {}).social || {}), [platform]: value }
      }
    }));
  };

  const handleStatsChange = (field: string, value: string) => {
    setConfigData((prev: any) => ({
      ...prev,
      stats: { ...(prev.stats || {}), [field]: value }
    }));
  };

  const renderLogoField = (field: 'headerLogo' | 'footerLogo') => {
    const value = String(configData?.meta?.[field] ?? '');
    return (
      <div className="space-y-2">
        <label className="block text-sm font-bold text-sari-dark dark:text-white">{tc(field)}</label>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setGedTarget(field)} className="px-3 py-2 rounded-lg border border-gray-300 dark:border-gray-700 text-sm inline-flex items-center gap-2 hover:border-sari-blue">
            <FolderOpen className="w-4 h-4" /> {tc('chooseFromGed')}
          </button>
          {value ? <button type="button" onClick={() => handleFieldChange('meta', field, '')} className="px-3 py-2 rounded-lg border border-gray-300 dark:border-gray-700 text-sm inline-flex items-center gap-2 text-red-600"><Trash2 className="w-4 h-4" /> {tc('removeLogo')}</button> : null}
        </div>
        {value ? <img src={value} alt={tc(field)} className="max-h-24 max-w-full rounded border border-gray-200 bg-white p-2 object-contain" /> : <p className="text-xs text-gray-500">{tc('noLogo')}</p>}
        <input type="url" maxLength={500} value={value} onChange={(e) => handleFieldChange('meta', field, e.target.value)} placeholder="https://…" className="w-full px-4 py-2 border border-gray-300 dark:border-gray-700 dark:bg-[#111111] dark:text-white rounded-lg outline-none focus:border-sari-blue font-mono text-sm" />
      </div>
    );
  };

  const handleSave = async () => {
    try {
      // La base est la source publiée : le rendu serveur de l'en-tête et du pied
      // de page la relit. La copie locale ne sert qu'au rattrapage si l'API est
      // temporairement indisponible sur ce poste.
      await saveSiteContact(locale, configData);
      localStorage.setItem(`sari_config_${locale}`, JSON.stringify(configData));
      showToast(t('configEditor.saveSuccess') || 'Configuration enregistrée sur le serveur', 'success');
    } catch (error) {
      // Afficher les détails de validation du CMS (notamment les champs refusés)
      // au lieu de masquer systématiquement un 400 derrière un message générique.
      const message = error instanceof Error && error.message ? error.message : tc('saveError');
      showToast(message, 'error');
    }
  };

  const handleExport = () => {
    const dataStr = JSON.stringify(configData, null, 2);
    const blob = new Blob([dataStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = `config_${locale}.json`; a.click();
    URL.revokeObjectURL(url);
    showToast(t('configEditor.exportSuccess') || 'Fichier JSON exporté !', 'success');
  };

  if (loading || !configData) {
    return (
      <AdminLayout title={t('configEditor.title') || 'Configuration du site'}>
        <div className="text-center py-12">
          <div className="w-12 h-12 border-4 border-sari-blue border-t-transparent animate-spin mx-auto mb-4"></div>
          <p className="text-gray-500">{tc('loading')}</p>
        </div>
      </AdminLayout>
    );
  }

  const tabs = [
    { id: 'general', label: 'Général', icon: Settings },
    { id: 'contact', label: 'Contact', icon: Phone },
    { id: 'social', label: 'Réseaux sociaux', icon: Share2 },
    { id: 'stats', label: 'Statistiques', icon: BarChart },
    { id: 'json', label: 'JSON', icon: Code },
  ];

  return (
    <AdminLayout title={tc('title')}>
    <div className="space-y-6">
      <div className="bg-white dark:bg-[#1a1a1a] border border-gray-200 dark:border-gray-800 rounded-xl mb-6">
        <div className="flex border-b border-gray-200 dark:border-gray-800 overflow-x-auto">
          {tabs.map(tab => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`px-6 py-3 font-semibold text-sm transition-all whitespace-nowrap flex items-center gap-2 ${
                  activeTab === tab.id ? 'text-sari-blue border-b-2 border-sari-blue' : 'text-gray-500 hover:text-gray-700 dark:hover:text-gray-300'
                }`}
              >
                <Icon className="w-4 h-4" /> {t(`configEditor.${tab.id}`) || tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {activeTab === 'general' && (
        <div className="bg-white dark:bg-[#1a1a1a] border border-gray-200 dark:border-gray-800 rounded-xl p-6">
          <div className="flex items-center justify-between mb-6">
            <h2 className="text-xl font-bold text-sari-dark dark:text-white flex items-center gap-2"><Settings className="w-5 h-5 text-sari-blue" /> {tc('general')}</h2>
            <div className="flex gap-2">
              <button onClick={handleExport} className="px-3 py-2 bg-gray-200 dark:bg-gray-800 hover:bg-gray-300 dark:hover:bg-gray-700 rounded-lg text-sm flex items-center gap-1"><Download className="w-4 h-4" /> {tc('export')}</button>
              <button onClick={handleSave} className="btn-primary text-white px-4 py-2 font-semibold rounded-lg text-sm flex items-center gap-1"><Save className="w-4 h-4" /> {tc('save')}</button>
            </div>
          </div>
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-bold text-sari-dark dark:text-white mb-2">{tc('companyName')}</label>
              <input type="text" maxLength={160} value={configData.meta?.companyName || ''} onChange={(e) => handleFieldChange('meta', 'companyName', e.target.value)} className="w-full px-4 py-2 border border-gray-300 dark:border-gray-700 dark:bg-[#111111] dark:text-white rounded-lg outline-none focus:border-sari-blue" />
            </div>
            <div>
              <label className="block text-sm font-bold text-sari-dark dark:text-white mb-2">{tc('tagline')}</label>
              <input type="text" maxLength={200} value={configData.meta?.tagline || ''} onChange={(e) => handleFieldChange('meta', 'tagline', e.target.value)} className="w-full px-4 py-2 border border-gray-300 dark:border-gray-700 dark:bg-[#111111] dark:text-white rounded-lg outline-none focus:border-sari-blue" />
            </div>
            <div className="grid gap-6 md:grid-cols-2">
              {renderLogoField('headerLogo')}
              {renderLogoField('footerLogo')}
            </div>
            <p className="text-xs text-gray-500">{tc('logoHint')}</p>
            <fieldset className="rounded-xl border border-gray-200 dark:border-gray-700 p-4 space-y-4">
              <legend className="px-2 text-sm font-bold text-sari-dark dark:text-white">{tc('footerLogoAppearance')}</legend>
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="space-y-1 block text-sm font-semibold">
                  <span>{tc('footerLogoWidth')}</span>
                  <input type="number" min={0} max={600} step={8} value={configData.meta?.footerLogoWidth ?? 0} onChange={(e) => handleFieldChange('meta', 'footerLogoWidth', e.target.value === '' ? 0 : Number(e.target.value))} className="w-full px-3 py-2 border border-gray-300 dark:border-gray-700 dark:bg-[#111111] dark:text-white rounded-lg" />
                  <span className="block text-xs font-normal text-gray-500">{tc('footerLogoWidthHint')}</span>
                </label>
                <label className="space-y-1 block text-sm font-semibold">
                  <span>{tc('footerLogoHeight')}</span>
                  <input type="number" min={16} max={240} step={4} value={configData.meta?.footerLogoHeight ?? 48} onChange={(e) => handleFieldChange('meta', 'footerLogoHeight', e.target.value === '' ? 48 : Number(e.target.value))} className="w-full px-3 py-2 border border-gray-300 dark:border-gray-700 dark:bg-[#111111] dark:text-white rounded-lg" />
                </label>
                <label className="space-y-1 block text-sm font-semibold sm:col-span-2">
                  <span>{tc('footerLogoEffect')}</span>
                  <select value={configData.meta?.footerLogoEffect ?? 'white'} onChange={(e) => handleFieldChange('meta', 'footerLogoEffect', e.target.value)} className="w-full px-3 py-2 border border-gray-300 dark:border-gray-700 dark:bg-[#111111] dark:text-white rounded-lg">
                    <option value="original">{tc('footerEffectOriginal')}</option>
                    <option value="white">{tc('footerEffectWhite')}</option>
                    <option value="black">{tc('footerEffectBlack')}</option>
                    <option value="grayscale">{tc('footerEffectGrayscale')}</option>
                  </select>
                </label>
              </div>
            </fieldset>
            <div>
              <label className="block text-sm font-bold text-sari-dark dark:text-white mb-2">{tc('description')}</label>
              <textarea rows={4} value={configData.meta?.description || ''} onChange={(e) => handleFieldChange('meta', 'description', e.target.value)} className="w-full px-4 py-2 border border-gray-300 dark:border-gray-700 dark:bg-[#111111] dark:text-white rounded-lg outline-none focus:border-sari-blue resize-none" />
            </div>
          </div>
        </div>
      )}

      {activeTab === 'contact' && (
        <div className="bg-white dark:bg-[#1a1a1a] border border-gray-200 dark:border-gray-800 rounded-xl p-6">
          <div className="flex items-center justify-between mb-6">
            <h2 className="text-xl font-bold text-sari-dark dark:text-white flex items-center gap-2"><Phone className="w-5 h-5 text-sari-blue" /> {tc('contact')}</h2>
            <div className="flex gap-2">
              <button onClick={handleExport} className="px-3 py-2 bg-gray-200 dark:bg-gray-800 hover:bg-gray-300 dark:hover:bg-gray-700 rounded-lg text-sm flex items-center gap-1"><Download className="w-4 h-4" /> {tc('export')}</button>
              <button onClick={handleSave} className="btn-primary text-white px-4 py-2 font-semibold rounded-lg text-sm flex items-center gap-1"><Save className="w-4 h-4" /> {tc('save')}</button>
            </div>
          </div>
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-bold text-sari-dark dark:text-white mb-2">{tc('phone')}</label>
              <input type="text" maxLength={40} value={configData.meta?.phone || ''} onChange={(e) => handleFieldChange('meta', 'phone', e.target.value)} className="w-full px-4 py-2 border border-gray-300 dark:border-gray-700 dark:bg-[#111111] dark:text-white rounded-lg outline-none focus:border-sari-blue" />
            </div>
            <div>
              <label className="block text-sm font-bold text-sari-dark dark:text-white mb-2">{tc('email')}</label>
              <input type="email" maxLength={254} value={configData.meta?.email || ''} onChange={(e) => handleFieldChange('meta', 'email', e.target.value)} className="w-full px-4 py-2 border border-gray-300 dark:border-gray-700 dark:bg-[#111111] dark:text-white rounded-lg outline-none focus:border-sari-blue" />
            </div>
            <div>
              <label className="block text-sm font-bold text-sari-dark dark:text-white mb-2">{tc('address')}</label>
              <textarea rows={3} maxLength={400} value={configData.meta?.address || ''} onChange={(e) => handleFieldChange('meta', 'address', e.target.value)} className="w-full px-4 py-2 border border-gray-300 dark:border-gray-700 dark:bg-[#111111] dark:text-white rounded-lg outline-none focus:border-sari-blue resize-none" />
            </div>
            <div>
              <label className="block text-sm font-bold text-sari-dark dark:text-white mb-2">{tc('hours')}</label>
              <input type="text" maxLength={120} value={configData.meta?.hours || ''} onChange={(e) => handleFieldChange('meta', 'hours', e.target.value)} className="w-full px-4 py-2 border border-gray-300 dark:border-gray-700 dark:bg-[#111111] dark:text-white rounded-lg outline-none focus:border-sari-blue" />
            </div>
          </div>
        </div>
      )}

      {activeTab === 'social' && (
        <div className="bg-white dark:bg-[#1a1a1a] border border-gray-200 dark:border-gray-800 rounded-xl p-6">
          <div className="flex items-center justify-between mb-6">
            <h2 className="text-xl font-bold text-sari-dark dark:text-white flex items-center gap-2"><Share2 className="w-5 h-5 text-sari-blue" /> {tc('social')}</h2>
            <div className="flex gap-2">
              <button onClick={handleExport} className="px-3 py-2 bg-gray-200 dark:bg-gray-800 hover:bg-gray-300 dark:hover:bg-gray-700 rounded-lg text-sm flex items-center gap-1"><Download className="w-4 h-4" /> {tc('export')}</button>
              <button onClick={handleSave} className="btn-primary text-white px-4 py-2 font-semibold rounded-lg text-sm flex items-center gap-1"><Save className="w-4 h-4" /> {tc('save')}</button>
            </div>
          </div>
          <div className="space-y-4">
            {['linkedin', 'facebook', 'twitter', 'youtube'].map(platform => (
              <div key={platform}>
                <label className="block text-sm font-bold text-sari-dark dark:text-white mb-2 capitalize">{tc(platform)}</label>
                <input type="url" value={configData.meta?.social?.[platform] || ''} onChange={(e) => handleSocialChange(platform, e.target.value)} placeholder={`https://${platform}.com/...`} className="w-full px-4 py-2 border border-gray-300 dark:border-gray-700 dark:bg-[#111111] dark:text-white rounded-lg outline-none focus:border-sari-blue font-mono text-sm" />
              </div>
            ))}
          </div>
        </div>
      )}

      {activeTab === 'stats' && (
        <div className="bg-white dark:bg-[#1a1a1a] border border-gray-200 dark:border-gray-800 rounded-xl p-6">
          <div className="flex items-center justify-between mb-6">
            <h2 className="text-xl font-bold text-sari-dark dark:text-white flex items-center gap-2"><BarChart className="w-5 h-5 text-sari-blue" /> {tc('stats')}</h2>
            <div className="flex gap-2">
              <button onClick={handleExport} className="px-3 py-2 bg-gray-200 dark:bg-gray-800 hover:bg-gray-300 dark:hover:bg-gray-700 rounded-lg text-sm flex items-center gap-1"><Download className="w-4 h-4" /> {tc('export')}</button>
              <button onClick={handleSave} className="btn-primary text-white px-4 py-2 font-semibold rounded-lg text-sm flex items-center gap-1"><Save className="w-4 h-4" /> {tc('save')}</button>
            </div>
          </div>
          <div className="grid md:grid-cols-2 gap-4">
            {['clients', 'experience', 'support', 'satisfaction'].map(field => (
              <div key={field}>
                <label className="block text-sm font-bold text-sari-dark dark:text-white mb-2 capitalize">{tc(`stat_${field}`)}</label>
                <input type="text" value={configData.stats?.[field] || ''} onChange={(e) => handleStatsChange(field, e.target.value)} className="w-full px-4 py-2 border border-gray-300 dark:border-gray-700 dark:bg-[#111111] dark:text-white rounded-lg outline-none focus:border-sari-blue" />
              </div>
            ))}
          </div>
        </div>
      )}

      {activeTab === 'json' && (
        <div className="bg-white dark:bg-[#1a1a1a] border border-gray-200 dark:border-gray-800 rounded-xl p-6">
          <div className="flex items-center justify-between mb-6">
            <h2 className="text-xl font-bold text-sari-dark dark:text-white flex items-center gap-2"><Code className="w-5 h-5 text-sari-blue" /> {tc('json')}</h2>
            <div className="flex gap-2">
              <button onClick={handleExport} className="px-3 py-2 bg-gray-200 dark:bg-gray-800 hover:bg-gray-300 dark:hover:bg-gray-700 rounded-lg text-sm flex items-center gap-1"><Download className="w-4 h-4" /> {tc('export')}</button>
              <button onClick={handleSave} className="btn-primary text-white px-4 py-2 font-semibold rounded-lg text-sm flex items-center gap-1"><Save className="w-4 h-4" /> {tc('save')}</button>
            </div>
          </div>
          <textarea
            value={JSON.stringify(configData, null, 2)}
            onChange={(e) => {
              try { setConfigData(JSON.parse(e.target.value)); } catch (err) {}
            }}
            className="w-full h-[600px] px-4 py-2 border border-gray-300 dark:border-gray-700 dark:bg-[#111111] dark:text-white rounded-lg outline-none focus:border-sari-blue font-mono text-sm"
          />
        </div>
      )}
    </div>
    {gedTarget ? (
      <GedPicker
        accept="image/*"
        onClose={() => setGedTarget(null)}
        onPick={(url) => {
          handleFieldChange('meta', gedTarget, url);
          setGedTarget(null);
        }}
      />
    ) : null}
    </AdminLayout>
  );
}
