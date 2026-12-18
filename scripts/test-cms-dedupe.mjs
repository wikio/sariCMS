#!/usr/bin/env node
/**
 * Garde-fou : une vague d'appels CMS par navigation, pas davantage.
 *
 *   node --test scripts/test-cms-dedupe.mjs
 *
 * Contexte du défaut signalé : chaque affichage de page refaisait toute la
 * vague d'appels au CMS (contact, menus, actualités, événements…). Deux
 * causes se cumulaient :
 *
 *   1. `CACHE_TTL_MS` valait 0 par défaut, donc la carte `dataCache` de
 *      `lib/data.ts` n'était jamais lue : chaque `getConfig()` / `getMenu()` /
 *      `getNews()`, y compris ceux des composants client qui les rappellent au
 *      montage, repartait vers l'API ;
 *   2. deux appels simultanés pour la même clé (métadonnées + layout,
 *      `Promise.all` sur le même getter, double montage des effets en dev)
 *      ouvraient chacun leur propre requête, faute de partage de la promesse.
 *
 * Ce fichier verrouille les deux : le comportement réel de `lib/data.ts`
 * (chargé en CommonJS comme dans les autres tests) est rejoué avec un `fetch`
 * simulé, sans serveur ni base.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { load } from './test-support/load-tsx.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const slug = load('lib/slugify.ts');
const entity = load('lib/entity-url.ts', { '@/lib/slugify': slug });
const groups = load('lib/news-groups.ts');
const auto = load('lib/menu-auto.ts', {
  '@/lib/news-groups': groups,
  '@/lib/slugify': slug,
  '@/lib/entity-url': entity,
});

/** Une instance neuve de `lib/data.ts` : chaque test a son propre cache. */
function freshData() {
  const cms = load('lib/cms.ts');
  return load('lib/data.ts', {
    '@/lib/cms': cms,
    '@/lib/builder-doc': load('lib/builder-doc.ts'),
    '@/lib/legal-docs': load('lib/legal-docs.ts'),
    '@/lib/ids': load('lib/ids.ts'),
    '@/lib/entity-url': entity,
    '@/lib/media-url': load('lib/media-url.ts'),
    '@/lib/menu-auto': auto,
  });
}

/** `fetch` simulé : compte chaque URL demandée, répond toujours 200. */
function countingFetch(t, { delayMs = 0 } = {}) {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url) => {
    const path = new URL(String(url), 'https://site.test').pathname + new URL(String(url), 'https://site.test').search;
    calls.push(path);
    if (delayMs) await new Promise((resolve) => setTimeout(resolve, delayMs));
    if (path.includes('/public/contact')) {
      return Response.json({ success: true, data: { company: 'SARI', email: 'a@b.c' } });
    }
    if (path.includes('/public/menus')) {
      return Response.json({
        success: true,
        data: [{ location: 'main', items: [{ id: 'home', label: 'Accueil', href: '/home' }] }],
      });
    }
    return Response.json({ success: true, data: [], meta: { totalPages: 1 } });
  });
  return calls;
}

const count = (calls, needle) => calls.filter((u) => u.includes(needle)).length;

test('deux appels simultanés au même getter ne produisent qu’une requête', async (t) => {
  const calls = countingFetch(t, { delayMs: 20 });
  const data = freshData();

  // Le cas exact du layout : generateMetadata et le layout demandent tous deux
  // la configuration au même instant.
  const [a, b, c] = await Promise.all([
    data.getConfig('fr'),
    data.getConfig('fr'),
    data.getConfig('fr'),
  ]);
  assert.equal(count(calls, '/public/contact'), 1, `requêtes contact : ${JSON.stringify(calls)}`);
  assert.equal(a.meta.companyName, 'SARI');
  assert.equal(b.meta.companyName, 'SARI');
  assert.equal(c.meta.companyName, 'SARI');

  // Même chose pour le menu : `getMenu` déclenche `getConfig`? Non — il ne
  // lit que `/public/menus`, mais deux composants montés ensemble le demandent.
  await Promise.all([data.getMenu('fr'), data.getMenu('fr')]);
  assert.equal(count(calls, '/public/menus'), 1);
});

