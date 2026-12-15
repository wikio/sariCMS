import assert from 'node:assert/strict';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { convertThemeConfig, parseColor } from '../config/socialTheme.js';
import { renderQrCode, renderSocialCard, renderSocialIcons, renderLogo, wrapText } from '../lib/canvasRenderer.js';
import { GET, POST, OPTIONS } from '../app/api/social-card/route.js';
import { formatSocialProductPrice } from '../lib/social-price.js';
import { buildQrPayload } from '../lib/qr-payload.js';
import templateValidation from '../lib/ged/template-validation.cjs';

const pngSignature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
assert.equal(formatSocialProductPrice('2 450 € HT'), '2 450 DA HT', 'the social product card always uses Algerian dinars');
assert.equal(formatSocialProductPrice('125000'), '125000 DA', 'a numeric price without a symbol receives the Algerian dinar symbol');
assert.equal(formatSocialProductPrice('Sur devis'), 'Sur devis', 'quote labels remain untouched');
assert.equal(buildQrPayload('url', { url: 'exemple.dz/contact' }), 'https://exemple.dz/contact');
assert.equal(buildQrPayload('vcard', { name: 'Ada Lovelace', organization: 'SARI', phone: '+213 555', email: 'ada@example.dz', website: 'https://example.dz' }), ['BEGIN:VCARD', 'VERSION:3.0', 'FN:Ada Lovelace', 'N:Ada Lovelace;;;;', 'ORG:SARI', 'TEL;TYPE=CELL:+213 555', 'EMAIL;TYPE=INTERNET:ada@example.dz', 'URL:https://example.dz', 'END:VCARD'].join('\r\n'));
assert.equal(buildQrPayload('email', { email: 'hello@example.dz', subject: 'Bonjour', message: 'Un message' }), 'mailto:hello@example.dz?subject=Bonjour&body=Un+message');
assert.equal(buildQrPayload('phone', { phone: '+213555123' }), 'tel:+213555123');
assert.equal(buildQrPayload('sms', { phone: '+213555123', message: 'Bonjour' }), 'SMSTO:+213555123:Bonjour');
assert.equal(buildQrPayload('wifi', { ssid: 'SARI;Guest', password: 'secret:123', security: 'WPA', hidden: true }), 'WIFI:T:WPA;S:SARI\\;Guest;P:secret\\:123;H:true;;');
assert.equal(buildQrPayload('text', { text: 'Texte à partager' }), 'Texte à partager');
assert.equal(buildQrPayload('vcard', {}), '', 'an empty vCard has no QR payload');
assert.equal(buildQrPayload('text', { text: 'x'.repeat(2049) }), '', 'QR payloads over the API size limit are refused');
const validMotion = { objects: [{ type: 'rect', sariMotion: { enter: 'rise', exit: 'fade', delay: 250, duration: 600, easing: 'ease-out' } }], sariStudio: { width: 320, height: 320 } };
assert.equal(templateValidation.validateCanvasTemplate(validMotion).ok, true, 'Canvas motion settings persist through template validation');
assert.equal(templateValidation.validateCanvasTemplate({ ...validMotion, objects: [{ type: 'rect', sariMotion: { enter: 'javascript', exit: 'fade', delay: -1, duration: 50, easing: 'linear' } }] }).ok, false, 'unsafe and out-of-range motion settings are rejected');
assert.equal(parseColor('rgb(15, 159, 110)', '#000'), 'rgba(15, 159, 110, 1)');
assert.equal(parseColor('#abc', '#000'), 'rgba(170, 187, 204, 1)');
const lightTheme = convertThemeConfig({ mode: 'light', background: '#FFFFFF', foreground: '#FFFFFF' });
assert.equal(convertThemeConfig({}).visualLayout, null, 'built-in compositions retain their existing layout controls');
const canvasDoc = { sariStudio: { width: 320, height: 320, background: { mode: 'solid', color: '#ffffff' } }, objects: [
  { type: 'rect', left: 0, top: 0, width: 320, height: 320, fill: '#ffffff' },
  { type: 'textbox', left: 24, top: 24, width: 272, height: 72, fontSize: 28, fill: '#102b3a', text: 'Fixed text' },
  { type: 'textbox', left: 24, top: 120, width: 272, height: 72, fontSize: 28, fill: '#102b3a', text: 'Default title', slotId: 'title' },
] };
const canvasPng = await renderSocialCard({ kind: 'article', width: 320, height: 320, title: 'Dynamic title', canvasDocument: canvasDoc });
assert.ok(canvasPng.subarray(0, 8).equals(pngSignature), 'saved free-canvas templates render as PNG');
const canvasPngChanged = await renderSocialCard({ kind: 'article', width: 320, height: 320, title: 'Different dynamic value', canvasDocument: canvasDoc });
assert.notDeepEqual(canvasPng, canvasPngChanged, 'dynamic text slots reflect content while fixed text remains part of the template');
const editedVisualLayout = convertThemeConfig({ visualLayout: { blocks: { title: false, image: false }, panelPosition: 'center', summaryPosition: 'not-a-position', panelShape: 'pill', panelOpacity: 2, titleScale: 0.4 } }).visualLayout;
assert.equal(editedVisualLayout.blocks.title, false);
assert.equal(editedVisualLayout.blocks.image, false);
assert.equal(editedVisualLayout.blocks.logo, true, 'unspecified blocks stay visible');
assert.equal(editedVisualLayout.panelPosition, 'center');
assert.equal(editedVisualLayout.summaryPosition, 'auto', 'unsupported positions fall back safely');
assert.equal(editedVisualLayout.panelShape, 'pill');
assert.equal(editedVisualLayout.panelOpacity, 0.9, 'visual opacity is bounded');
assert.equal(editedVisualLayout.titleScale, 0.65, 'text scale is bounded');
assert.equal(lightTheme.foreground, '#0B0D10', 'enforce contrast against a light background');
assert.equal(convertThemeConfig({ transparent: true }).transparent, true);
assert.equal(convertThemeConfig({ locale: 'ar' }).direction, 'rtl');
assert.equal(convertThemeConfig({ locale: 'ar', direction: 'ltr' }).direction, 'ltr');
const strictPress = convertThemeConfig({ style: 'presse-immersive', grid: true, pixelAccents: true });
assert.equal(strictPress.fullBleed, true);
assert.equal(strictPress.grid, false, 'press style is strictly grid-free');
assert.equal(strictPress.pixelAccents, false, 'press style is strictly pixel-free');
for (const style of ['modular-grid', 'editorial-grid', 'blueprint-grid', 'grille-plein-cadre']) {
  assert.equal(convertThemeConfig({ style }).grid, true, `${style} enables a square grid`);
}
assert.equal(convertThemeConfig({ style: 'sans-photo-blocs' }).imageEnabled, false);
assert.equal(convertThemeConfig({ style: 'sans-photo-blocs' }).blockComposition, true);
assert.equal(convertThemeConfig({ style: 'sans-photo-minimal' }).imageEnabled, false);
assert.equal(convertThemeConfig({ style: 'sans-photo-minimal' }).minimalComposition, true);
const arabicPressPng = await renderSocialCard({
  kind: 'article', format: 'portrait', title: 'الانتقال الحضري نحو مدن مستدامة',
  summary: 'حلول جديدة ومستدامة للمدن والمساحات العامة.',
  theme: { style: 'presse-immersive', locale: 'ar' },
});
assert.ok(arabicPressPng.subarray(0, 8).equals(pngSignature), 'Arabic RTL press card renders as PNG');
const testLogoCanvas = createCanvas(96, 48);
const testLogoCtx = testLogoCanvas.getContext('2d');
testLogoCtx.fillStyle = '#169EC9';
testLogoCtx.fillRect(0, 0, 96, 48);
const testLogo = testLogoCanvas.toBuffer('image/png');
const brandedCard = await renderSocialCard({
  kind: 'article', format: 'square', title: 'Visuel de marque', brand: 'SARI Atelier', logo: testLogo,
  logoScale: 1.8, brandScale: 1.5, theme: { style: 'editorial-grid', locale: 'fr' },
});
assert.ok(brandedCard.subarray(0, 8).equals(pngSignature), 'custom brand name and independent logo/name scales render');

