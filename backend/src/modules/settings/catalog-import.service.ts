import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as fs from 'fs';
import * as path from 'path';
import { COLLECTIONS, REPOSITORY_FACTORY } from '../../common/constants/tokens';
import { backendStoragePath } from '../../common/storage-paths';
import { BaseEntity, ICrudRepository, RepositoryFactory } from '../../common/crud/interfaces/repository.interface';
import { slugify } from '../../common/crud/query.util';

export interface ImportCatalogOptions {
  replace?: boolean;
  locales?: string[];
}

/** Lot importé par une collection : les lignes acceptées et les rejets. */
export interface ImportBatch {
  imported: number;
  failures: string[];
}

export interface ImportCatalogResult {
  path: string;
  locales: string[];
  replace: boolean;
  imported: Record<string, number>;
  skipped: Record<string, string>;
  /**
   * Lignes refusées par la base, par collection. Sans ce champ, un import qui
   * s'arrêtait sur la première ligne invalide ne le disait pas : l'écran
   * affichait « 0 fiche importée » et l'opérateur ne savait plus quoi corriger.
   */
  failed: Record<string, { count: number; first: string }>;
}

const DEFAULT_LOCALES = ['fr', 'en', 'ar'];

@Injectable()
export class CatalogImportService {
  private readonly logger = new Logger(CatalogImportService.name);

  constructor(
    @Inject(REPOSITORY_FACTORY) private readonly factory: RepositoryFactory,
    private readonly config: ConfigService,
  ) {}

