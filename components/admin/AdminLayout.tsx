'use client';

import CsrfPatch from '@/components/admin/CsrfPatch';
import { ReactNode, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import {
  ShieldCheck,
  LayoutDashboard, FileText, Wrench, Briefcase, Newspaper,
  Calendar, CalendarCheck, Layers, MessageCircle, Handshake, Image as ImageIcon,
  Menu as MenuIcon, Compass, Scale, Settings, ShoppingCart,
  Users, UserCog, FileCheck, Sliders, ExternalLink, LogOut,
  Shield, Search, ChevronDown, ChevronLeft, Palette, BarChart3, ScrollText,
  Tags, UserPlus, UserRound, MessageSquareText, Eye, KeyRound,
  LayoutTemplate, MailPlus, Mail, FileUp, Download, Database, HelpCircle,
} from 'lucide-react';

import { useAdminBrand } from '@/components/admin/BrandContext';
import { brandDocumentTitle } from '@/lib/brand';
import '@/app/admin.css';
import { ToastProvider } from '@/components/admin/Toast';
import AdminLanguageSwitcher from '@/components/admin/AdminLanguageSwitcher';
import { AdminThemeProvider, ADMIN_THEMES, useAdminTheme } from '@/components/admin/AdminTheme';
import { useAdminAuth, clearAuthCache } from '@/components/admin/useAdminAuth';
import { unreadForAdmin } from '@/lib/messages';

interface Child { id: string; label: string; href: string }
interface Item {
  id?: string;
  type?: 'divider' | 'group';
  icon?: React.ElementType;
  label: string;
  href?: string;
  children?: Child[];
}

function Shell({ children, page }: { children: ReactNode; page?: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const locale = useLocale();
  const t = useTranslations('admin');
  const isRTL = locale === 'ar';
  const { theme, setTheme } = useAdminTheme();
  const { user, loading, logout, isLoginPage } = useAdminAuth();
  const { brand } = useAdminBrand();
  const [open, setOpen] = useState(true);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [themesOpen, setThemesOpen] = useState(false);
  const [userOpen, setUserOpen] = useState(false);
  const [expanded, setExpanded] = useState<string>('eshop');
  const [q, setQ] = useState('');
  const [unread, setUnread] = useState(0);

  // La prop `title` d'AdminLayout était déclarée et jamais lue : les écrans qui
  // la passent (Configuration du site, et les suivants) n'avaient aucun effet
  // sur l'onglet. On applique « Page · Marque » ; sans `page`, la marque seule.
  useEffect(() => {
    const next = brandDocumentTitle(brand, page);
    if (typeof document !== 'undefined' && document.title !== next) document.title = next;
  }, [brand, page]);

  useEffect(() => {
    const refresh = () => setUnread(unreadForAdmin());
    refresh();
    window.addEventListener('sari-threads-changed', refresh);
    return () => window.removeEventListener('sari-threads-changed', refresh);
  }, []);

  // Commandes, devis et candidatures sont désormais stockés en base : on
  // rapatrie l'état du serveur à l'ouverture du back-office pour que les
  // écrans (qui lisent le cache local) affichent les données partagées et
  // non celles du seul navigateur courant.
  useEffect(() => {
    if (isLoginPage || !user) return;
    let cancelled = false;
    import('@/lib/crm-sync')
      .then((m) => m.pullAll())
      .then(() => {
        if (cancelled) return;
        // Réveille les écrans déjà montés qui écoutent ces événements.
        window.dispatchEvent(new Event('sari-threads-changed'));
        window.dispatchEvent(new Event('sari-payments-changed'));
      })
      .catch(() => {});
    // Réglages d'écran (Paramètres, boutique, taxonomies, devises, modes de
    // paiement) : même traitement, ouvert au même moment. Centralisé ici et
    // non dans chaque écran, parce qu'un administrateur qui n'ouvre jamais
    // l'écran Devises n'en subit pas moins leurs formats de prix ailleurs.
    import('@/lib/settings-doc')
      .then((m) => m.hydrateDocs())
      .then(() => {
        if (cancelled) return;
        window.dispatchEvent(new Event('sari-threads-changed'));
        window.dispatchEvent(new Event('sari-shop-config-changed'));
      })
      .catch(() => {});
    // Relevé d'encaissements : ouvert au même moment et pour la même raison — une
    // saisie a pu avoir lieu sur un autre poste, et un relevé figé sur un seul
    // navigateur n'est pas un relevé. Import dynamique, comme au-dessus, pour ne
    // pas alourdir le premier chargement de l'administration. L'écran écoute
    // `sari-payments-changed` : c'est lui qui redemande la liste après le
    // rapatriement, pas un composant qui devinerait qu'il faut se rafraîchir.
    import('@/lib/payment-records-sync')
      .then((m) => m.hydratePaymentRecords())
      .then(() => {
        if (cancelled) return;
        window.dispatchEvent(new Event('sari-payments-changed'));
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [isLoginPage, user]);

  // Toute écriture de `saveAdminSettings()` part en base. Passé par le crochet
  // du magasin plutôt que par l'écran : l'unique écran qui écrit aujourd'hui
  // n'est pas une garantie pour les suivants.
  useEffect(() => {
    if (isLoginPage || !user) return;
    let disposed = false;
    import('@/lib/settings-doc').then((m) => {
      if (disposed) return;
      import('@/lib/admin-settings').then((store) => {
        store.registerAdminSettingsSaveHook(() => m.syncDoc('admin'));
      });
    });
    return () => {
      disposed = true;
      import('@/lib/admin-settings').then((store) => store.registerAdminSettingsSaveHook(null)).catch(() => {});
    };
  }, [isLoginPage, user]);

  useEffect(() => {
    if (isLoginPage || loading) return;
    if (!user) {
      router.push(`/${locale}/admin`);
      return;
    }
    // Un compte client / partenaire / candidat possède un token valide
    // (même endpoint /auth/login) mais n'a rien à faire dans le back-office :
    // on ferme la session et on le renvoie vers son espace personnel.
    if (user && user.type !== 'admin') {
      clearAuthCache();
      router.replace(`/${locale}/dashboard`);
    }
  }, [pathname, locale, isLoginPage, loading, router, user]);

  const closeMobile = () => setMobileOpen(false);
  const isSuperAdmin = user?.type === 'admin' && (user.role === 'super-admin' || user.permissions?.includes('*'));
  const menu: Item[] = useMemo(() => [
    { type: 'divider', label: t('menu.pilotageSection') },
    { id: 'admin-guide', icon: HelpCircle, label: t('menu.helpGuide'), href: `/${locale}/admin/guide` },
    { id: 'dashboard', icon: LayoutDashboard, label: t('menu.dashboard'), href: `/${locale}/admin/dashboard` },
    { id: 'stats', icon: BarChart3, label: t('menu.stats'), href: `/${locale}/admin/stats` },
    { id: 'logs', icon: ScrollText, label: t('menu.logs'), href: `/${locale}/admin/logs` },
    { type: 'divider', label: t('menu.eshopSection') },
    {
      id: 'eshop', type: 'group', icon: ShoppingCart, label: t('menu.shop'),
      children: [
        { id: 'products', label: t('menu.products'), href: `/${locale}/admin/products` },
        { id: 'orders', label: t('menu.orders'), href: `/${locale}/admin/orders` },
        { id: 'quotes', label: t('menu.quotes'), href: `/${locale}/admin/quotes` },
        { id: 'shop-stats', label: t('menu.shopStats'), href: `/${locale}/admin/shop-stats` },
        { id: 'payments', label: t('menu.payments'), href: `/${locale}/admin/payments` },
        { id: 'payment-records', label: t('menu.paymentRecords'), href: `/${locale}/admin/payment-records` },
      ],
    },
    { type: 'divider', label: t('menu.contentSection') },
    { id: 'services', icon: Wrench, label: t('menu.services'), href: `/${locale}/admin/services` },
    { id: 'solutions', icon: Layers, label: t('menu.solutions'), href: `/${locale}/admin/solutions` },
    { id: 'news', icon: Newspaper, label: t('menu.news'), href: `/${locale}/admin/news` },
    { id: 'authors', icon: UserRound, label: t('menu.authors'), href: `/${locale}/admin/authors` },
    { id: 'events', icon: Calendar, label: t('menu.events'), href: `/${locale}/admin/events` },
    { id: 'careers', icon: Briefcase, label: t('menu.careers'), href: `/${locale}/admin/careers` },
    { id: 'testimonials', icon: MessageCircle, label: t('menu.testimonials'), href: `/${locale}/admin/testimonials` },
    { id: 'partners', icon: Handshake, label: t('menu.partners'), href: `/${locale}/admin/partners` },
    { id: 'pages', icon: FileText, label: t('menu.pages'), href: `/${locale}/admin/pages` },
    {
      id: 'content-management', type: 'group', icon: Sliders, label: t('menu.contentManagement'),
      children: [
        { id: 'bulk-import', label: t('menu.bulkImport'), href: `/${locale}/admin/import` },
        { id: 'bulk-export', label: t('menu.bulkExport'), href: `/${locale}/admin/export` },
        ...(isSuperAdmin ? [{ id: 'content-maintenance', label: t('menu.contentMaintenance'), href: `/${locale}/admin/content-maintenance` }] : []),
      ],
    },
    { type: 'divider', label: t('menu.siteSection') },
    { id: 'home', icon: LayoutTemplate, label: t('menu.home'), href: `/${locale}/admin/home` },
    { id: 'menu', icon: MenuIcon, label: t('menu.menuNav'), href: `/${locale}/admin/menus` },
    { id: 'hero', icon: ImageIcon, label: t('menu.hero'), href: `/${locale}/admin/hero` },
    {
      id: 'media-tools', type: 'group', icon: Compass, label: t('menu.media'),
      children: [
        { id: 'media', label: t('menu.media'), href: `/${locale}/admin/media` },
        { id: 'galleries', label: t('menu.galleries'), href: `/${locale}/admin/galleries` },
        { id: 'media-studio', label: t('menu.mediaStudio'), href: `/${locale}/admin/media/studio` },
      ],
    },
    { id: 'legal', icon: Scale, label: t('menu.legal'), href: `/${locale}/admin/legal` },
    { type: 'divider', label: t('menu.crmSection') },
    { id: 'clients', icon: Users, label: t('menu.clients'), href: `/${locale}/admin/clients` },
    { id: 'partners-accounts', icon: UserPlus, label: t('menu.partnersAccounts'), href: `/${locale}/admin/partners-accounts` },
    { id: 'applications', icon: FileCheck, label: t('menu.applications'), href: `/${locale}/admin/applications` },
    { id: 'event-registrations', icon: CalendarCheck, label: t('menu.eventRegistrations'), href: `/${locale}/admin/events/registrations` },
    { id: 'newsletter', icon: MailPlus, label: t('menu.newsletter'), href: `/${locale}/admin/newsletter` },
    { id: 'contact-messages', icon: Mail, label: t('menu.contactMessages'), href: `/${locale}/admin/messages?tab=contact` },
    { type: 'divider', label: t('menu.advancedSection') },
    { id: 'taxonomies', icon: Tags, label: t('menu.taxonomies'), href: `/${locale}/admin/taxonomies` },
    { id: 'visibility', icon: Eye, label: t('menu.visibility'), href: `/${locale}/admin/visibility` },
    { id: 'messages', icon: MessageSquareText, label: t('menu.messages'), href: `/${locale}/admin/messages` },
    { id: 'users', icon: UserCog, label: t('menu.users'), href: `/${locale}/admin/users` },
    { id: 'api-keys', icon: KeyRound, label: t('menu.apiKeys'), href: `/${locale}/admin/api-keys` },

    { type: 'divider', label: t('menu.vitrineSection') },
    {
      id: 'creative-tools', type: 'group', icon: Palette, label: t('menu.canvas'),
      children: [
        { id: 'builder', label: t('menu.builder'), href: `/${locale}/admin/builder` },
        { id: 'canvas', label: t('menu.canvas'), href: `/${locale}/admin/canvas` },
        { id: 'social-graphics', label: t('menu.socialGraphics'), href: `/${locale}/admin/media/social` },
        { id: 'social-publishing', label: 'Programmation sociale', href: `/${locale}/admin/media/social/publishing` },
      ],
    },
    { id: 'verification-codes', icon: ShieldCheck, label: t('menu.verificationCodes'), href: `/${locale}/admin/verification-codes` },
    {
      id: 'commerce-settings', type: 'group', icon: Sliders, label: t('menu.commerceSettings'),
      children: [
        { id: 'shop-config', label: t('menu.shopConfig'), href: `/${locale}/admin/shop-config` },
        { id: 'taxes', label: t('menu.taxes'), href: `/${locale}/admin/taxes` },
        { id: 'coupons', label: t('menu.coupons'), href: `/${locale}/admin/coupons` },
        { id: 'currencies', label: t('menu.currencies'), href: `/${locale}/admin/currencies` },
      ],
    },
    {
      id: 'settings', type: 'group', icon: Settings, label: t('menu.settings'),
      children: [
        { id: 'settings-general', label: t('menu.settings'), href: `/${locale}/admin/settings` },
        { id: 'settings-site-config', label: t('menu.config'), href: `/${locale}/admin/config` },
        { id: 'settings-translations', label: t('menu.translations'), href: `/${locale}/admin/translations` },
        { id: 'settings-permissions', label: t('menu.permissions'), href: `/${locale}/admin/permissions` },
        { id: 'settings-emails', label: t('menu.emails'), href: `/${locale}/admin/emails` },
      ],
    },
    { id: 'profile', icon: UserRound, label: t('menu.profile'), href: `/${locale}/admin/profile` },
  ], [locale, t, isSuperAdmin]);

  const active = pathname.includes('/admin/profile') ? 'profile'
    : pathname.includes('/admin/search') ? 'search'
    : pathname.includes('/admin/products') ? 'products'
    : pathname.includes('/admin/shop-stats') ? 'shop-stats'
    : pathname.includes('/admin/events/registrations') ? 'event-registrations'
    : pathname.includes('/admin/messages')
      ? (searchParams.get('tab') === 'contact' ? 'contact-messages' : 'messages')
    : menu.find((m) => m.href && pathname.includes(m.href.replace(`/${locale}`, '')))?.id
      || menu.find((m) => m.children?.some((c) => pathname.includes(c.href.replace(`/${locale}`, ''))))?.id
      || null;

  if (isLoginPage) {
    return (
      <div data-admin-theme={theme} dir={isRTL ? 'rtl' : 'ltr'} className="ad-app min-h-screen relative overflow-hidden">
        <CsrfPatch />
        <div className="ad-grid-bg absolute inset-0 opacity-70" />
        <div className="absolute top-5 right-5 z-10 flex gap-2"><AdminLanguageSwitcher /></div>
        {children}
      </div>
    );
  }

  return (
    <div data-admin-theme={theme} dir={isRTL ? 'rtl' : 'ltr'} className="ad-app">
      <CsrfPatch />
      <aside className={`ad-sidebar ${open ? 'w-[272px]' : 'w-[76px]'} fixed inset-y-0 z-40 flex flex-col transition-all duration-300 ${isRTL ? 'right-0' : 'left-0'} ${mobileOpen ? 'is-open' : 'is-closed'}`} style={{ background: 'var(--ad-sidebar)', color: 'var(--ad-sidebar-ink)' }}>
        <div className="h-[72px] px-4 flex items-center gap-3 border-b border-white/10">
          {brand.logo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={brand.logo} alt={brand.title} className="w-10 h-10 object-contain" style={{ borderRadius: 10 }} />
          ) : (
            <div className="w-10 h-10 flex items-center justify-center" style={{ background: 'var(--ad-accent-2)', color: 'var(--ad-accent-2-ink)', borderRadius: 10 }}>
              <Shield className="w-5 h-5" />
            </div>
          )}
          {open && <div className="leading-tight"><div className="font-black tracking-tight truncate max-w-[168px]">{brand.title}</div>{brand.subtitle ? <div className="text-[10px] uppercase tracking-[0.18em] opacity-60 truncate max-w-[168px]">{brand.subtitle}</div> : null}</div>}
        </div>
        <nav className="flex-1 overflow-y-auto ad-scroll py-3" onClick={closeMobile}>
          {menu.map((item, i) => {
            if (item.type === 'divider') {
              return open ? <div key={i} className="px-5 pt-4 pb-1 text-[10px] uppercase tracking-[0.18em] opacity-40">{item.label}</div> : <div key={i} className="mx-3 my-2 border-t border-white/10" />;
            }
            const Icon = item.icon;
            const childOn = item.children?.some((c) => pathname.includes(c.href.replace(`/${locale}`, '')));
            const on =
              active === item.id ||
              childOn ||
              (item.id !== 'events' && item.href ? pathname.includes(item.href.replace(`/${locale}`, '')) : false);
            if (item.type === 'group' && item.children) {
              const shown = (expanded === item.id || childOn) && open;
              return (
                <div key={item.id}>
                  <button type="button" onClick={() => setExpanded((v) => v === item.id ? '' : item.id || '')} className={`mx-2 mb-0.5 w-[calc(100%-1rem)] flex items-center gap-3 px-3 py-2.5 text-sm ${on ? 'bg-white/12 text-white' : 'opacity-70 hover:opacity-100 hover:bg-white/6'}`} style={on ? { boxShadow: 'inset 3px 0 0 var(--ad-accent)' } : undefined}>
                    {Icon && <Icon className="w-4 h-4 shrink-0" />}
                    {open && <span className="truncate flex-1 text-start">{item.label}</span>}
                    {open && <ChevronDown className={`w-3.5 h-3.5 ${shown ? '' : (isRTL ? 'rotate-90' : '-rotate-90')}`} />}
                  </button>
                  {shown && item.children.map((ch) => {
                    const chOn = pathname.includes(ch.href.replace(`/${locale}`, ''));
                    return (
                      <Link key={ch.id} href={ch.href} className={`mx-2 mb-0.5 flex items-center ps-10 pe-3 py-2 text-xs ${chOn ? 'bg-white/12' : 'opacity-70 hover:opacity-100 hover:bg-white/6'}`}>
                        {ch.label}
                      </Link>
                    );
                  })}
                </div>
              );
            }
            return (
              <Link key={item.id} href={item.href || '#'} className={`mx-2 mb-0.5 flex items-center gap-3 px-3 py-2.5 text-sm transition-all ${on ? 'bg-white/12' : 'opacity-70 hover:opacity-100 hover:bg-white/6'}`}>
                {Icon && <Icon className="w-4 h-4 shrink-0" />}
                {open && <span className="truncate flex-1">{item.label}</span>}
                {item.id === 'messages' && unread > 0 && (
                  <span className="shrink-0 text-[10px] font-black px-1.5 py-0.5 rounded-full" style={{ background: 'var(--ad-accent)', color: 'var(--ad-accent-ink, #fff)' }}>{unread}</span>
                )}
              </Link>
            );
          })}
        </nav>
        <div className="p-3 border-t border-white/10 space-y-1">
          <Link href={`/${locale}`} className="flex items-center gap-3 px-3 py-2 text-sm opacity-70 hover:opacity-100"><ExternalLink className="w-4 h-4" /> {open && t('header.seeSite')}</Link>
        </div>
      </aside>

      {mobileOpen && <div className="ad-backdrop" onClick={closeMobile} />}
      <div className={`ad-main min-h-screen transition-all duration-300 ${isRTL ? (open ? 'mr-[272px]' : 'mr-[76px]') : (open ? 'ml-[272px]' : 'ml-[76px]')}`}>
        <header className="sticky top-0 z-30 h-[72px] px-5 flex items-center justify-between backdrop-blur-xl border-b" style={{ background: 'color-mix(in srgb, var(--ad-surface) 82%, transparent)', borderColor: 'var(--ad-line)' }}>
          <div className="flex items-center gap-3 flex-1 min-w-0">
            <button className="ad-burger ad-btn ad-btn-icon ad-btn-ghost" onClick={() => setMobileOpen((v) => !v)} aria-label="Menu"><MenuIcon className="w-5 h-5" /></button>
            <button className="ad-collapse-btn ad-btn ad-btn-icon ad-btn-ghost" onClick={() => setOpen((v) => !v)}><ChevronLeft className={`w-4 h-4 transition ${open ? '' : 'rotate-180'}`} /></button>
            <form className="flex-1 max-w-xl" onSubmit={(e) => { e.preventDefault(); router.push(`/${locale}/admin/search?q=${encodeURIComponent(q)}`); }}>
              <div className="ad-search">
                <Search className="ad-search-ico w-4 h-4" />
                <input className="ad-input" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('common.globalSearch')} />
              </div>
            </form>
          </div>
          <div className="flex items-center gap-2">
            <div className="relative">
              <button className="ad-btn ad-btn-ghost" onClick={() => setThemesOpen((v) => !v)}><Palette className="w-4 h-4" /> <span className="hidden sm:inline">{t('common.theme')}</span></button>
              {themesOpen && (
                <div className="absolute right-0 mt-2 w-56 ad-card p-2 z-50">
                  {ADMIN_THEMES.map((th) => (
                    <button key={th.id} onClick={() => { setTheme(th.id); setThemesOpen(false); }} className={`w-full flex items-center gap-3 px-3 py-2 text-sm ${theme === th.id ? 'bg-[var(--ad-surface-2)] font-bold' : ''}`}>
                      <span className="w-3.5 h-3.5" style={{ background: th.swatch }} />{t(`themes.${th.labelKey}`)}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <AdminLanguageSwitcher />
            <div className="relative pl-2">
              <button type="button" className="flex items-center gap-2" onClick={() => setUserOpen((v) => !v)}>
                <div className="w-9 h-9 flex items-center justify-center text-white text-xs font-black" style={{ background: 'linear-gradient(135deg, var(--ad-accent), #0d7a9e)', borderRadius: 2 }}>
                  {(user?.firstName || user?.email || 'A').slice(0, 1).toUpperCase()}
                </div>
                <div className="hidden md:block leading-tight text-left">
                  <div className="text-sm font-bold">{user?.firstName || t('header.admin')}</div>
                  <div className="text-[11px]" style={{ color: 'var(--ad-muted)' }}>{user?.email || t('header.adminEmail')}</div>
                </div>
              </button>
              {userOpen && (
                <div className="absolute right-0 mt-2 w-56 ad-card p-2 z-50">
                  <Link href={`/${locale}/admin/profile`} className="block px-3 py-2 text-sm hover:bg-[var(--ad-surface-2)]" onClick={() => setUserOpen(false)}>{t("profile.showProfile")}</Link>
                  <Link href={`/${locale}/admin/profile?edit=1`} className="block px-3 py-2 text-sm hover:bg-[var(--ad-surface-2)]" onClick={() => setUserOpen(false)}>{t("profile.updateProfile")}</Link>
                  <button className="w-full text-left px-3 py-2 text-sm text-rose-500" onClick={async () => { await logout(); router.push(`/${locale}`); }}>
                    <LogOut className="w-4 h-4 inline mr-2" />{t('header.logout')}
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>
        <main className="p-5 md:p-7">{children}</main>
      </div>
    </div>
  );
}

export default function AdminLayout({ children, title }: { children: ReactNode; title?: string }) {
  return (
    <AdminThemeProvider>
      <ToastProvider>
        <Shell page={title}>{children}</Shell>
      </ToastProvider>
    </AdminThemeProvider>
  );
}