const editorialCardTheme = convertThemeConfig({ style: 'carte-editoriale', primary: 'rgb(22, 158, 201)', accent: '#C6DA34' });
assert.equal(editorialCardTheme.editorialCard, true, 'the editorial card style uses the dedicated responsive layout');
const editorialFormats = [
  ['square', 1080, 1080], ['portrait', 1080, 1350], ['landscape', 1200, 630],
  ['widescreen', 1600, 900], ['story', 1080, 1920],
];
for (const [format, width, height] of editorialFormats) {
  const card = await renderSocialCard({
    kind: 'article', format, width, height, title: 'Équiper une clinique ou un centre médical',
    summary: 'Un guide pratique et les critères essentiels pour votre établissement.', topic: 'Conseil & gestion',
    date: '2 décembre 2026', brand: 'Solution SARI Système', logo: testLogo,
    image: testLogo, includeQr: true, url: 'https://example.com/article',
    theme: { style: 'carte-editoriale', primary: 'rgb(22, 158, 201)', accent: '#C6DA34' },
  });
  const rendered = await loadImage(card);
  assert.equal(rendered.width, width, `editorial card ${format} width adapts to the selected network dimensions`);
  assert.equal(rendered.height, height, `editorial card ${format} height adapts to the selected network dimensions`);
}
const cardSurface = createCanvas(1080, 1080);
cardSurface.getContext('2d').drawImage(await loadImage(await renderSocialCard({
  kind: 'article', format: 'square', image: testLogo, title: 'Article edge to edge',
  theme: { style: 'carte-editoriale' },
})), 0, 0);
assert.deepEqual([...cardSurface.getContext('2d').getImageData(0, 0, 1, 1).data], [22, 158, 201, 255], 'article photo reaches the square canvas edge without grey mat or rounded corners');