  async importFromDisk(options: ImportCatalogOptions = {}): Promise<ImportCatalogResult> {
    const locales = (options.locales?.length ? options.locales : DEFAULT_LOCALES).map((l) => l.toLowerCase());
    const replace = Boolean(options.replace);
    const root = this.resolveDataRoot();
    const imported: Record<string, number> = {};
    const skipped: Record<string, string> = {};
    const failed: ImportCatalogResult['failed'] = {};
    const bump = (key: string, batch: number | ImportBatch) => {
      const value = typeof batch === 'number' ? { imported: batch, failures: [] } : batch;
      imported[key] = (imported[key] ?? 0) + value.imported;
      if (value.failures.length) {
        failed[key] = { count: (failed[key]?.count ?? 0) + value.failures.length, first: failed[key]?.first ?? value.failures[0] };
        this.logger.warn(`Import ${key}: ${value.failures.length} ligne(s) rejetée(s) — ${value.failures[0]}`);
      }
    };

    for (const locale of locales) {
      const dir = path.join(root, locale);
      if (!fs.existsSync(dir)) {
        skipped[locale] = `missing ${dir}`;
        continue;
      }

      bump('products', await this.importArray(COLLECTIONS.products, locale, this.readJson(dir, 'products.json'), replace, (row, slug) => ({
        locale,
        slug,
        name: String(row.name ?? 'Produit'),
        category: row.category ?? null,
        price: row.price ?? null,
        shortDesc: row.shortDesc ?? null,
        fullDesc: row.fullDesc ?? null,
        image: row.image ?? null,
        gallery: row.gallery ?? [],
        inStock: row.inStock !== false,
        deliveryTime: row.deliveryTime ?? null,
        features: row.features ?? [],
        specs: row.specs ?? {},
        options: row.options ?? [],
        catalogPdf: row.catalogPdf ?? null,
        sortOrder: typeof row.id === 'number' ? row.id : 0,
        status: 'published',
        publishedAt: new Date().toISOString(),
        legacyId: typeof row.id === 'number' ? row.id : null,
      })));

      bump('services', await this.importArray(COLLECTIONS.services, locale, this.readJson(dir, 'services.json'), replace, (row, slug) => ({
        locale,
        slug,
        title: String(row.title ?? 'Service'),
        icon: row.icon ?? null,
        shortDesc: row.shortDesc ?? null,
        fullDesc: row.fullDesc ?? null,
        features: row.features ?? [],
        faq: row.faq ?? [],
        sortOrder: typeof row.id === 'number' ? row.id : 0,
        status: 'published',
        legacyId: typeof row.id === 'number' ? row.id : null,
      })));

      bump('careers', await this.importArray(COLLECTIONS.careers, locale, this.readJson(dir, 'careers.json'), replace, (row, slug) => ({
        locale,
        slug,
        title: String(row.title ?? 'Offre'),
        type: row.type ?? null,
        location: row.location ?? null,
        salary: row.salary ?? null,
        shortDesc: row.shortDesc ?? row.mission ?? null,
        fullDesc: row.fullDesc ?? null,
        image: row.image ?? null,
        typeTravail: row.typeTravail ?? null,
        mission: row.mission ?? null,
        objectifs: row.objectifs ?? [],
        prerequis: row.prerequis ?? [],
        experience: row.experience ?? null,
        workflow: row.workflow ?? [],
        benefits: row.benefits ?? [],
        contact: row.contact ?? null,
        status: 'published',
        publishedAt: new Date().toISOString(),
        legacyId: typeof row.id === 'number' ? row.id : null,
      })));

      bump('news', await this.importArray(COLLECTIONS.news, locale, this.readJson(dir, 'news.json'), replace, (row, slug) => ({
        locale,
        slug,
        title: String(row.title ?? 'Article'),
        category: row.category ?? null,
        classification: row.classification ?? null,
        sujet: row.sujet ?? null,
        authorName: row.author ?? row.authorName ?? null,
        date: row.date ?? null,
        readTime: row.readTime != null ? String(row.readTime) : null,
        shortDesc: row.shortDesc ?? null,
        fullContent: row.fullContent ?? null,
        image: row.image ?? null,
        tags: row.tags ?? [],
        status: 'published',
        publishedAt: new Date().toISOString(),
        legacyId: typeof row.id === 'number' ? row.id : null,
      })));

      bump('events', await this.importArray(COLLECTIONS.events, locale, this.readJson(dir, 'events.json'), replace, (row, slug) => ({
        locale,
        slug,
        title: String(row.title ?? 'Événement'),
        type: row.type ?? null,
        date: row.date ?? null,
        location: row.location ?? null,
        shortDesc: row.shortDesc ?? null,
        fullContent: row.fullContent ?? null,
        image: row.image ?? null,
        agenda: row.agenda ?? [],
        status: 'published',
        publishedAt: new Date().toISOString(),
        legacyId: typeof row.id === 'number' ? row.id : null,
      })));

      bump('testimonials', await this.importArray(COLLECTIONS.testimonials, locale, this.readJson(dir, 'testimonials.json'), replace, (row) => ({
        locale,
        name: String(row.name ?? 'Client'),
        role: row.role ?? null,
        clinic: row.clinic ?? null,
        text: String(row.text ?? ''),
        image: row.image ?? null,
        rating: Number(row.rating ?? 5),
        sortOrder: typeof row.id === 'number' ? row.id : 0,
        status: 'published',
        legacyId: typeof row.id === 'number' ? row.id : null,
      })));

      bump('partners', await this.importArray(COLLECTIONS.partners, locale, this.readJson(dir, 'partners.json'), replace, (row) => ({
        locale,
        name: String(row.name ?? 'Partenaire'),
        logo: row.logo ?? null,
        category: row.category ?? null,
        sortOrder: typeof row.id === 'number' ? row.id : 0,
        status: 'published',
        legacyId: typeof row.id === 'number' ? row.id : null,
      })));

      bump('solutions', await this.importArray(COLLECTIONS.solutions, locale, this.readJson(dir, 'solution-categories.json'), replace, (row, slug) => ({
        locale,
        slug: String(row.id || slug),
        title: String(row.title ?? 'Solution'),
        shortDesc: row.shortDesc ?? null,
        fullDesc: row.fullDesc ?? null,
        icon: row.icon ?? null,
        image: row.image ?? null,
        color: row.color ?? 'sari-blue',
        productIds: row.productIds ?? [],
        features: row.features ?? [],
        faq: row.faq ?? [],
        sortOrder: 0,
        status: 'published',
      })));

      bump('hero', await this.importArray(COLLECTIONS.hero, locale, this.readJson(dir, 'hero.json'), replace, (row) => ({
        locale,
        title: String(row.title ?? 'Slide'),
        eyebrow: row.eyebrow ?? null,
        subtitle: row.subtitle ?? null,
        description: row.description ?? null,
        image: row.image ?? null,
        cta: row.cta ?? null,
        ctaLink: row.ctaLink ?? null,
        sortOrder: typeof row.id === 'number' ? row.id : 0,
        status: 'published',
        legacyId: typeof row.id === 'number' ? row.id : null,
      })));

      bump('pages', await this.importLegal(locale, this.readJson(dir, 'legal.json'), replace));
      bump('pages', await this.importGeneric(locale, this.readJson(dir, 'genericContent.json'), replace));
      bump('menus', await this.importMenus(locale, this.readJson(dir, 'menu.json'), replace));
      bump('contact', await this.importContact(locale, this.readJson(dir, 'config.json'), replace));
    }

    this.logger.log(`Catalog import done from ${root}: ${JSON.stringify(imported)}`);
    return { path: root, locales, replace, imported, skipped, failed };
  }

