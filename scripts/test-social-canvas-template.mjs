import assert from 'node:assert/strict';
import { createSocialCanvasTemplate } from '../lib/canvas/social-template.ts';

const design = {
  id: 'demo-modele', name: 'Modèle exemple', style: 'glass-event',
  colors: { background: '#0B6470', primary: '#169EC9', secondary: '#0F9F6E', accent: '#C6DA34', foreground: '#FFFFFF' },
  layout: {
    blocks: { image: true, logo: true, title: true, summary: true, topic: true, metadata: true },
    panelPosition: 'bottom-left', summaryPosition: 'auto', logoPosition: 'top-right',
    textAlign: 'start', panelShape: 'rounded', panelOpacity: 0.58, titleScale: 1, summaryScale: 1,
  },
  variants: [], updatedAt: '',
};

const template = createSocialCanvasTemplate(design, { key: 'studio:post-carre', label: 'Carré', width: 1080, height: 1080 });
assert.equal(template.sariStudio.width, 1080);
assert.equal(template.sariStudio.height, 1080);
assert.ok(template.objects.length >= 9, 'l’exemple doit contenir une composition et des calques éditables');
assert.equal(template.objects.filter((object) => object.type === 'image').length, 2, 'la photo et le logo sont de vrais objets image');
for (const slot of ['image', 'logo', 'title', 'summary', 'topic', 'metadata']) {
  assert.ok(template.objects.some((object) => object.slotId === slot), `zone éditable manquante : ${slot}`);
}
assert.ok(template.objects.some((object) => object.type === 'circle' || object.type === 'rect'), 'les formes décoratives doivent être éditables');

const reduced = createSocialCanvasTemplate({
  ...design,
  layout: { ...design.layout, blocks: { ...design.layout.blocks, image: false, logo: false, topic: false, metadata: false }, panelShape: 'square', panelOpacity: 0.3 },
}, { key: 'publisher:wide', label: 'Bannière', width: 1600, height: 640 });
assert.equal(reduced.sariStudio.width, 1600);
assert.equal(reduced.objects.find((object) => object.slotId === 'image')?.visible, false, 'l’image désactivée doit rester masquée et éditable');
assert.ok(!reduced.objects.some((object) => object.slotId === 'logo' || object.slotId === 'topic' || object.slotId === 'metadata'));
assert.ok(reduced.objects.some((object) => object.slotId === 'title'));
assert.ok(reduced.objects.some((object) => object.name === 'Panneau · square'));
console.log('Social Canvas starter tests passed: visible image/logo/title/summary/topic/date and decoration layers, dimensions, visibility and layout settings.');