const glassStyles = [
  ['glass-collage', 'article'], ['glass-article-simple', 'article'],
  ['glass-article-complex', 'article'], ['glass-event', 'event'],
  ['glass-product-simple', 'product'], ['glass-product-complex', 'product'],
];
for (const [style, kind] of glassStyles) {
  const glassTheme = convertThemeConfig({ style, primary: '#169EC9', secondary: '#0F9F6E', accent: '#0F9F6E', background: '#075E67', foreground: '#FFFFFF', glassLogoPosition: 'top-right', glassTitlePosition: 'bottom-left', glassSummaryPosition: 'auto' });
  assert.ok(glassTheme.glassComposition, `${style} resolves to a glass composition`);
  assert.equal(glassTheme.glassLogoPosition, 'top-right');
  assert.equal(glassTheme.glassLogoPanel, false, 'the glass logo backing is disabled by default');
  assert.equal(convertThemeConfig({ style, glassLogoPanel: true }).glassLogoPanel, true, 'the glass logo backing can be enabled explicitly');
  for (const [format, width, height] of editorialFormats) {
    const png = await renderSocialCard({
      kind, format, width, height, title: 'Nouveau centre de soins', summary: 'Une présentation pensée pour votre communauté.',
      topic: 'Santé & innovation', date: '12 juin 2026', location: 'Montréal', author: 'Équipe SARI',
      price: '2 450 DA', sku: 'SARI-2450', category: 'Imagerie', stock: 'Disponible',
      image: testLogo, logo: testLogo, brand: 'Groupe Glass', includeQr: true, url: 'https://example.com/glass', qrPosition: 'bottom-right',
      theme: { style, primary: '#169EC9', secondary: '#0F9F6E', accent: '#0F9F6E', background: '#075E67', foreground: '#FFFFFF', glassLogoPosition: 'top-right', glassTitlePosition: 'bottom-left', glassSummaryPosition: 'auto', glassBlur: 18 },
    });
    const rendered = await loadImage(png);
    assert.deepEqual([rendered.width, rendered.height], [width, height], `${style}/${format} renders at the exact output dimensions`);
  }
}
const glassSample = {
  kind: 'article', format: 'square', title: 'Visuel Glass', summary: 'Description avec verre dépoli.',
  image: testLogo, logo: testLogo, brand: 'Groupe Glass',
  theme: { style: 'glass-article-simple', primary: '#169EC9', secondary: '#0F9F6E', accent: '#0F9F6E', background: '#075E67', foreground: '#FFFFFF' },
};
const glassPlainLogo = await renderSocialCard(glassSample);
const glassPanelLogo = await renderSocialCard({ ...glassSample, theme: { ...glassSample.theme, glassLogoPanel: true } });
const glassWithQr = await renderSocialCard({ ...glassSample, includeQr: true, url: 'https://example.com/glass', qrPosition: 'bottom-right' });
const glassmorphismEffect = await renderSocialCard({ ...glassSample, effect: 'glassmorphism' });
const glassEditedLayout = await renderSocialCard({ ...glassSample, theme: { ...glassSample.theme, visualLayout: { blocks: { image: false, title: false, summary: true, logo: false }, panelShape: 'square', panelPosition: 'top-right', summaryPosition: 'bottom-right', panelOpacity: 0.35, titleScale: 1.2, summaryScale: 0.8, textAlign: 'center' } } });
assert.notDeepEqual(glassPlainLogo, glassEditedLayout, 'custom blocks, position and panel shape change the rendered social card');
assert.notDeepEqual(glassPlainLogo, glassPanelLogo, 'the logo glass panel is optional');
assert.notDeepEqual(glassPlainLogo, glassWithQr, 'Glass compositions render a QR code when enabled');
assert.notDeepEqual(glassPlainLogo, glassmorphismEffect, 'the glassmorphism effect increases the frosted blur');