  /**
   * Ce que la base contient, collection par collection, pour l'accueil.
   *
   * Une collection qui ne répond pas n'est PAS un zéro : elle est omise de
   * `counts` et nommée dans `unavailable`. Le cas est réel et il est laid — une
   * table absente (`payment_records` non migrée) faisait échouer `count()` en
   * P2021, donc l'endpoint entier en 500, donc l'accueil sans aucun chiffre, y
   * compris ceux qui se mesuraient très bien. Un poste qui ne peut pas répondre
   * doit se voir nommé, pas vider la page.
   */
  async inventory(): Promise<{ counts: Record<string, number>; unavailable: string[] }> {
    const keys: Array<[string, string]> = [
      ['products', COLLECTIONS.products],
      ['services', COLLECTIONS.services],
      ['careers', COLLECTIONS.careers],
      ['news', COLLECTIONS.news],
      ['events', COLLECTIONS.events],
      ['testimonials', COLLECTIONS.testimonials],
      ['partners', COLLECTIONS.partners],
      ['solutions', COLLECTIONS.solutions],
      ['hero', COLLECTIONS.hero],
      ['pages', COLLECTIONS.pages],
      ['menus', COLLECTIONS.menus],
      ['users', COLLECTIONS.users],
      // Les compteurs de ce qui N'EST pas du contenu traduisible mais qui occupe
      // l'accueil du back-office. Ajoutés parce que le tableau de bord affichait
      // ses commandes et ses devis depuis le `localStorage` du poste — donc depuis
      // un cache qui, vide, se repeuple avec un jeu de démonstration : un
      // administrateur pouvait voir 4 500 000 DA « livrés » sur une base neuve.
      // La réponse est simple : demander les chiffres à la base.
      ['orders', COLLECTIONS.orders],
      ['quotes', COLLECTIONS.quotes],
      ['applications', COLLECTIONS.applications],
      ['coupons', COLLECTIONS.coupons],
      ['taxRules', COLLECTIONS.taxRules],
      ['paymentRecords', COLLECTIONS.paymentRecords],
    ];
    const out: Record<string, number> = {};
    const unavailable: string[] = [];
    for (const [key, col] of keys) {
      try {
        out[key] = await this.factory(col).count();
      } catch (e) {
        const msg = String((e as { message?: string })?.message || e)
          .split('\n')[0]
          .slice(0, 160);
        unavailable.push(`${key}: ${msg}`);
        this.logger.warn(`compteur indisponible pour « ${key} » — ${msg}`);
      }
    }
    return { counts: out, unavailable };
  }

  private resolveDataRoot(): string {
    // `CATALOG_JSON_PATH`, sinon `SARICMS_STORAGE_ROOT/data` (volume partagé : le
    // `data` du frontend et celui de l'import catalogue sont le même dossier).
    const configured = backendStoragePath('catalogData', (key) => this.config.get<string>(key));
    const candidates = [
      configured,
      path.resolve(process.cwd(), '../data'),
      path.resolve(process.cwd(), 'data'),
      path.resolve(__dirname, '../../../../data'),
    ].filter(Boolean) as string[];
    for (const dir of candidates) {
      if (fs.existsSync(dir) && fs.existsSync(path.join(dir, 'fr'))) return dir;
    }
    throw new Error(`Catalogue JSON introuvable. Essayé : ${candidates.join(', ')}`);
  }

  private readJson(dir: string, file: string): unknown {
    const full = path.join(dir, file);
    if (!fs.existsSync(full)) return null;
    return JSON.parse(fs.readFileSync(full, 'utf8'));
  }