test('le second appel rapproché est servi par le cache, sans nouvelle requête', async (t) => {
  const calls = countingFetch(t);
  const data = freshData();

  const first = await data.getConfig('fr');
  const second = await data.getConfig('fr');
  assert.equal(count(calls, '/public/contact'), 1, 'la seconde lecture doit venir du cache');
  assert.deepEqual(second, first);

  // Une autre langue reste une autre entrée : le cache est par langue.
  await data.getConfig('en');
  assert.equal(count(calls, '/public/contact'), 2);
  assert.ok(calls.some((u) => u.includes('locale=en')));
});

test('clearCache() et invalidateCache() forcent une relecture', async (t) => {
  const calls = countingFetch(t);
  const data = freshData();

  await data.getConfig('fr');
  assert.equal(count(calls, '/public/contact'), 1);

  data.clearCache();
  await data.getConfig('fr');
  assert.equal(count(calls, '/public/contact'), 2);

  data.invalidateCache('fr', 'config');
  await data.getConfig('fr');
  assert.equal(count(calls, '/public/contact'), 3);

  // Invalider une langue ne touche pas l'autre.
  await data.getConfig('en');
  const before = count(calls, '/public/contact');
  data.invalidateCache('en');
  await data.getConfig('en');
  await data.getConfig('fr');
  assert.equal(count(calls, '/public/contact'), before + 1, 'seule la langue invalidée est relue');
});

test('un échec n’est pas mis en cache et n’empoisonne pas les appels suivants', async (t) => {
  let fail = true;
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url) => {
    calls.push(String(url));
    if (fail) throw new Error('réseau coupé');
    return Response.json({ success: true, data: { company: 'SARI', email: 'a@b.c' } });
  });
  const data = freshData();

  // Le premier échec retombe sur le JSON local (ou le repli du getter), sans
  // lever : c'est le contrat existant de `fromCmsOrJson`.
  const degraded = await data.getConfig('fr');
  assert.ok(degraded && typeof degraded.meta === 'object');

  fail = false;
  const healthy = await data.getConfig('fr');
  assert.equal(healthy.meta.companyName, 'SARI');
  assert.ok(count(calls, '/public/contact') >= 2, 'le second appel doit repartir vers l’API');
});

test('les listes sans cache (`hero`, `products`, `news`) sont dédoublonnées aussi', async (t) => {
  const calls = countingFetch(t, { delayMs: 10 });
  const data = freshData();

  await Promise.all([data.getHero('fr'), data.getHero('fr')]);
  await Promise.all([data.getProducts('fr'), data.getProducts('fr')]);
  await Promise.all([data.getNews('fr'), data.getNews('fr')]);

  assert.equal(count(calls, '/public/hero'), 1);
  assert.equal(count(calls, '/public/products'), 1);
  assert.ok(count(calls, '/public/news') >= 1);
  // Le module news pagine : chaque page n'est demandée qu'une fois.
  const newsPages = calls.filter((u) => u.includes('/public/news'));
  assert.equal(new Set(newsPages).size, newsPages.length, 'aucune page news demandée deux fois');
});

test('le cache par défaut reste court (≤ 5 min)', () => {
  const src = readFileSync(resolve(ROOT, 'lib/data.ts'), 'utf8');
  const match = src.match(/return Number\.isFinite\(raw\) && raw >= 0 \? raw : ([\d_]+);/);
  assert.ok(match, 'la durée de vie par défaut doit rester lisible dans le source');
  const ms = Number(match[1].replace(/_/g, ''));
  assert.ok(ms > 0 && ms <= 300_000, `durée de vie par défaut : ${ms} ms`);
});