const referenceStyles = [
  ['carte-editoriale', 'article', { topic: 'Conseil & gestion', date: '2 décembre 2026' }],
  ['couverture-immersive', 'article', { topic: 'Achats hospitaliers', summary: 'Guide pratique d’achat.' }],
  ['carte-evenement', 'event', { topic: 'Portes ouvertes', date: '9 avril 2026', location: 'Siège Lyon' }],
  ['carte-service', 'service', { topic: 'Diagnostic', icon: 'stethoscope' }],
  ['carte-produit', 'product', { topic: 'Diagnostic', price: 'Sur devis' }],
  ['banniere-split', 'article', { topic: 'Fournitures' }],
];
for (const [style, kind, extra] of referenceStyles) {
  const config = convertThemeConfig({ style, primary: 'rgb(22, 158, 201)', accent: '#C6DA34' });
  assert.ok(config[({ 'carte-editoriale': 'editorialCard', 'couverture-immersive': 'immersiveCover', 'carte-evenement': 'eventCard', 'carte-service': 'serviceCard', 'carte-produit': 'productCard', 'banniere-split': 'splitBanner' })[style]], `${style} resolves to its own renderer`);
  for (const [format, width, height] of editorialFormats) {
    const png = await renderSocialCard({
      kind, format, width, height, ...extra, image: testLogo, logo: testLogo,
      title: 'Solution médicale complète', summary: 'Des équipements et conseils pour votre établissement.',
      brand: 'Solution SARI Système', includeQr: true, url: 'https://example.com/content',
      theme: { style, primary: 'rgb(22, 158, 201)', accent: '#C6DA34' },
    });
    const result = await loadImage(png);
    assert.deepEqual([result.width, result.height], [width, height], `${style}/${format} adapts exactly to the social output size`);
  }
}
const serviceBase = { kind: 'service', format: 'square', title: 'Diagnostic & Imagerie', summary: 'Équipements médicaux de haute précision.', brand: 'Solution SARI', theme: { style: 'carte-service' } };
const serviceDefaultNumber = await renderSocialCard({ ...serviceBase, number: '01', icon: 'stethoscope' });
const serviceUpdatedBlock = await renderSocialCard({ ...serviceBase, number: '07', icon: 'monitor', title: 'Imagerie médicale' });
const serviceCmsIcon = await renderSocialCard({ ...serviceBase, number: '01', icon: 'users' });
assert.notDeepEqual(serviceDefaultNumber, serviceUpdatedBlock, 'the service card updates its number, icon, and text');
assert.notDeepEqual(serviceDefaultNumber, serviceCmsIcon, 'a service icon saved in the CMS is rendered on the service card');
const serviceIconImage = await loadImage(serviceCmsIcon);
const serviceIconCanvas = createCanvas(1080, 1080);
const serviceIconContext = serviceIconCanvas.getContext('2d');
serviceIconContext.drawImage(serviceIconImage, 0, 0);
const iconTileCorner = serviceIconContext.getImageData(75, 135, 1, 1).data;
assert.ok(iconTileCorner[0] > 245 && iconTileCorner[1] > 245 && iconTileCorner[2] > 245, 'the icon is not rendered as a blue square tile');
const iconRegion = serviceIconContext.getImageData(70, 130, 156, 156).data;
let visibleIconPixels = 0;
for (let i = 0; i < iconRegion.length; i += 4) if (iconRegion[i + 2] > iconRegion[i] + 35 && iconRegion[i + 3] > 240) visibleIconPixels += 1;
assert.ok(visibleIconPixels > 250, 'the selected service icon has visible colored strokes in the exported PNG');
const productBase = { kind: 'product', format: 'square', title: 'Échographe portable', summary: 'Imagerie médicale portable.', brand: 'Solution SARI', theme: { style: 'carte-produit' } };
const productWithoutPrice = await renderSocialCard(productBase);
const productWithQuote = await renderSocialCard({ ...productBase, priceLabel: 'Sur devis' });
const productWithPrice = await renderSocialCard({ ...productBase, price: formatSocialProductPrice('2 450 €'), priceLabel: 'Sur devis' });
assert.notDeepEqual(productWithoutPrice, productWithQuote, 'a configurable quote label appears when the product has no price');
assert.notDeepEqual(productWithQuote, productWithPrice, 'an actual product price takes priority over the quote label');