  private async importArray(
    collection: string,
    locale: string,
    raw: unknown,
    replace: boolean,
    map: (row: Record<string, unknown>, slug: string) => Record<string, unknown>,
  ): Promise<ImportBatch> {
    if (!Array.isArray(raw) || raw.length === 0) return { imported: 0, failures: [] };
    const repo = this.factory(collection);
    const existing = await this.localeCount(repo, locale);
    if (existing > 0 && !replace) return { imported: 0, failures: [] };
    if (replace && existing > 0) await this.deleteLocale(repo, locale);

    const used = new Set<string>();
    const failures: string[] = [];
    let n = 0;
    for (const item of raw) {
      if (!item || typeof item !== 'object') continue;
      const row = item as Record<string, unknown>;
      const base = slugify(String(row.slug ?? row.name ?? row.title ?? row.id ?? 'item')) || 'item';
      let slug = base;
      let i = 2;
      while (used.has(slug)) slug = `${base}-${i++}`;
      used.add(slug);
      if (await this.safeCreate(repo, collection, locale, slug, { ...map(row, slug) }, failures)) n += 1;
    }
    return { imported: n, failures };
  }

  /**
   * Une ligne refusée ne doit pas emporter les suivantes. Un `date` écrit
   * « 2026-07-15 » faisait échouer `Prisma` et, avec lui, toute la reprise du
   * catalogue : la collection suivante n'était même pas tentée. Ici la ligne est
   * consignée et sautée, l'import continue, et le rapport dit quoi corriger.
   */
  private async safeCreate(
    repo: ICrudRepository<BaseEntity>,
    collection: string,
    locale: string,
    slug: string,
    data: Record<string, unknown>,
    failures: string[],
  ): Promise<boolean> {
    try {
      await repo.create(data as Partial<BaseEntity>);
      return true;
    } catch (error) {
      const message = error instanceof Error ? error.message.split('\n')[0] : String(error);
      failures.push(`${collection} · ${locale}/${slug} : ${message}`);
      return false;
    }
  }

  /**
   * Les documents légaux (`legal.json`) sont une page par type de document.
   * `category` porte le type lui-même — « mentions », « privacy », « conditions »,
   * « about » — parce que la vitrine range les lignes par ce champ : un slug
   * laissé libre (« mentions-legales », « cgv-2026 ») ne doit pas décider seul de
   * quel document s'affiche sous `/legal/mentions`.
   */
  private async importLegal(locale: string, raw: unknown, replace: boolean): Promise<ImportBatch> {
    if (!raw || typeof raw !== 'object') return { imported: 0, failures: [] };
    const repo = this.factory(COLLECTIONS.pages);
    // « about » est rangé sous `kind: 'about'` (c'est la page À propos de la
    // vitrine) mais il vient du même fichier : le compter seul dans le test de
    // présence ferait rejouer son insertion, et l'unicité (slug, locale) la
    // refuserait. Les deux sortes de lignes sont donc pesées ensemble.
    const alreadyImported = async (loc: string) =>
      (await repo.count({ locale: loc, kind: 'legal' })) +
      (await repo.count({ locale: loc, kind: 'about', category: 'about' }));
    const existing = await alreadyImported(locale);
    if (existing > 0 && !replace) return { imported: 0, failures: [] };
    if (replace && existing > 0) {
      await this.deleteWhere(repo, { locale, kind: 'legal' });
      await this.deleteWhere(repo, { locale, kind: 'about', category: 'about' });
    }
    const failures: string[] = [];
    let n = 0;
    for (const [key, value] of Object.entries(raw as Record<string, Record<string, unknown>>)) {
      if (!value || typeof value !== 'object') continue;
      const slug = slugify(key) || key;
      const ok = await this.safeCreate(repo, 'pages', locale, slug, {
        locale,
        slug,
        // Les quatre documents relèvent tous de la famille « legal » : c'est elle
        // que l'admin « Pages légales » liste. Le distinguo d'autrefois sur
        // `about` envoyait la fiche hors de la liste, sans que la page /about lise
        // jamais cette ligne — le document était donc éditable nulle part.
        kind: 'legal',
        subtype: 'simple',
        category: key,
        title: String(value.title ?? key),
        content: String(value.content ?? ''),
        status: 'published',
        publishedAt: new Date().toISOString(),
        sortOrder: n,
      }, failures);
      if (ok) n += 1;
    }
    return { imported: n, failures };
  }

