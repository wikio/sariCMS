export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const TRANSITIONS = ['slide', 'cube', 'grid', 'pixel', 'fade', 'zoom', 'wipe', 'flip', 'rotate', 'blur', 'diagonal', 'bars'];
const TRANSITION_SET = new Set(TRANSITIONS);
const PALETTES = [
  { mode: 'dark', background: '#071B34', primary: '#169EC9', secondary: '#0F9F6E', accent: '#0F9F6E', foreground: '#FFFFFF' },
  { mode: 'light', background: '#E7F4F1', primary: '#0F9F6E', secondary: '#169EC9', accent: '#169EC9', foreground: '#102B3A' },
  { mode: 'dark', background: '#10172B', primary: '#496BC8', secondary: '#19A77B', accent: '#19A77B', foreground: '#FFFFFF' },
  { mode: 'dark', background: '#251A2D', primary: '#F28D62', secondary: '#C6DA34', accent: '#C6DA34', foreground: '#FFFFFF' },
];
const clamp = (value, min, max, fallback) => value == null || value === '' || !Number.isFinite(Number(value)) ? fallback : Math.max(min, Math.min(max, Number(value)));
const bool = (value) => ['true', '1', 'yes', 'on'].includes(String(value || '').toLowerCase());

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

function safeThemeConfig(search, style) {
  let requested = {};
  try {
    const raw = search.get('themeConfig') || '';
    if (raw.length <= 2_000) requested = JSON.parse(raw);
  } catch { /* use the default social palette */ }
  const color = (value, fallback) => /^#(?:[\da-f]{3}|[\da-f]{4}|[\da-f]{6}|[\da-f]{8})$/i.test(String(value || '')) ? String(value) : fallback;
  return {
    style,
    mode: requested.mode === 'light' ? 'light' : 'dark',
    background: color(requested.background, PALETTES[0].background),
    primary: color(requested.primary, PALETTES[0].primary),
    secondary: color(requested.secondary, PALETTES[0].secondary),
    accent: color(requested.accent, PALETTES[0].accent),
    foreground: color(requested.foreground, PALETTES[0].foreground),
    visualLayout: requested.visualLayout && typeof requested.visualLayout === 'object' ? requested.visualLayout : null,
    glassLogoPanel: false,
  };
}

function safeMediaUrl(value, requestUrl) {
  const raw = String(value || '').trim();
  if (!raw || raw.length > 2048) return '';
  try {
    const parsed = new URL(raw, requestUrl);
    if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password) return '';
    return parsed.href;
  } catch { return ''; }
}

