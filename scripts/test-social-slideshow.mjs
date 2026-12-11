import assert from 'node:assert/strict';
import { GET } from '../app/api/social-slideshow/route.js';

const slides = [
  { t: 'Première slide </script><script>alert(1)</script>', d: 'Visuel de test', i: '/uploads/first.png' },
  { t: 'Deuxième slide', d: 'Suite', i: '/uploads/second.png' },
];
const query = new URLSearchParams({ slides: JSON.stringify(slides), width: '1080', height: '1350', transition: 'diagonal' });
const player = await GET(new Request(`https://example.test/api/social-slideshow?${query}`));
assert.equal(player.status, 200);
assert.match(player.headers.get('content-type') || '', /text\/html/);
assert.match(player.headers.get('content-security-policy') || '', /frame-ancestors \*/);
const html = await player.text();
assert.match(html, /data\.transition/);
assert.match(html, /diagonal/);
assert.doesNotMatch(html, /<script>alert\(1\)<\/script>/);

const imageQuery = new URLSearchParams({ mode: 'image', slides: JSON.stringify(slides), width: '1200', height: '630' });
const image = await GET(new Request(`https://example.test/api/social-slideshow?${imageQuery}`));
assert.equal(image.status, 302);
assert.match(image.headers.get('location') || '', /\/api\/social-card\?/);

const invalid = await GET(new Request('https://example.test/api/social-slideshow?slides=invalid'));
assert.equal(invalid.status, 400);
console.log('Social slideshow API tests passed.');
