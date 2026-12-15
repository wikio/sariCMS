import assert from 'node:assert/strict';
import { GET } from '../app/api/social-slideshow/route.js';

const slides = [
  { t: 'Première slide </script><script>alert(1)</script>', d: 'Visuel de test', i: '/uploads/first.png' },
  { t: 'Deuxième slide', d: 'Suite', i: '/uploads/second.png' },
];
const query = new URLSearchParams({ slides: JSON.stringify(slides), width: '1080', height: '1350', transition: 'diagonal', themeConfig: JSON.stringify({ mode: 'light', background: '#E7F4F1', primary: '#0F9F6E' }), slideSeconds: '1.5', transitionSeconds: '0.4', randomTransitions: 'true', randomAmbiance: 'true', musicUrl: '/uploads/SND_music.mp3', effectUrl: '/uploads/SND_click.wav', audioLoop: 'true', audioVolume: '0.35', effectVolume: '0.55' });
const player = await GET(new Request(`https://example.test/api/social-slideshow?${query}`));
assert.equal(player.status, 200);
assert.match(player.headers.get('content-type') || '', /text\/html/);
assert.match(player.headers.get('content-security-policy') || '', /frame-ancestors \*/);
const html = await player.text();
assert.match(html, /data\.transition/);
assert.match(html, /diagonal/);
assert.match(html, /"randomAmbiance":true/);
assert.match(html, /"transitions":\["slide","cube"/);
assert.match(html, /"audioLoop":true/);
assert.match(html, /"audioVolume":0.35/);
assert.match(html, /"transitionSeconds":0.4/);
assert.match(html, /Activer le son/);
assert.match(html, /SND_music\.mp3/);
assert.match(html, /%23E7F4F1/);
assert.doesNotMatch(html, /<script>alert\(1\)<\/script>/);

const visualLayoutQuery = new URLSearchParams({
  slides: JSON.stringify(slides), mode: 'image', style: 'glass-article-simple',
  themeConfig: JSON.stringify({ visualLayout: { blocks: { title: false }, panelShape: 'square', panelPosition: 'center' } }),
});
const visualLayoutResponse = await GET(new Request(`https://example.test/api/social-slideshow?${visualLayoutQuery}`));
assert.equal(visualLayoutResponse.status, 302);
const visualCardLocation = new URL(visualLayoutResponse.headers.get('location'));
const forwardedVisualLayout = JSON.parse(visualCardLocation.searchParams.get('themeConfig'));
assert.equal(forwardedVisualLayout.visualLayout.blocks.title, false, 'saved block layout is forwarded to animated player cards');

const unsafeAudioQuery = new URLSearchParams({ slides: JSON.stringify(slides), musicUrl: 'javascript:alert(1)' });
const unsafeAudio = await GET(new Request(`https://example.test/api/social-slideshow?${unsafeAudioQuery}`));
assert.doesNotMatch(await unsafeAudio.text(), /javascript:alert/);

const imageQuery = new URLSearchParams({ mode: 'image', slides: JSON.stringify(slides), width: '1200', height: '630' });
const image = await GET(new Request(`https://example.test/api/social-slideshow?${imageQuery}`));
assert.equal(image.status, 302);
assert.match(image.headers.get('location') || '', /\/api\/social-card\?/);

const invalid = await GET(new Request('https://example.test/api/social-slideshow?slides=invalid'));
assert.equal(invalid.status, 400);
console.log('Social slideshow API tests passed.');