const formats = ['square', 'portrait', 'landscape', 'widescreen', 'story'];
const kinds = ['article', 'event', 'product', 'announcement', 'job'];
for (const kind of kinds) {
  for (const format of formats) {
    const png = await renderSocialCard({
      kind, format, topic: 'Information', title: `A ${kind} card`, summary: 'Readable, concise content for a social channel.',
      date: '2026-11-28', location: 'Montréal, Québec', url: 'https://example.com/content',
      networks: ['facebook', 'linkedin', 'instagram'], theme: { primary: 'rgb(15, 159, 110)' },
    });
    assert.ok(png.subarray(0, 8).equals(pngSignature), `${kind}/${format} is a PNG`);
  }
}

const transparentPng = await renderSocialCard({ title: 'Transparent card', theme: { transparent: true } });
const sampleCanvas = createCanvas(1080, 1080);
const sampleCtx = sampleCanvas.getContext('2d');
sampleCtx.drawImage(await loadImage(transparentPng), 0, 0);
assert.equal(sampleCtx.getImageData(20, 20, 1, 1).data[3], 0, 'untouched transparent corner retains alpha');
assert.ok(sampleCtx.getImageData(400, 400, 1, 1).data[3] > 0, 'text backing remains opaque enough for legibility');
const pressPng = await renderSocialCard({ kind: 'article', format: 'square', theme: { style: 'presse-immersive', transparent: true } });
const pressCanvas = createCanvas(1080, 1080);
const pressCtx = pressCanvas.getContext('2d');
pressCtx.drawImage(await loadImage(pressPng), 0, 0);
assert.equal(pressCtx.getImageData(500, 20, 1, 1).data[3], 0, 'press theme leaves upper photo area free of grid and pixels');
for (const style of ['sans-photo-blocs', 'sans-photo-minimal']) {
  const input = {
    kind: 'announcement', topic: 'Annonce', title: `Theme ${style}`, summary: 'A composition with no photo source.',
    url: 'https://example.com', networks: ['facebook', 'linkedin'], includeQr: false, theme: { style },
  };
  const png = await renderSocialCard({ ...input, image: transparentPng });
  const withoutImage = await renderSocialCard(input);
  assert.ok(png.subarray(0, 8).equals(pngSignature), `${style} renders as PNG`);
  assert.deepEqual(png, withoutImage, `${style} output ignores photo input entirely`);
}

const utilityCanvas = createCanvas(320, 160);
const ctx = utilityCanvas.getContext('2d');
assert.equal(renderQrCode(ctx, 'https://example.com', { x: 0, y: 0, width: 120, height: 120 }), true);
assert.equal(renderQrCode(ctx, buildQrPayload('vcard', { name: 'Ada Lovelace', email: 'ada@example.dz' }), { x: 130, y: 0, width: 120, height: 120 }), true, 'a vCard payload can be encoded as a QR matrix');
assert.equal(renderQrCode(ctx, buildQrPayload('wifi', { ssid: 'SARI Guest', security: 'nopass' }), { x: 0, y: 0, width: 120, height: 120 }), true, 'a Wi-Fi payload can be encoded as a QR matrix');
await renderLogo(ctx, null, { x: 130, y: 0, width: 48, height: 48 });
renderSocialIcons(ctx, ['facebook', 'x'], { x: 0, y: 125, width: 80, height: 30 });
ctx.font = '16px sans-serif';
assert.ok(wrapText(ctx, 'A long line that must wrap across multiple rows', 100, 2).at(-1).endsWith('…'));

