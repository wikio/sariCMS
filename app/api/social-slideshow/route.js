export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const TRANSITIONS = new Set(['slide', 'cube', 'grid', 'pixel', 'fade', 'zoom', 'wipe', 'flip', 'rotate', 'blur', 'diagonal', 'bars']);
const clamp = (value, min, max, fallback) => Number.isFinite(Number(value)) ? Math.max(min, Math.min(max, Number(value))) : fallback;

function readSlides(search) {
  try {
    const raw = search.get('slides') || '[]';
    if (raw.length > 24_000) return [];
    const value = JSON.parse(raw);
    if (!Array.isArray(value)) return [];
    return value.slice(0, 12).filter((slide) => slide && typeof slide === 'object').map((slide) => ({
      title: String(slide.title ?? slide.t ?? '').slice(0, 240),
      description: String(slide.description ?? slide.d ?? '').slice(0, 1200),
      imageUrl: typeof (slide.imageUrl ?? slide.i) === 'string' ? String(slide.imageUrl ?? slide.i).slice(0, 2048) : '',
    }));
  } catch { return []; }
}

function cardUrl(requestUrl, slide, width, height, kind, style) {
  const url = new URL('/api/social-card', requestUrl);
  const params = url.searchParams;
  params.set('kind', kind);
  params.set('format', 'custom');
  params.set('width', String(width));
  params.set('height', String(height));
  params.set('style', style);
  params.set('title', slide.title);
  params.set('summary', slide.description);
  params.set('brand', 'SARI');
  params.set('showLogo', 'true');
  params.set('includeQr', 'false');
  if (slide.imageUrl) params.set('imageUrl', slide.imageUrl);
  return `${url.pathname}${url.search}`;
}

function jsonForScript(value) {
  const escapeChar = (character) => `${String.fromCharCode(92)}u${character.charCodeAt(0).toString(16).padStart(4, '0')}`;
  return JSON.stringify(value).replace(/[<>&]/g, escapeChar)
    .split(String.fromCharCode(0x2028)).join(`${String.fromCharCode(92)}u2028`)
    .split(String.fromCharCode(0x2029)).join(`${String.fromCharCode(92)}u2029`);
}

export async function GET(request) {
  const url = new URL(request.url);
  const slides = readSlides(url.searchParams);
  if (!slides.length) return Response.json({ error: 'Ajoutez au moins une diapositive valide.' }, { status: 400, headers: { 'Cache-Control': 'no-store' } });
  const width = clamp(url.searchParams.get('width'), 320, 2560, 1280);
  const height = clamp(url.searchParams.get('height'), 320, 2560, 720);
  const style = String(url.searchParams.get('style') || 'glass-article-simple').slice(0, 48);
  const requestedKind = url.searchParams.get('kind');
  const kind = ['article', 'event', 'product'].includes(requestedKind) ? requestedKind : 'article';
  const mode = url.searchParams.get('mode') === 'image' ? 'image' : 'player';
  if (mode === 'image') return Response.redirect(new URL(cardUrl(request.url, slides[0], width, height, kind, style), request.url), 302);

  const requestedTransition = String(url.searchParams.get('transition') || 'slide');
  const transition = TRANSITIONS.has(requestedTransition) ? requestedTransition : 'slide';
  const slideSeconds = clamp(url.searchParams.get('slideSeconds'), 2, 30, 4);
  const cards = slides.map((slide) => cardUrl(request.url, slide, width, height, kind, style));
  const scriptData = jsonForScript({ cards, transition, slideSeconds });
  const html = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Diaporama social SARI</title><style>
    *{box-sizing:border-box}html,body{margin:0;width:100%;height:100%;background:#071b34;color:#fff;font-family:Arial,sans-serif;overflow:hidden}.stage{position:relative;width:100vw;height:100vh;display:grid;place-items:center}.slide{position:absolute;max-width:100%;max-height:100%;width:100vw;height:100vh;object-fit:contain;opacity:0;transform:translateX(8%) scale(.96);transition:opacity .8s ease,transform .8s ease,filter .8s ease,clip-path .8s ease;filter:blur(2px);clip-path:inset(0 0 0 100%);border:0}.slide.active{opacity:1;transform:translateX(0) scale(1);filter:none;clip-path:inset(0 0 0 0)}.slide.active.out{opacity:0;transform:translateX(-8%) scale(.96)}.slide[data-effect="fade"]{clip-path:none}.slide[data-effect="cube"]{transform:perspective(1200px) rotateY(70deg) scale(.85);transform-origin:center}.slide[data-effect="cube"].active{transform:perspective(1200px) rotateY(0) scale(1)}.slide[data-effect="grid"]{clip-path:polygon(0 0,0 0,0 100%,0 100%)}.slide[data-effect="grid"].active{clip-path:polygon(0 0,100% 0,100% 100%,0 100%)}.slide[data-effect="pixel"]{filter:blur(18px);transform:scale(1.08)}.slide[data-effect="pixel"].active{filter:none;transform:scale(1)}.slide[data-effect="flip"]{transform:perspective(1200px) rotateY(85deg) scale(.82)}.slide[data-effect="flip"].active{transform:perspective(1200px) rotateY(0) scale(1)}.slide[data-effect="rotate"]{transform:rotate(-16deg) scale(.78);filter:blur(8px)}.slide[data-effect="rotate"].active{transform:rotate(0) scale(1);filter:none}.slide[data-effect="blur"]{filter:blur(24px);transform:scale(1.06)}.slide[data-effect="blur"].active{filter:none;transform:scale(1)}.slide[data-effect="wipe"]{clip-path:inset(0 100% 0 0)}.slide[data-effect="wipe"].active{clip-path:inset(0 0 0 0)}.slide[data-effect="diagonal"]{clip-path:polygon(0 0,0 0,0 0)}.slide[data-effect="diagonal"].active{clip-path:polygon(0 0,100% 0,100% 100%,0 100%)}.slide[data-effect="bars"]{clip-path:inset(0 100% 0 0)}.slide[data-effect="bars"].active{clip-path:inset(0 0 0 0)}.hint{position:fixed;right:12px;bottom:10px;padding:5px 9px;border-radius:999px;background:#071b34aa;font-size:11px;opacity:.72}
    </style></head><body><main class="stage"><img class="slide active" id="a" alt="Diapositive du diaporama"><img class="slide" id="b" alt="Diapositive du diaporama"><span class="hint">Diaporama · SARI</span></main><script>
    const data=${scriptData};const imgs=[document.getElementById('a'),document.getElementById('b')];let current=0;let slot=0;
    imgs.forEach((img)=>img.dataset.effect=data.transition);
    function show(index){const incoming=1-slot;imgs[incoming].classList.remove('active','out');imgs[incoming].src=data.cards[index];imgs[incoming].dataset.effect=data.transition;imgs[incoming].onload=()=>{requestAnimationFrame(()=>{imgs[slot].classList.add('out');imgs[incoming].classList.add('active');setTimeout(()=>{imgs[slot].classList.remove('active','out');slot=incoming;current=index;},850);});};}
    imgs[0].src=data.cards[0];imgs[0].onload=()=>{setInterval(()=>show((current+1)%data.cards.length),data.slideSeconds*1000);};
    </script></body></html>`;
  return new Response(html, { status: 200, headers: {
    'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; frame-ancestors *",
    'Referrer-Policy': 'no-referrer',
  } });
}