  private async importGeneric(locale: string, raw: unknown, replace: boolean): Promise<ImportBatch> {
    if (!Array.isArray(raw)) return { imported: 0, failures: [] };
    const repo = this.factory(COLLECTIONS.pages);
    const existing = await repo.count({ locale, kind: 'generic' });
    if (existing > 0 && !replace) return { imported: 0, failures: [] };
    if (replace && existing > 0) await this.deleteWhere(repo, { locale, kind: 'generic' });
    const used = new Set<string>();
    const failures: string[] = [];
    let n = 0;
    for (const item of raw) {
      const row = item as Record<string, unknown>;
      const base = slugify(String(row.title ?? row.id ?? 'page')) || 'page';
      let slug = base;
      let i = 2;
      while (used.has(slug)) slug = `${base}-${i++}`;
      used.add(slug);
      const subtype = ['simple', 'gallery', 'flyer', 'slide', 'scroll', 'full', 'about'].includes(String(row.type))
        ? String(row.type)
        : 'simple';
      const ok = await this.safeCreate(repo, 'pages', locale, slug, {
        locale,
        slug,
        kind: 'generic',
        subtype,
        title: String(row.title ?? 'Page'),
        subtitle: row.subtitle ?? null,
        category: row.category ?? null,
        content: row.content ?? null,
        media: row.media ?? null,
        slides: row.slides ?? null,
        sections: row.sections ?? null,
        status: 'published',
        publishedAt: new Date().toISOString(),
        sortOrder: typeof row.id === 'number' ? row.id : n,
      }, failures);
      if (ok) n += 1;
    }
    return { imported: n, failures };
  }

  private async importMenus(locale: string, raw: unknown, replace: boolean): Promise<number> {
    if (!raw || typeof raw !== 'object') return 0;
    const menu = raw as Record<string, unknown>;
    const repo = this.factory(COLLECTIONS.menus);
    const existing = await this.localeCount(repo, locale);
    if (existing > 0 && !replace) return 0;
    if (replace && existing > 0) await this.deleteLocale(repo, locale);
    const blocks: Array<{ name: string; location: string; items: unknown }> = [
      { name: 'Principal', location: 'main', items: menu.mainMenu ?? [] },
      {
        name: 'Pied navigation',
        location: 'footer-nav',
        items: (menu.footerMenu as { navigation?: unknown })?.navigation ?? [],
      },
      {
        name: 'Pied légal',
        location: 'footer-legal',
        items: (menu.footerMenu as { legal?: unknown })?.legal ?? [],
      },
      { name: 'Réseaux', location: 'social', items: menu.socialLinks ?? {} },
    ];
    for (const block of blocks) {
      await repo.create({
        locale,
        name: block.name,
        location: block.location,
        items: block.items,
        status: 'published',
      } as Partial<BaseEntity>);
    }
    return blocks.length;
  }

  private async importContact(locale: string, raw: unknown, replace: boolean): Promise<number> {
    if (!raw || typeof raw !== 'object') return 0;
    const cfg = raw as { meta?: Record<string, unknown>; stats?: unknown };
    const repo = this.factory(COLLECTIONS.contactInfo);
    const existing = await repo.findOne({ locale });
    if (existing && !replace) return 0;
    const meta = cfg.meta ?? {};
    const payload = {
      locale,
      company: meta.companyName ?? meta.company ?? 'SARI Système',
      tagline: meta.tagline ?? '',
      phone: meta.phone ?? '',
      email: meta.email ?? '',
      address: meta.address ?? '',
      logo: meta.logo ?? '',
      social: meta.social ?? {},
      extras: { description: meta.description, stats: cfg.stats ?? {} },
    };
    if (existing) {
      await repo.update(existing.id, payload as Partial<BaseEntity>);
    } else {
      await repo.create({ ...payload } as Partial<BaseEntity>);
    }
    return 1;
  }

  private async localeCount(repo: ICrudRepository<BaseEntity>, locale: string): Promise<number> {
    return repo.count({ locale });
  }

  private async deleteLocale(repo: ICrudRepository<BaseEntity>, locale: string): Promise<void> {
    await this.deleteWhere(repo, { locale });
  }

  private async deleteWhere(repo: ICrudRepository<BaseEntity>, where: Record<string, unknown>): Promise<void> {
    const page = await repo.findMany({ page: 1, limit: 500, includeDeleted: true, filters: Object.entries(where).map(([field, value]) => ({ field, value })) });
    for (const item of page.data) {
      await repo.hardDelete(item.id);
    }
  }
}