const getResponse = await GET(new Request('https://cms.example/api/social-card?kind=article&format=landscape&title=Example&brand=SARI%20Atelier&logoScale=1.5&brandScale=1.25&url=https%3A%2F%2Fexample.com'));
assert.equal(getResponse.status, 200);
assert.equal(getResponse.headers.get('content-type'), 'image/png');
assert.equal(getResponse.headers.get('access-control-allow-origin'), '*');
assert.equal(getResponse.headers.get('x-image-width'), '1200');
assert.ok(Buffer.from(await getResponse.arrayBuffer()).subarray(0, 8).equals(pngSignature));
const editorialUrl = new URL('https://cms.example/api/social-card');
editorialUrl.searchParams.set('kind', 'article');
editorialUrl.searchParams.set('format', 'landscape');
editorialUrl.searchParams.set('width', '1200');
editorialUrl.searchParams.set('height', '630');
editorialUrl.searchParams.set('style', 'carte-editoriale');
editorialUrl.searchParams.set('title', 'Carte éditoriale');
editorialUrl.searchParams.set('brand', 'Solution SARI Système');
editorialUrl.searchParams.set('includeQr', 'true');
editorialUrl.searchParams.set('url', 'https://example.com/article');
editorialUrl.searchParams.set('qrPosition', 'bottom-left');
const editorialResponse = await GET(new Request(editorialUrl));
assert.equal(editorialResponse.status, 200, 'the editorial social card is available through the public image API');
assert.equal(editorialResponse.headers.get('x-image-width'), '1200');
assert.equal(editorialResponse.headers.get('x-image-height'), '630');
assert.ok(Buffer.from(await editorialResponse.arrayBuffer()).subarray(0, 8).equals(pngSignature));
const serviceControlUrl = new URL('https://cms.example/api/social-card');
serviceControlUrl.searchParams.set('style', 'carte-service');
serviceControlUrl.searchParams.set('kind', 'service');
serviceControlUrl.searchParams.set('icon', 'monitor');
serviceControlUrl.searchParams.set('number', '07');
serviceControlUrl.searchParams.set('title', 'Imagerie médicale');
const serviceControlResponse = await GET(new Request(serviceControlUrl));
assert.equal(serviceControlResponse.status, 200, 'custom service number and icon are accepted by the image API');
const productControlUrl = new URL('https://cms.example/api/social-card');
productControlUrl.searchParams.set('style', 'carte-produit');
productControlUrl.searchParams.set('kind', 'product');
productControlUrl.searchParams.set('title', 'Échographe portable');
productControlUrl.searchParams.set('priceLabel', 'Sur devis');
const productControlResponse = await GET(new Request(productControlUrl));
assert.equal(productControlResponse.status, 200, 'custom product price labels are accepted by the image API');
const compositionUrl = new URL('https://cms.example/api/social-card');
compositionUrl.searchParams.set('style', 'sans-photo-blocs');
compositionUrl.searchParams.set('kind', 'announcement');
compositionUrl.searchParams.set('title', 'Annonce sans photo');
compositionUrl.searchParams.set('includeQr', 'false');
compositionUrl.searchParams.set('themeConfig', JSON.stringify({ primary: 'rgb(15, 159, 110)', background: '#0B0D10' }));
const compositionResponse = await GET(new Request(compositionUrl));
assert.equal(compositionResponse.status, 200, 'new composition presets are accepted through the public API');
assert.ok(Buffer.from(await compositionResponse.arrayBuffer()).subarray(0, 8).equals(pngSignature));
const originalFetch = globalThis.fetch;
let mediaFetchCount = 0;
globalThis.fetch = async () => {
  mediaFetchCount += 1;
  return new Response(transparentPng, { headers: { 'content-type': 'image/png', 'content-length': String(transparentPng.length) } });
};
try {
  const mediaResponse = await GET(new Request('https://cms.example/api/social-card?kind=article&title=With%20photo&imageUrl=https%3A%2F%2Fimages.unsplash.com%2Fphoto-test'));
  assert.equal(mediaResponse.status, 200);
  assert.equal(mediaFetchCount, 1, 'allowlisted article photo is fetched once');
  assert.equal(mediaResponse.headers.get('cross-origin-resource-policy'), 'cross-origin');
} finally {
  globalThis.fetch = originalFetch;
}
const postResponse = await POST(new Request('https://cms.example/api/social-card', {
  method: 'POST', headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ kind: 'job', title: 'Designer', theme: { mode: 'light', background: '#fff' }, networks: ['linkedin'] }),
}));
assert.equal(postResponse.status, 200);
const optionsResponse = await OPTIONS(new Request('https://cms.example/api/social-card', { method: 'OPTIONS', headers: { origin: 'https://third-party.example' } }));
assert.equal(optionsResponse.status, 204);
console.log('Social card tests passed: 25 type/format combinations, 6 reference templates, editable service cards, DZD product prices, vCard/URL/e-mail/phone/SMS/Wi-Fi/text QR payloads, edge-to-edge output, and API GET/POST/CORS.');