function cardUrl(requestUrl, slide, width, height, kind, style, theme, canvasTemplateId = '') {
  const url = new URL('/api/social-card', requestUrl);
  const params = url.searchParams;
  params.set('kind', kind);
  params.set('format', 'custom');
  params.set('width', String(width));
  params.set('height', String(height));
  params.set('style', style);
  params.set('themeConfig', JSON.stringify(theme));
  params.set('title', slide.title);
  params.set('summary', slide.description);
  params.set('brand', 'SARI');
  params.set('showLogo', 'true');
  params.set('includeQr', 'false');
  if (/^[a-z0-9][a-z0-9-]{1,63}$/.test(canvasTemplateId)) params.set('canvasTemplateId', canvasTemplateId);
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
  const canvasTemplateId = String(url.searchParams.get('canvasTemplateId') || '').slice(0, 64);
  const requestedKind = url.searchParams.get('kind');
  const kind = ['article', 'event', 'product'].includes(requestedKind) ? requestedKind : 'article';
  const mode = url.searchParams.get('mode') === 'image' ? 'image' : 'player';
  const selectedTheme = safeThemeConfig(url.searchParams, style);
  if (mode === 'image') return Response.redirect(new URL(cardUrl(request.url, slides[0], width, height, kind, style, selectedTheme, canvasTemplateId), request.url), 302);

  const requestedTransition = String(url.searchParams.get('transition') || 'slide');
  const transition = TRANSITION_SET.has(requestedTransition) ? requestedTransition : 'slide';
  const randomTransitions = bool(url.searchParams.get('randomTransitions'));
  const randomAmbiance = bool(url.searchParams.get('randomAmbiance'));
  const slideSeconds = clamp(url.searchParams.get('slideSeconds'), 0.5, 60, 3);
  const transitionSeconds = clamp(url.searchParams.get('transitionSeconds'), 0.2, 3, 0.8);
  const themes = randomAmbiance
    ? [selectedTheme, ...PALETTES.map((palette) => ({ ...palette, style }))]
    : [selectedTheme];
  const cards = slides.map((slide) => themes.map((theme) => cardUrl(request.url, slide, width, height, kind, style, theme, canvasTemplateId)));
  const data = {
    cards,
    transition,
    transitions: randomTransitions ? TRANSITIONS : [transition],
    randomAmbiance,
    slideSeconds,
    transitionSeconds,
    musicUrl: safeMediaUrl(url.searchParams.get('musicUrl'), request.url),
    effectUrl: safeMediaUrl(url.searchParams.get('effectUrl'), request.url),
    audioLoop: bool(url.searchParams.get('audioLoop')),
    audioVolume: clamp(url.searchParams.get('audioVolume'), 0, 1, 0.65),
    effectVolume: clamp(url.searchParams.get('effectVolume'), 0, 1, 0.8),
  };
  const scriptData = jsonForScript(data);
  const html = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Diaporama social SARI</title><style>
    *{box-sizing:border-box}html,body{margin:0;width:100%;height:100%;background:#071b34;color:#fff;font-family:Arial,sans-serif;overflow:hidden}.stage{position:relative;width:100vw;height:100vh;display:grid;place-items:center}.slide{position:absolute;max-width:100%;max-height:100%;width:100vw;height:100vh;object-fit:contain;opacity:0;transform:translateX(8%) scale(.96);transition:opacity .8s ease,transform .8s ease,filter .8s ease,clip-path .8s ease;filter:blur(2px);clip-path:inset(0 0 0 100%);border:0}.slide.active{opacity:1;transform:translateX(0) scale(1);filter:none;clip-path:inset(0 0 0 0)}.slide.active.out{opacity:0;transform:translateX(-8%) scale(.96)}.slide[data-effect="fade"]{clip-path:none}.slide[data-effect="cube"]{transform:perspective(1200px) rotateY(70deg) scale(.85);transform-origin:center}.slide[data-effect="cube"].active{transform:perspective(1200px) rotateY(0) scale(1)}.slide[data-effect="grid"]{clip-path:polygon(0 0,0 0,0 100%,0 100%)}.slide[data-effect="grid"].active{clip-path:polygon(0 0,100% 0,100% 100%,0 100%)}.slide[data-effect="pixel"]{filter:blur(18px);transform:scale(1.08)}.slide[data-effect="pixel"].active{filter:none;transform:scale(1)}.slide[data-effect="flip"]{transform:perspective(1200px) rotateY(85deg) scale(.82)}.slide[data-effect="flip"].active{transform:perspective(1200px) rotateY(0) scale(1)}.slide[data-effect="rotate"]{transform:rotate(-16deg) scale(.78);filter:blur(8px)}.slide[data-effect="rotate"].active{transform:rotate(0) scale(1);filter:none}.slide[data-effect="blur"]{filter:blur(24px);transform:scale(1.06)}.slide[data-effect="blur"].active{filter:none;transform:scale(1)}.slide[data-effect="wipe"]{clip-path:inset(0 100% 0 0)}.slide[data-effect="wipe"].active{clip-path:inset(0 0 0 0)}.slide[data-effect="diagonal"]{clip-path:polygon(0 0,0 0,0 0)}.slide[data-effect="diagonal"].active{clip-path:polygon(0 0,100% 0,100% 100%,0 100%)}.slide[data-effect="bars"]{clip-path:inset(0 100% 0 0)}.slide[data-effect="bars"].active{clip-path:inset(0 0 0 0)}.hint{position:fixed;right:12px;bottom:80px;padding:5px 9px;border-radius:999px;background:#071b34aa;font-size:11px;opacity:.72}.sound{position:fixed;z-index:5;left:12px;bottom:12px;display:flex;align-items:center;gap:8px;padding:8px 12px;border:1px solid #ffffff55;border-radius:12px;background:#071b34dd;color:white;font:inherit}.sound button{border:0;border-radius:8px;background:#169ec9;color:white;padding:8px 12px;font:inherit;cursor:pointer}.sound audio{max-width:min(42vw,320px);height:34px}.sound[hidden]{display:none}
    </style></head><body><main class="stage"><img class="slide active" id="a" alt="Diapositive du diaporama"><img class="slide" id="b" alt="Diapositive du diaporama"><span class="hint">Diaporama · SARI</span><div class="sound" id="soundPanel" hidden><button id="soundButton" type="button">Activer le son</button><audio id="music" controls></audio><span id="soundStatus" aria-live="polite">Cliquez pour démarrer l’audio</span></div></main><script>
    const data=${scriptData};const imgs=[document.getElementById('a'),document.getElementById('b')];let current=0;let slot=0;let soundEnabled=false;
    const music=document.getElementById('music');const effect=data.effectUrl?new Audio(data.effectUrl):null;const soundPanel=document.getElementById('soundPanel');const soundButton=document.getElementById('soundButton');const soundStatus=document.getElementById('soundStatus');
    if(data.musicUrl||data.effectUrl){soundPanel.hidden=false;music.hidden=!data.musicUrl;if(data.musicUrl){music.src=data.musicUrl;music.loop=data.audioLoop;music.volume=data.audioVolume;}else{music.remove();soundButton.textContent='Activer les effets';}if(effect)effect.volume=data.effectVolume;}
    function startSound(){soundEnabled=true;soundButton.textContent='Son activé';soundStatus.textContent='Audio activé';if(data.musicUrl)music.play().catch(()=>{soundEnabled=false;soundStatus.textContent='Touchez le bouton pour démarrer le son';soundButton.textContent='Activer le son';});}
    soundButton.addEventListener('click',startSound);music.addEventListener('play',()=>{soundEnabled=true;soundStatus.textContent='Audio activé';});
    function playEffect(){if(soundEnabled&&effect){effect.currentTime=0;effect.play().catch(()=>undefined);}}
    function show(index){const incoming=1-slot;const effectName=data.transitions[Math.floor(Math.random()*data.transitions.length)];const themeIndex=data.randomAmbiance?Math.floor(Math.random()*data.cards[index].length):0;imgs[incoming].classList.remove('active','out');imgs[incoming].dataset.effect=effectName;imgs[incoming].style.transitionDuration=data.transitionSeconds+'s';imgs[incoming].src=data.cards[index][themeIndex];imgs[incoming].onload=()=>{requestAnimationFrame(()=>{imgs[slot].style.transitionDuration=data.transitionSeconds+'s';imgs[slot].classList.add('out');imgs[incoming].classList.add('active');playEffect();window.setTimeout(()=>{imgs[slot].classList.remove('active','out');slot=incoming;current=index;window.setTimeout(advance,data.slideSeconds*1000);},data.transitionSeconds*1000);});};}
    function advance(){show((current+1)%data.cards.length);}
    imgs.forEach((img)=>{img.dataset.effect=data.transition;img.style.transitionDuration=data.transitionSeconds+'s';});
    imgs[0].src=data.cards[0][0];imgs[0].onload=()=>{window.setTimeout(advance,data.slideSeconds*1000);};
    </script></body></html>`;
  return new Response(html, { status: 200, headers: {
    'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'none'; img-src 'self' data: https: http:; media-src 'self' https: http: blob:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; frame-ancestors *",
    'Referrer-Policy': 'no-referrer',
  } });
}
