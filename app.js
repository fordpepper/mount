'use strict';
const VER = '2.5.0';
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
const fmt = s => { s = Math.max(0, Math.round(s || 0)); return `${s / 60 | 0}:${String(s % 60).padStart(2, '0')}`; };
const num = n => Math.round(n).toLocaleString('en');
const cmp = (a, b) => String(a || '').localeCompare(String(b || ''), undefined, { sensitivity: 'base', numeric: true });
const ico = (id, cls = '') => `<svg class="${cls}"><use href="#i-${id}"/></svg>`;
const sha = async buf => hex(await crypto.subtle.digest('SHA-256', buf));
const ua = navigator.userAgent;

// show: what is tucked away until you turn it on in Settings. lk: how liked things look (heart, glow or off)
const cfg = Object.assign({ theme: 'system', auto: true, shuffle: false, full: false, nums: false, lens: false, wart: false, dots: false, lk: 'heart' }, JSON.parse(localStorage.getItem('mount') || '{}'));
cfg.dev ||= Math.random().toString(36).slice(2, 10);
cfg.host ||= /Android/.test(ua) ? 'Phone' : /iPhone|iPad/.test(ua) ? 'iPhone' : /Mac/.test(ua) ? 'Mac' : /Win/.test(ua) ? 'Windows PC' : 'Linux PC';
const save = () => localStorage.setItem('mount', JSON.stringify(cfg));
save();

const S = { tracks: new Map(), albums: new Map(), plays: [], pids: new Map(), devs: {}, urls: new Map(), t2a: new Map(), last: new Map(),
  queue: [], qi: -1, qe: 0, src: null, play: null, pages: [], layers: [], cov: new Set() };
// names without the parts in ( ) and [ ], unless full titles are on
const nm = s => {
  s = String(s ?? ''); if (cfg.full) return s;
  let c = s, o; do { o = c; c = c.replace(/\s*(\([^()]*\)|\[[^[\]]*\])/g, ''); } while (c !== o);
  c = c.replace(/\s+-\s*$/, '').trim(); return c || s;
};
const au = $('#au');
const reduce = matchMedia('(prefers-reduced-motion: reduce)');
const EASE = 'cubic-bezier(.2,.8,.2,1)', MOVE = () => reduce.matches ? 120 : 280, FAST = 140;

/* ---------- library index ---------- */
const liveAlbums = () => [...S.albums.values()].filter(a => !a.deleted);
const albumOf = id => S.t2a.get(id);
function reindex() {
  S.t2a.clear();
  for (const a of liveAlbums()) for (const t of a.tracks) S.t2a.set(t, a);
  S.last.clear();
  for (const p of S.plays) { const a = albumOf(p.t); if (a && p.s > (S.last.get(a.id) || 0)) S.last.set(a.id, p.s); }
}
const albumTracks = a => a.tracks.map(id => S.tracks.get(id)).filter(t => t && !t.deleted);
function wallOrder() {
  const lp = a => S.last.get(a.id) || 0;
  return liveAlbums().sort((x, y) => (y.pinned || 0) - (x.pinned || 0) || (lp(y) ? 1 : 0) - (lp(x) ? 1 : 0) || lp(y) - lp(x) || y.added - x.added);
}
async function url(name) {
  if (S.urls.has(name)) return S.urls.get(name);
  try { const u = URL.createObjectURL(await DB.file(name, 'covers')); S.urls.set(name, u); return u; } catch { return ''; }
}
function hsl2hex(h, s, l) {
  s /= 100; l /= 100; const k = n => (n + h / 30) % 12, a = s * Math.min(l, 1 - l);
  return '#' + [0, 8, 4].map(n => Math.round(255 * (l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1)))).toString(16).padStart(2, '0')).join('');
}
const lum = h => { const [r, g, b] = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(c => c <= .03928 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b; };
const onTint = h => lum(h) > .36 ? '#15171C' : '#FFFFFF';
// second gradient colour when a cover gave only one: the tint, a little deeper (or lighter, for light tints)
const shade = (h, f = .32) => { const k = onTint(h) === '#FFFFFF' ? 0 : 255; return '#' + [1, 3, 5].map(i => Math.round(parseInt(h.slice(i, i + 2), 16) * (1 - f) + k * f).toString(16).padStart(2, '0')).join(''); };
/* ---------- covers ----------
   An album shows its own cover, or a generated one: a style, a seed and optional text. Only those three are stored
   (and synced), so every device draws the same picture. Albums without a cover file get one automatically. */
const STYLES = ['bloom', 'bands', 'grid', 'rings', 'waves', 'sun'];
const rng = n => () => { n = n + 0x6D2B79F5 | 0; let t = Math.imul(n ^ n >>> 15, 1 | n); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
function genCols(n) {
  const r = rng(n * 7 + 3), R = (a, b) => a + r() * (b - a), h = r() * 360, d = [28, 42, 150, 180, 210][r() * 5 | 0], H = v => (v % 360 + 360) % 360;
  return [hsl2hex(H(h), R(58, 80), R(40, 56)), hsl2hex(H(h + d), R(70, 92), R(56, 70)), hsl2hex(H(h - d * .6), R(55, 80), R(20, 34)), hsl2hex(H(h + d * 1.5), R(45, 75), R(82, 90))];
}
const genPal = g => { const c = genCols(g.n); return [c[0], onTint(c[1]) === onTint(c[0]) ? c[1] : shade(c[0])]; };
const DRAW = {
  bloom(x, W, r, c) {
    x.fillStyle = c[0]; x.fillRect(0, 0, W, W);
    for (let i = 0; i < 4; i++) {
      const cx = r() * W, cy = r() * W, rad = W * (.45 + r() * .5), col = c[1 + i % 3], g = x.createRadialGradient(cx, cy, 0, cx, cy, rad);
      g.addColorStop(0, col); g.addColorStop(1, col + '00'); x.fillStyle = g; x.fillRect(0, 0, W, W);
    }
  },
  bands(x, W, r, c) {
    x.fillStyle = c[0]; x.fillRect(0, 0, W, W); x.save(); x.translate(W / 2, W / 2); x.rotate([0, .25, -.25, .5][r() * 4 | 0] * Math.PI);
    for (let y = -W, i = 0; y < W; i++) { const h = W * (.04 + r() * .2); x.fillStyle = c[i % 4]; x.fillRect(-W, y, 2 * W, h + 1); y += h; }
    x.restore();
  },
  grid(x, W, r, c) {
    const n = 2 + (r() * 3 | 0), s = W / n;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const X = i * s, Y = j * s, a = r() * 4 | 0, k = r() * 4 | 0;
      x.save(); x.beginPath(); x.rect(X, Y, s + 1, s + 1); x.clip();
      x.fillStyle = c[a]; x.fillRect(X, Y, s + 1, s + 1); x.fillStyle = c[(a + 1 + (r() * 3 | 0)) % 4]; x.beginPath();
      if (k === 0) x.arc(X + s / 2, Y + s / 2, s * .38, 0, 7);
      else if (k === 1) { const cx = X + (r() < .5 ? 0 : s), cy = Y + (r() < .5 ? 0 : s); x.moveTo(cx, cy); x.arc(cx, cy, s, 0, 7); }
      else if (k === 2) x.arc(X + s / 2, Y + s, s / 2, Math.PI, 0);
      else { x.moveTo(X, Y); x.lineTo(X + s, Y + s); x.lineTo(X, Y + s); }
      x.fill(); x.restore();
    }
  },
  rings(x, W, r, c) {
    const cx = W * (.55 + r() * .5), cy = W * (.55 + r() * .5);
    for (let rad = W * 1.6, i = 0; rad > 0; i++) { x.fillStyle = c[i % 4]; x.beginPath(); x.arc(cx, cy, rad, 0, 7); x.fill(); rad -= W * (.05 + r() * .12); }
  },
  waves(x, W, r, c) {
    x.fillStyle = c[3]; x.fillRect(0, 0, W, W);
    const n = 4 + (r() * 3 | 0);
    for (let i = 0; i < n; i++) {
      const base = W * (.12 + i * .88 / n), A = W * (.03 + r() * .08), f = (1 + r() * 2.5) * Math.PI * 2 / W, ph = r() * 7;
      x.fillStyle = c[i % 3]; x.beginPath(); x.moveTo(0, W);
      for (let X = 0; X <= W + 1; X += W / 64) x.lineTo(X, base + Math.sin(X * f + ph) * A);
      x.lineTo(W, W); x.fill();
    }
  },
  sun(x, W, r, c) {
    const g = x.createLinearGradient(0, 0, 0, W); g.addColorStop(0, c[3]); g.addColorStop(1, c[1]); x.fillStyle = g; x.fillRect(0, 0, W, W);
    const cx = W * (.3 + r() * .4), hz = W * (.55 + r() * .15), rad = W * (.2 + r() * .16);
    x.fillStyle = c[0]; x.beginPath(); x.arc(cx, hz, rad, 0, 7); x.fill();
    x.fillStyle = c[2]; x.fillRect(0, hz, W, W - hz);
    x.fillStyle = c[0]; x.globalAlpha = .55;
    for (let i = 1, y = hz + W * .03; y < W; i++) { x.fillRect(0, y, W, W * .007 * i); y += W * (.012 * i + .02); }
    x.globalAlpha = 1;
  },
};
// text sits in the bottom-right corner, as large as fits in four lines; dark or light, whichever reads on the picture
function genText(x, W, txt) {
  txt = String(txt || '').trim(); if (!txt) return;
  const P = W * .08, maxW = W - 2 * P, words = txt.split(/\s+/);
  let fs = W * .2, lines;
  if ('letterSpacing' in x) x.letterSpacing = '-0.02em';
  for (;;) {
    x.font = `800 ${fs}px Figtree, system-ui, sans-serif`; lines = [];
    let cur = '';
    for (const w of words) { const t = cur ? cur + ' ' + w : w; if (cur && x.measureText(t).width > maxW) { lines.push(cur); cur = w; } else cur = t; }
    lines.push(cur);
    if (fs < W * .06 || (lines.length <= 4 && lines.length * fs <= W * .62 && lines.every(l => x.measureText(l).width <= maxW))) break;
    fs *= .9;
  }
  const top = Math.max(0, W - P - lines.length * fs), d = x.getImageData(P | 0, top | 0, maxW | 0, Math.max(1, W - P - top) | 0).data;
  let L = 0; for (let i = 0; i < d.length; i += 16) L += .2126 * d[i] + .7152 * d[i + 1] + .0722 * d[i + 2];
  const light = L / (d.length / 16) / 255 > .6;
  x.fillStyle = light ? '#15171C' : '#FFFFFF'; x.shadowColor = light ? '#FFFFFF40' : '#00000040'; x.shadowBlur = W * .03;
  x.textAlign = 'right'; x.textBaseline = 'alphabetic';
  lines.forEach((l, i) => x.fillText(l, W - P, W - P - fs * .2 - (lines.length - 1 - i) * fs));
  x.shadowBlur = 0;
}
function genDraw(x, W, g) { (DRAW[g.s] || DRAW.bloom)(x, W, rng(g.n), genCols(g.n)); genText(x, W, g.x); }
const GEN = new Map(), GENU = new Map(), FONT = document.fonts.load('800 40px Figtree').catch(() => {});
const genKey = (g, z) => `${g.s}|${g.n}|${g.x || ''}|${z}`;
function genURL(g, z) {
  const k = genKey(g, z);
  if (!GEN.has(k)) GEN.set(k, FONT.then(() => {
    const c = document.createElement('canvas'); c.width = c.height = z; genDraw(c.getContext('2d'), z, g);
    return new Promise(ok => c.toBlob(ok, 'image/jpeg', .9));
  }).then(b => { const o = { b, u: URL.createObjectURL(b) }; GENU.set(k, o.u); return o; }));
  return GEN.get(k);
}
const hasCover = a => !!a?.cover && S.cov.has(a.id + '-320.jpg');
const hasPic = a => !!a?.pic && S.cov.has(`t${a.pic}-320.jpg`);
const defGen = a => ({ s: STYLES[parseInt(a.id.slice(0, 6), 16) % STYLES.length], n: parseInt(a.id.slice(6, 14), 16) | 0, x: nm(a.name) });
const effGen = a => a && !hasPic(a) ? a.gen || (hasCover(a) ? null : defGen(a)) : null;
const albumPal = a => { if (hasPic(a) && a.ptint) return a.ptint; const g = effGen(a); return g ? genPal(g) : a?.tint ? [a.tint, a.tint2 || shade(a.tint)] : null; };
const songPal = t => t?.art && t.tint && S.cov.has(`t${t.art}-320.jpg`) ? [t.tint, t.tint2 || shade(t.tint)] : albumPal(albumOf(t?.id));
const img = (attrs, src, cls) => `<img class="cv ${cls}" ${attrs} src="${src || ''}" alt="" draggable="false">`;
function cover(a, size, cls = '') {
  if (hasPic(a)) { const n = `t${a.pic}-${size}.jpg`; return img(`data-cv="${n}"`, S.urls.get(n), cls); }
  const g = effGen(a);
  if (g) return img(`data-g="${a.id}" data-z="${size}"`, GENU.get(genKey(g, size)), cls);
  if (a) { const n = `${a.id}-${size}.jpg`; return img(`data-cv="${n}"`, S.urls.get(n), cls); }
  return `<div class="cv ${cls}"></div>`;
}
// a song's own cover (embedded art), else its album's
function songCover(t, size, cls = '') {
  const n = `t${t?.art}-${size}.jpg`;
  return t?.art && S.cov.has(n) ? img(`data-cv="${n}"`, S.urls.get(n), cls) : cover(albumOf(t?.id), size, cls);
}
// the picture itself, for the lock screen and the uptime image
const coverFile = (a, z) => hasPic(a) ? `t${a.pic}-${z}.jpg` : `${a.id}-${z}.jpg`;
const coverBlob = async (a, z) => { const g = effGen(a); return g ? (await genURL(g, z)).b : DB.file(coverFile(a, z), 'covers'); };
const coverURL = async (a, z) => { const g = effGen(a); return g ? (await genURL(g, z)).u : url(coverFile(a, z)); };
function hydrate(root) {
  for (const im of $$('img[data-cv]', root)) if (!im.getAttribute('src')) url(im.dataset.cv).then(u => { if (u) im.src = u; });
  for (const im of $$('img[data-g]', root)) if (!im.getAttribute('src')) { const g = effGen(S.albums.get(im.dataset.g)); if (g) genURL(g, +im.dataset.z).then(o => { im.src = o.u; }); }
}

/* ---------- motion ---------- */
const anim = (el, kf, o = {}) => el ? el.animate(kf, { duration: MOVE(), easing: EASE, fill: 'both', ...o }) : null;
function flip(el, from, back) {
  if (!el || !from || reduce.matches) return null;
  const to = el.getBoundingClientRect();
  if (!to.width || !from.width) return null;
  const t = `translate(${from.left - to.left}px,${from.top - to.top}px) scale(${from.width / to.width},${from.height / to.height})`;
  const kf = [{ transform: t, transformOrigin: '0 0', borderRadius: '6px' }, { transform: 'none', transformOrigin: '0 0' }];
  return anim(el, back ? kf.reverse() : kf);
}
function fade(els, show, dy = 14) {
  const kf = reduce.matches ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 0, transform: `translateY(${dy}px)` }, { opacity: 1, transform: 'none' }];
  return [].concat(els).filter(Boolean).map(el => anim(el, show ? kf : kf.slice().reverse()));
}
// drop finished or running animations so a finger can take over (their end state equals the element's own style)
const still = (...els) => els.forEach(el => el?.getAnimations().forEach(a => a.cancel()));
const done = list => Promise.all(list.flat().filter(Boolean).map(a => a.finished.catch(() => {})));
const visibleRect = el => { if (!el) return null; const r = el.getBoundingClientRect(), v = $('#stage').getBoundingClientRect(); return r.bottom > v.top && r.top < v.bottom && r.width ? r : null; };

/* ---------- wall ---------- */
// liked songs and albums carry .lk; the "Liked" setting decides whether that shows as a heart, a glow or nothing
const lkd = x => x?.liked ? ' lk' : '';
const EQ = '<span class="eq"><i></i><i></i><i></i></span>';
function uptimeTile() {
  const now = new Date(), Y = now.getFullYear();
  if (now.getMonth() !== 11 || !yearStats(Y)) return '';
  return `<button class="tile up-tile" data-act="uptime"><div class="cvw"><div class="cv upc"><span>uptime</span><b>${Y}</b></div></div><div class="tt">uptime ${Y}</div><div class="ta">Your year in music</div></button>`;
}
const tile = a => `<button class="tile${lkd(a)}" data-a="${a.id}" aria-label="${esc(nm(a.name))} by ${esc(a.artist)}">
    <div class="cvw" style="--g:${albumPal(a)?.[0] || 'var(--press)'}">${cover(a, 320)}<span class="badges"><span class="badge pl">${EQ}</span>${a.pinned ? `<span class="badge">${ico('pin-on')}</span>` : ''}<span class="badge hrt">${ico('heart-on')}</span></span></div>
    <div class="tt">${esc(nm(a.name))}</div>${cfg.wart ? `<div class="ta">${esc(a.artist)}</div>` : ''}</button>`;
function wallHTML() {
  const L = wallOrder();
  if (!L.length) return `<div class="empty">
    <h1>Nothing mounted yet</h1>
    <p>Each folder you add becomes an album, with its cover.</p>
    <div class="acts"><button class="btn pri" data-act="mount">${ico('folder')}Mount a folder</button>${synced() ? '' : `<button class="btn" data-act="kimport">Import keyring</button>`}</div>
    <p class="hint">${synced() ? 'Or tap sync to bring in the music from your other devices.' : 'Already using mount on another device? Import its keyring.'}</p></div>`;
  return `<div class="wall-in">${uptimeTile()}${L.map(tile).join('')}
    <button class="tile add-tile" data-act="mount"><div class="cvw"><div class="cv addc">${ico('folder')}</div></div><div class="tt">Mount a folder</div><div class="ta">Each folder is one album</div></button></div>`;
}
function renderWall(animate) {
  const w = $('#wall'), before = new Map();
  if (animate && !reduce.matches) for (const t of $$('.tile[data-a]', w)) { const r = visibleRect(t); if (r) before.set(t.dataset.a, r); }
  w.innerHTML = wallHTML();
  hydrate(w);
  for (const t of $$('.tile[data-a]', w)) {
    const b = before.get(t.dataset.a), r = b && t.getBoundingClientRect();
    if (r && (Math.abs(b.left - r.left) > 1 || Math.abs(b.top - r.top) > 1)) anim(t, [{ transform: `translate(${b.left - r.left}px,${b.top - r.top}px)` }, { transform: 'none' }], { fill: 'none' });
  }
  markPlaying(); idle(); scrolled();
}
// while a page is open the wall fades away and the page floats on the theme; a drag shows it again bit by bit
function wallPeek(f) {
  const w = $('#wall');
  if (f == null) { w.style.transition = w.style.opacity = w.style.visibility = ''; return; }
  w.style.transition = 'none'; w.style.visibility = 'visible'; w.style.opacity = f;
}

/* ---------- pages (album / liked / search) ---------- */
function trackRow(t, i, opts = {}) {
  const a = albumOf(t.id), sub = opts.thumb ? esc(t.artist) : (a && t.artist !== a.artist ? esc(t.artist) : '');
  return `<div class="row${lkd(t)}" role="button" tabindex="0" data-i="${i}" data-t="${t.id}">
    ${opts.thumb ? `<span class="rth">${songCover(t, 320)}${EQ}</span>` : `<span class="no"><b>${cfg.nums ? i + 1 : ''}</b>${EQ}</span>`}
    <span class="rt"><b>${esc(nm(t.title))}</b>${sub ? `<small>${sub}</small>` : ''}</span>
    <button class="ib mb" data-more="${t.id}" aria-label="More">${ico('more')}</button>
    <button class="ib hb${t.liked ? ' on' : ''}" data-like="${t.id}" aria-label="${t.liked ? 'Unlike' : 'Like'}">${ico(t.liked ? 'heart-on' : 'heart')}</button>
    ${cfg.lens ? `<span class="du">${fmt(t.dur)}</span>` : ''}</div>`;
}
function head(cv, title, sub, meta, acts) {
  return `<header class="ah"><button class="grip" data-act="back" aria-label="Back"></button><div class="ahx"><h1>${title}</h1>${sub ? `<p>${sub}</p>` : ''}<p class="meta">${meta}</p><div class="acts">${acts}</div></div><div class="hcv">${cv}</div></header>`;
}
const total = ts => { const m = Math.round(ts.reduce((s, t) => s + (t.dur || 0), 0) / 60); return m >= 60 ? `${m / 60 | 0} h ${m % 60} min` : `${m} min`; };
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const playBtn = () => `<button class="btn pri" data-act="playall">${cfg.shuffle ? ico('shuffle') + 'Shuffle' : ico('play') + 'Play'}</button>`;
const heartBtn = (on, act, what) => `<button class="ib hb${on ? ' on' : ''}" data-act="${act}" aria-label="${on ? 'Unlike' : 'Like'} ${what}">${ico(on ? 'heart-on' : 'heart')}</button>`;
function pageHTML(p) {
  if (p.k === 'album') {
    const a = S.albums.get(p.id), ts = albumTracks(a), yr = ts.map(t => t.year).filter(Boolean).sort().pop();
    S.list = ts.map(t => t.id);
    return head(cover(a, 800), esc(nm(a.name)), esc(a.artist), `${plural(ts.length, 'song')}, ${total(ts)}${yr ? ', ' + esc(yr) : ''}`,
      `${playBtn()}${heartBtn(a.liked, 'likealbum', 'album')}<button class="ib" data-act="more" aria-label="More">${ico('more')}</button>`) +
      `<div class="rows">${ts.map((t, i) => trackRow(t, i)).join('')}</div>`;
  }
  if (p.k === 'liked') {
    const ts = [...S.tracks.values()].filter(t => t.liked && !t.deleted && albumOf(t.id)).sort((x, y) => (y.likedAt || y.mtime) - (x.likedAt || x.mtime));
    const al = liveAlbums().filter(a => a.liked).sort((x, y) => (y.likedAt || 0) - (x.likedAt || 0));
    S.list = ts.map(t => t.id);
    const meta = [al.length && plural(al.length, 'album'), ts.length && `${plural(ts.length, 'song')}, ${total(ts)}`].filter(Boolean).join(' and ');
    return head(`<div class="cv likec">${ico('heart-on')}</div>`, 'Liked', '', meta || 'Swipe a song to the right to like it, or use the heart on an album or in the player.', ts.length ? playBtn() : '') +
      `<div class="lbody">${al.length ? `<div class="srow">${al.map(tile).join('')}</div>${ts.length ? '<h3 class="sh">Albums</h3>' : ''}` : ''}${ts.length ? `<div class="rows">${ts.map((t, i) => trackRow(t, i, { thumb: 1 })).join('')}</div>` : ''}</div>`;
  }
  const q = p.q.toLowerCase().split(/\s+/).filter(Boolean), hit = s => q.every(w => s.toLowerCase().includes(w));
  const al = liveAlbums().filter(a => hit(`${a.name} ${a.artist}`)).slice(0, 24);
  const ts = [...S.tracks.values()].filter(t => !t.deleted && albumOf(t.id) && hit(`${t.title} ${t.artist} ${albumOf(t.id).name}`)).slice(0, 80);
  S.list = ts.map(t => t.id);
  if (!al.length && !ts.length) return `<p class="none">No albums or songs match “${esc(p.q)}”.</p>`;
  return (ts.length ? `<div class="rows">${ts.map((t, i) => trackRow(t, i, { thumb: 1 })).join('')}</div><h3 class="sh">Songs</h3>` : '') +
    (al.length ? `<div class="srow">${al.map(tile).join('')}</div><h3 class="sh">Albums</h3>` : '');
}
const pageParts = pg => [$('.ahx', pg), $('.grip', pg), $('.rows', pg), $('.lbody', pg), $('.none', pg), $('.srow', pg), ...$$('.sh', pg)].filter(Boolean);
function drawPage() {
  const p = S.pages[S.pages.length - 1], pg = $('#page');
  pg.className = 'pg-' + p.k;
  pg.innerHTML = `<div class="sc">${pageHTML(p)}</div>`;
  const sc = $('.sc', pg); sc.scrollTop = sc.scrollHeight; // start at the bottom, in every layout
  hydrate(pg); markPlaying(); scrolled();
}
function openPage(p, fromEl) {
  const pg = $('#page'), first = !S.pages.length, from = visibleRect(fromEl);
  if (!first && S.pages[S.pages.length - 1].k === 'search' && p.k === 'search') { S.pages[S.pages.length - 1] = p; drawPage(); return; }
  S.pages.push(p); pushLayer('page');
  drawPage();
  pg.hidden = false; likedOn();
  const sc = $('.sc', pg); sc.scrollTop = sc.scrollHeight;
  if (first) $('#wall').classList.add('under');
  flip($('.hcv', pg), from);
  fade(pageParts(pg).filter(e => !e.closest('.lbody') || e.matches('.lbody')), true);
}
async function closePage() {
  const pg = $('#page'), p = S.pages.pop(), swiped = S.swipeOut, w = $('#wall');
  const tile = p.k === 'album' && S.pages.length === 0 ? $(`#wall .tile[data-a="${p.id}"] .cvw`) : null;
  S.swipeOut = false; likedOn();
  if (!S.pages.length) { searchDone(); if (S.dirty) { renderWall(); S.dirty = false; } }
  if (swiped) {
    if (S.pages.length) { drawPage(); anim($('.sc', pg), [{ transform: 'translateY(-6%)', opacity: 0 }, { transform: 'none', opacity: 1 }], { fill: 'none' }); return; }
    pg.hidden = true; pg.innerHTML = ''; w.classList.remove('under'); wallPeek(); scrolled();
    return;
  }
  if (S.pages.length) { await done(fade($('.sc', pg), false, 0)); drawPage(); fade($('.sc', pg), true, 0); return; }
  scrolled();
  const hc = $('.hcv', pg), to = visibleRect(tile);
  w.classList.remove('under');
  const a = fade(pageParts(pg).filter(e => !e.closest('.lbody') || e.matches('.lbody')), false);
  if (to && hc) a.push(flip(hc, to, true)); else if (hc) a.push(...fade(hc, false, 0));
  if (tile) tile.style.visibility = 'hidden';
  await done(a);
  if (tile) tile.style.visibility = '';
  if (!S.pages.length) { pg.hidden = true; pg.innerHTML = ''; }
}
const likedOn = () => $('[data-act=liked]').classList.toggle('on', S.pages.at(-1)?.k === 'liked');
const refreshPage = () => { if (S.pages.length) { const sc = $('#page .sc'), y = sc?.scrollTop; drawPage(); if (y) $('#page .sc').scrollTop = y; } };

/* ---------- layers + back ---------- */
function pushLayer(n) { S.layers.push(n); history.pushState({ n: S.layers.length }, ''); }
function back() { if (menuOpen()) return closeMenu(); if (S.layers.length) history.back(); }
addEventListener('popstate', () => {
  const n = S.layers.pop();
  if (n === 'page') closePage(); else if (n === 'player') closePlayer(); else if (n === 'sheet') closeSheet(); else if (n === 'up') { Uptime.close(S.swipeOut); S.swipeOut = false; }
});

/* ---------- player ---------- */
const playingId = () => S.qi >= 0 ? S.queue[S.qi] : null;
let TOK = 0;
const mix = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };
// i = null: start anywhere (only with shuffle on)
async function playList(ids, i, src) {
  S.base = ids.slice(); S.src = src; S.qe = 0;
  if (cfg.shuffle) { i ??= Math.random() * ids.length | 0; S.queue = [ids[i], ...mix(ids.filter((_, k) => k !== i))]; i = 0; }
  else S.queue = ids.slice();
  await start(i ?? 0);
}
function setShuffle(on) {
  cfg.shuffle = on; save();
  const id = playingId();
  if (id && S.base) {
    const mine = S.queue.slice(S.qi + 1, Math.max(S.qe, S.qi + 1)); // songs you queued stay next
    if (on) { S.queue = [id, ...mix(S.base.filter(x => x !== id))]; S.qi = 0; }
    else { const i = S.base.indexOf(id); S.queue = i < 0 ? [id, ...S.base] : S.base.slice(); S.qi = Math.max(0, i); }
    S.queue.splice(S.qi + 1, 0, ...mine); S.qe = S.qi + 1 + mine.length;
  }
  paintShuffle(); toast(on ? 'Shuffle on' : 'Shuffle off');
}
function paintShuffle() {
  for (const b of $$('.shf')) { b.classList.toggle('on', cfg.shuffle); b.setAttribute('aria-pressed', cfg.shuffle); }
  for (const b of $$('[data-act=playall]')) b.innerHTML = cfg.shuffle ? ico('shuffle') + 'Shuffle' : ico('play') + 'Play';
}
// with nothing playing, the player bar offers to shuffle everything on this device
async function shuffleAll() {
  const have = await DB.names('audio'), ids = [...S.tracks.values()].filter(t => !t.deleted && albumOf(t.id) && have.has(t.id + '.' + t.ext)).map(t => t.id);
  if (!ids.length) return toast(synced() ? 'No music on this device yet. Tap sync to download it.' : 'Mount a folder first.');
  if (!cfg.shuffle) { cfg.shuffle = true; save(); paintShuffle(); }
  playList(ids, null, { k: 'all' });
}
function idle() {
  const mini = $('#mini'), n = [...S.tracks.values()].filter(t => !t.deleted && albumOf(t.id)).length;
  mini.hidden = !n && !playingId();
  if (playingId()) return mini.classList.remove('idle');
  mini.classList.add('idle');
  $('.mcv', mini).innerHTML = ico('shuffle');
  $('.mt b', mini).textContent = 'Shuffle everything';
  $('.mt span', mini).textContent = `${num(n)} song${n === 1 ? '' : 's'}`;
  $('.pp', mini).innerHTML = ico('play'); $('.pp', mini).setAttribute('aria-label', 'Shuffle everything');
}
async function start(i, auto) {
  finish(false);
  const tok = ++TOK, t = S.tracks.get(S.queue[i]);
  if (!t) return;
  let f;
  try { f = await DB.file(t.id + '.' + t.ext); }
  catch { if (auto && i < S.queue.length - 1) return start(i + 1, 1); toast(`“${nm(t.title)}” isn't on this device yet. Sync to download it.`); return; }
  if (tok !== TOK) return;
  S.qi = i; S.ended = false;
  if (S.url) URL.revokeObjectURL(S.url);
  au.src = S.url = URL.createObjectURL(f);
  S.cur = t; applyVol();
  au.play().catch(() => {});
  S.play = { id: cfg.dev + '-' + Date.now().toString(36), t: t.id, d: cfg.dev, s: Date.now(), ms: 0, c: 0, k: 0 };
  S.lastT = 0; S.saved = false; S.savedMs = 0;
  const a = albumOf(t.id);
  if (a) { S.last.set(a.id, Date.now()); S.dirty = true; }
  nowPlaying(true);
}
function persist() {
  const p = S.play; if (!p || p.ms < 1000) return;
  if (!S.saved) { S.plays.push(p); S.pids.set(p.id, p); S.saved = true; }
  DB.put('plays', { ...p, ms: Math.round(p.ms) });
}
function finish(complete) {
  const p = S.play; if (!p) return;
  const t = S.tracks.get(p.t);
  p.c = complete ? 1 : 0;
  p.k = !complete && p.ms < 30000 && (t?.dur || 0) > 31 ? 1 : 0;
  if (complete) p.ms = Math.max(p.ms, 1000);
  persist(); S.play = null;
}
function next() { if (S.qi < S.queue.length - 1) start(S.qi + 1, 1); }
function prev() { if (au.currentTime > 3 || S.qi <= 0) au.currentTime = 0; else start(S.qi - 1); }
// Play next puts songs right after this one; Add to queue after the others you queued. Then the album or list goes on.
function enqueue(ids, soon, what) {
  ids = ids.filter(id => S.tracks.get(id) && !S.tracks.get(id).deleted);
  if (!ids.length) return;
  if (!playingId()) { S.base = ids.slice(); S.queue = ids.slice(); S.qe = 0; S.src = { k: 'queue' }; start(0); return toast(`Playing “${what}”`); }
  const pos = soon ? S.qi + 1 : Math.max(S.qe, S.qi + 1);
  S.queue.splice(pos, 0, ...ids); S.qe = Math.max(S.qe, S.qi + 1) + ids.length;
  if (S.ended) { start(pos); toast(`Playing “${what}”`); }
  else toast(soon ? `Playing “${what}” next` : `Added “${what}” to the queue`);
  if (S.qopen) drawQueue();
}
function unqueue(i) { if (i <= S.qi || i >= S.queue.length) return; S.queue.splice(i, 1); if (i < S.qe) S.qe--; drawQueue(); }
// Up next: the songs still to come, the next one lowest, nearest the thumb
function queueHTML() {
  const qrow = i => { const t = S.tracks.get(S.queue[i]); return t ? `<div class="row qrow" role="button" tabindex="0" data-q="${i}" data-t="${t.id}"><span class="rth">${songCover(t, 320)}${EQ}</span><span class="rt"><b>${esc(nm(t.title))}</b><small>${esc(t.artist)}</small></span><button class="ib qrm" data-qrm="${i}" aria-label="Remove from the queue">${ico('x')}</button></div>` : ''; };
  const ix = (a, b) => Array.from({ length: Math.max(0, Math.min(b, S.queue.length) - a) }, (_, k) => a + k);
  const qe = Math.max(S.qe, S.qi + 1), mine = ix(S.qi + 1, qe), rest = ix(qe, qe + 200);
  const block = (l, head) => l.length ? `<div class="rows">${l.map(qrow).join('')}</div>${head ? `<h3 class="sh">${head}</h3>` : ''}` : '';
  return `<button class="grip" data-act="back" aria-label="Close"></button>
  <section class="qsec"><h2>${ico('queue')}Up next</h2>
    ${mine.length || rest.length ? block(mine, 'Queued by you') + block(rest, mine.length && 'Then') : '<p class="st">Nothing comes after this song. To add some, long-press a song or album and choose Add to queue.</p>'}</section>`;
}
function drawQueue() {
  if (!S.qopen) return;
  const p = $('#sheet .panel'); p.innerHTML = queueHTML(); hydrate(p); markPlaying(); p.scrollTop = p.scrollHeight;
}
function openQueue() { openSheet(queueHTML()); S.qopen = true; drawQueue(); }
// loudness: every song is played at about -16 LUFS (like streaming apps); the device's own volume does the rest
const TARGET = -16;
const gain = t => t?.lufs == null ? .5 : Math.min(1, 10 ** ((TARGET - t.lufs) / 20));
function applyVol() { au.volume = Math.max(0, Math.min(1, gain(S.cur))); }
function toggle() { if (!playingId()) return shuffleAll(); au.paused ? au.play() : au.pause(); }
function seek(s) { if (au.duration) au.currentTime = Math.max(0, Math.min(au.duration - .25, s)); }
au.addEventListener('timeupdate', () => {
  const p = S.play;
  if (p) {
    const c = au.currentTime, d = c - S.lastT; S.lastT = c;
    if (!au.paused && !au.seeking && d > 0 && d < 15) { p.ms += d * 1000; if (p.ms - S.savedMs > 5000) { S.savedMs = p.ms; persist(); } }
  }
  tick();
});
au.addEventListener('seeked', () => { S.lastT = au.currentTime; posState(); });
au.addEventListener('ended', () => {
  finish(true);
  if (S.qi < S.queue.length - 1) start(S.qi + 1, 1);
  else { au.currentTime = 0; S.ended = true; nowPlaying(); }
});
au.addEventListener('play', () => {
  if (!S.play && playingId()) { S.play = { id: cfg.dev + '-' + Date.now().toString(36), t: playingId(), d: cfg.dev, s: Date.now(), ms: 0, c: 0, k: 0 }; S.saved = false; S.savedMs = 0; }
  S.lastT = au.currentTime; nowPlaying();
});
au.addEventListener('pause', () => nowPlaying());
for (const ev of ['play', 'pause', 'ended', 'ratechange']) au.addEventListener(ev, () => {
  document.body.classList.toggle('playing', !au.paused); // the theme moves while music plays, and rests when it stops
  if ('mediaSession' in navigator) navigator.mediaSession.playbackState = au.paused ? 'paused' : 'playing'; posState();
});
au.addEventListener('loadedmetadata', () => { posState(); const t = S.tracks.get(playingId()); if (t && !t.dur && isFinite(au.duration)) { t.dur = au.duration; DB.put('tracks', t); } });
function posState() { try { if (au.duration) navigator.mediaSession.setPositionState({ duration: au.duration, position: Math.min(au.currentTime, au.duration), playbackRate: 1 }); } catch {} }
// lock screen, notification, headset and car controls: the phone treats mount like any music app while audio plays
for (const [a, f] of [['play', () => au.play()], ['pause', () => au.pause()], ['stop', () => { au.pause(); seek(0); }], ['previoustrack', prev], ['nexttrack', next], ['seekto', d => seek(d.seekTime)], ['seekbackward', d => seek(au.currentTime - (d.seekOffset || 10))], ['seekforward', d => seek(au.currentTime + (d.seekOffset || 10))]])
  try { navigator.mediaSession.setActionHandler(a, f); } catch {}
addEventListener('pagehide', persist);
document.addEventListener('visibilitychange', () => { if (document.hidden) persist(); });

const mixHex = (a, b, f) => '#' + [1, 3, 5].map(i => Math.round(parseInt(a.slice(i, i + 2), 16) * f + parseInt(b.slice(i, i + 2), 16) * (1 - f)).toString(16).padStart(2, '0')).join('');
const dark = () => cfg.theme === 'dark' || (cfg.theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
// the whole app takes its colours from the song that is playing: theme, browser bar and the tab icon
function setTint(pl) {
  if (pl && pl.join() !== cfg.pal?.join()) { cfg.pal = pl; save(); }
  const [c, c2] = pl || cfg.pal || ['#2E5BFF', '#1B3FC4'], r = document.documentElement.style;
  r.setProperty('--tint', c); r.setProperty('--tint2', c2); r.setProperty('--on-tint', onTint(c));
  const bar = dark() ? mixHex(c, '#111316', .13) : mixHex(c, '#ECEEF0', .11);
  for (const m of $$('meta[name=theme-color]')) m.content = bar;
  $('link[rel=icon]').href = 'data:image/svg+xml,' + encodeURIComponent(iconSVG(mixHex(c, '#ffffff', .82), c2, onTint(c), false));
}
const iconSVG = (c1, c2, on, full) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient></defs><rect width="512" height="512" rx="${full ? 0 : 116}" fill="url(#g)"/><g${full ? ' transform="translate(51.2 51.2) scale(.8)"' : ''} fill="${on}"><rect x="104" y="104" width="140" height="140" rx="30" opacity=".22"/><rect x="268" y="104" width="140" height="140" rx="30" opacity=".55"/><rect x="104" y="268" width="140" height="140" rx="30" opacity=".55"/><rect x="268" y="268" width="140" height="140" rx="30"/><path d="M320 308.5v59a8 8 0 0 0 12.2 6.8l47-29.5a8 8 0 0 0 0-13.6l-47-29.5a8 8 0 0 0-12.2 6.8z" fill="${c2}"/></g></svg>`;
async function nowPlaying(changed) {
  const t = S.tracks.get(playingId()), a = t && albumOf(t.id), mini = $('#mini');
  if (!t) return;
  const icon = au.paused ? 'play' : 'pause', lbl = au.paused ? 'Play' : 'Pause';
  for (const b of $$('.pp')) { b.innerHTML = ico(icon); b.setAttribute('aria-label', lbl); }
  if (changed) {
    setTint(songPal(t));
    mini.classList.remove('idle'); mini.hidden = false;
    $('.mcv', mini).innerHTML = songCover(t, 320); hydrate(mini);
    $('.mt b', mini).textContent = nm(t.title); $('.mt span', mini).textContent = t.artist;
    $('.mcv', mini).classList.toggle('lk', !!t.liked);
    anim($('.mt', mini), [{ opacity: 0, transform: 'translateX(10px)' }, { opacity: 1, transform: 'none' }], { duration: FAST, fill: 'none' });
    drawPlayer();
    markPlaying();
    if ('mediaSession' in navigator) {
      navigator.mediaSession.metadata = new MediaMetadata({ title: t.title, artist: t.artist, album: a?.name || '' });
      // artwork as data: URLs, which every OS media widget can load (blob: URLs fail on some)
      const art = [];
      for (const z of [320, 800]) {
        const n = `t${t.art}-${z}.jpg`;
        try {
          const b = t.art && S.cov.has(n) ? await DB.file(n, 'covers') : a ? await coverBlob(a, z) : null;
          if (b) art.push({ src: await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(b); }), sizes: `${z}x${z}`, type: 'image/jpeg' });
        } catch {}
      }
      if (art.length && playingId() === t.id) navigator.mediaSession.metadata = new MediaMetadata({ title: t.title, artist: t.artist, album: a?.name || '', artwork: art });
    }
  }
  markPlaying();
}
// the song (and album) that is playing shows small moving bars, which rest while paused
function markPlaying() {
  const id = playingId(), aid = id && albumOf(id)?.id;
  for (const r of $$('.row.on')) if (r.dataset.t !== id) r.classList.remove('on');
  if (id) for (const r of $$(`.row[data-t="${id}"]`)) r.classList.add('on');
  for (const t of $$('.tile.on')) if (t.dataset.a !== aid) t.classList.remove('on');
  if (aid) for (const t of $$(`.tile[data-a="${aid}"]`)) t.classList.add('on');
}
function tick() {
  const d = au.duration || 0, f = d ? au.currentTime / d : 0;
  $('#mini .prog i').style.transform = `scaleX(${f})`;
  if (!$('#player').hidden && !S.seeking) {
    $('#seek').value = Math.round(f * 1000); $('#seek').style.setProperty('--p', f * 100 + '%');
    $('#t0').textContent = fmt(au.currentTime); $('#t1').textContent = '−' + fmt(d - au.currentTime);
  }
}
function drawPlayer() {
  const t = S.tracks.get(playingId()), p = $('#player');
  if (!t) return;
  $('.pcv', p).innerHTML = songCover(t, 800); hydrate(p);
  $('.pt h2', p).textContent = nm(t.title);
  $('.pt p', p).textContent = t.artist;
  if (S.qopen) drawQueue();
  const hb = $('.hb', p); hb.classList.toggle('on', !!t.liked); hb.innerHTML = ico(t.liked ? 'heart-on' : 'heart'); hb.setAttribute('aria-label', t.liked ? 'Unlike' : 'Like');
  $('.pcv', p).classList.toggle('lk', !!t.liked);
  tick();
}
function openPlayer() {
  if (!playingId()) return;
  const p = $('#player'), from = visibleRect($('#mini .mcv')) || $('#mini .mcv').getBoundingClientRect();
  pushLayer('player'); drawPlayer(); p.hidden = false; tick(); document.body.classList.add('pl-open');
  anim($('.bg', p), [{ opacity: 0 }, { opacity: 1 }]);
  flip($('.pcv', p), from);
  fade([$('.grip', p), $('.pinfo', p), $('.scrub', p), $('.pctl', p)], true, 24);
}
async function closePlayer() {
  const p = $('#player'), to = $('#mini .mcv').getBoundingClientRect();
  document.body.classList.remove('pl-open');
  if (S.swipeOut) { S.swipeOut = false; p.hidden = true; still($('.pin', p), $('.bg', p), $('.pcv', p)); return; }
  await done([anim($('.bg', p), [{ opacity: 1 }, { opacity: 0 }]), flip($('.pcv', p), to, true), ...fade([$('.grip', p), $('.pinfo', p), $('.scrub', p), $('.pctl', p)], false, 24)]);
  if (S.layers.at(-1) !== 'player') p.hidden = true;
}
const seekEl = $('#seek');
seekEl.addEventListener('input', () => { S.seeking = true; const f = seekEl.value / 1000; seekEl.style.setProperty('--p', f * 100 + '%'); $('#t0').textContent = fmt(f * (au.duration || 0)); });
seekEl.addEventListener('change', () => { seek(seekEl.value / 1000 * (au.duration || 0)); S.seeking = false; });

/* ---------- gestures ----------
   One way back, everywhere: swipe it away to the left, anywhere on it, so the thumb never has to reach up,
   or push it up and off the top once it's scrolled to its end. A song swiped to the right is liked; the player
   bar skips left and right and opens the player when swiped up. */
const swipedNow = () => Date.now() - (S.swiped || 0) < 350;
function gesture(el, o) {
  let s = null;
  const start = (x, y, t) => { s = t.closest(o.skip || 'input') ? null : { x, y, el: t, mode: null, dx: 0, dy: 0, h: [] }; };
  // true once this gesture owns the movement, so the page must not scroll
  const move = (x, y, ts) => {
    if (!s) return false;
    const dx = x - s.x, dy = y - s.y;
    if (!s.mode) {
      if (Math.hypot(dx, dy) < 10) return !!o.hold?.(dx, dy, s.el);
      s.mode = o.begin(Math.abs(dx) > Math.abs(dy) ? 'x' : 'y', dx, dy, s.el);
      if (!s.mode) { s = null; return false; }
      document.body.classList.add('dragging');
    }
    s.dx = dx; s.dy = dy; s.h.push([ts, x, y]);
    while (s.h.length > 2 && ts - s.h[0][0] > 100) s.h.shift();
    o.move(s.mode, dx, dy);
    return true;
  };
  const end = cancel => {
    document.body.classList.remove('dragging');
    if (!s?.mode) { s = null; return; }
    const a = s.h[0], b = s.h.at(-1), dt = Math.max(1, b[0] - a[0]);
    S.swiped = Date.now();
    o.end(s.mode, s.dx, s.dy, cancel ? 0 : (b[1] - a[1]) / dt, cancel ? 0 : (b[2] - a[2]) / dt, cancel);
    s = null;
  };
  el.addEventListener('touchstart', e => { if (e.touches.length === 1) start(e.touches[0].clientX, e.touches[0].clientY, e.target); else s = null; }, { passive: true });
  el.addEventListener('touchmove', e => { if (move(e.touches[0].clientX, e.touches[0].clientY, e.timeStamp) && e.cancelable) e.preventDefault(); }, { passive: false });
  el.addEventListener('touchend', () => end(false)); el.addEventListener('touchcancel', () => end(true));
  // the same with a mouse: press and drag
  el.addEventListener('pointerdown', e => {
    if (e.pointerType !== 'mouse' || e.button) return;
    start(e.clientX, e.clientY, e.target); if (!s) return;
    const off = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); removeEventListener('pointercancel', cn); };
    const mv = ev => { if (move(ev.clientX, ev.clientY, ev.timeStamp)) { ev.preventDefault(); getSelection().removeAllRanges(); } };
    const up = () => { off(); end(false); }, cn = () => { off(); end(true); };
    addEventListener('pointermove', mv); addEventListener('pointerup', up); addEventListener('pointercancel', cn);
  });
}
const SNAP = 220;
const tr = (x, y) => `translate(${x}px,${y}px)`;
// finish a drag: animate from where the finger left it, to the end state
const fly = (el, from, to, ms = SNAP) => { el.style.transform = el.style.opacity = ''; return anim(el, [from, to], { duration: ms, easing: EASE }); };
const back_ = el => fly(el, { transform: el.style.transform || 'none', opacity: el.style.opacity || 1 }, { transform: 'none', opacity: 1 }).finished.then(() => still(el));
const up = (dx, dy) => dy < 0 && -dy >= Math.abs(dx);
// a layer closes when swiped to the left ('x') or pushed up ('y'); w and h: how far it can travel
const closeAx = (ax, dx, dy) => (ax === 'x' && dx < 0) || (ax === 'y' && dy < 0) ? ax : null;
const away = (m, dx, dy) => m === 'x' ? tr(Math.min(0, dx), 0) : tr(0, Math.min(0, dy));
const awayF = (m, dx, dy, w, h) => m === 'x' ? Math.max(0, -dx) / w : Math.max(0, -dy) / h;
const gone = (m, w, h) => m === 'x' ? tr(-w, 0) : tr(0, -h);
const enough = (m, dx, dy, vx, vy, w, h) => m === 'x' ? -dx > w * .22 || (vx < -.5 && -dx > 40) : -dy > h * .18 || (vy < -.5 && -dy > 40);

gesture($('#page'), {
  skip: '.srow,input',
  hold: (dx, dy) => up(dx, dy) && atEnd($('#page .sc')),
  begin(ax, dx, dy, t) {
    if (ax === 'x' && dx > 0) { const r = t.closest('.row'); if (r) { S.grow = r; return 'like'; } return; }
    if (ax === 'y' && !atEnd($('#page .sc'))) return; // pushing up first scrolls; at the end it closes
    const m = closeAx(ax, dx, dy); if (m) still($('#page .sc')); return m;
  },
  move(m, dx, dy) {
    if (m === 'like') { const x = Math.max(0, Math.min(120, dx)); S.grow.style.transform = tr(x, 0); S.grow.classList.toggle('arm', x > 72); return; }
    const sc = $('#page .sc'), f = awayF(m, dx, dy, innerWidth, innerHeight);
    sc.style.transform = away(m, dx, dy); sc.style.opacity = 1 - Math.min(.7, f);
    if (S.pages.length === 1) wallPeek(Math.min(1, f / .45));
  },
  end(m, dx, dy, vx, vy, cancel) {
    if (m === 'like') {
      const r = S.grow, x = Math.max(0, Math.min(120, dx)); S.grow = null;
      r.classList.remove('arm'); back_(r);
      if (!cancel && x >= 72) like(r.dataset.t);
      return;
    }
    const sc = $('#page .sc'), last = S.pages.length === 1;
    if (!cancel && enough(m, dx, dy, vx, vy, innerWidth, innerHeight)) {
      if (last) { const w = $('#wall'); w.style.transition = ''; w.style.opacity = 1; }
      fly(sc, { transform: sc.style.transform, opacity: sc.style.opacity || 1 }, { transform: gone(m, innerWidth * .6, innerHeight * .5), opacity: 0 }, 200).finished.then(() => { S.swipeOut = true; back(); });
    } else { back_(sc); if (last) wallPeek(); }
  },
});

const canNext = () => S.qi < S.queue.length - 1;
gesture($('#player'), {
  skip: 'input',
  begin(ax, dx, dy) {
    const p = $('#player'), m = closeAx(ax, dx, dy);
    if (m) still($('.pin', p), $('.bg', p), $('.pcv', p), ...$$('.grip,.pinfo,.scrub,.pctl', p));
    return m;
  },
  move(m, dx, dy) {
    const p = $('#player');
    $('.pin', p).style.transform = away(m, dx, dy); $('.bg', p).style.opacity = 1 - Math.min(1, awayF(m, dx, dy, innerWidth, innerHeight)) * .8;
  },
  end(m, dx, dy, vx, vy, cancel) {
    const p = $('#player'), pin = $('.pin', p), bg = $('.bg', p);
    if (!cancel && enough(m, dx, dy, vx, vy, innerWidth, innerHeight)) {
      fly(bg, { opacity: bg.style.opacity || 1 }, { opacity: 0 }, 200);
      fly(pin, { transform: pin.style.transform }, { transform: gone(m, innerWidth, innerHeight) }, 200).finished.then(() => { S.swipeOut = true; back(); });
    } else { back_(pin); back_(bg); }
  },
});

gesture($('#mini .mo'), {
  begin(ax, dx, dy) {
    if (ax === 'x' && playingId()) { still($('#mini .mo')); return 'skip'; }
    if (ax === 'y' && dy < 0 && playingId()) return 'open';
  },
  move(m, dx, dy) {
    const mo = $('#mini .mo');
    if (m === 'skip') { mo.style.transform = tr(dx, 0); mo.style.opacity = 1 - Math.min(.8, Math.abs(dx) / 240); }
    else mo.style.transform = tr(0, Math.max(-16, dy * .4));
  },
  end(m, dx, dy, vx, vy, cancel) {
    const mo = $('#mini .mo');
    if (m === 'open') { back_(mo); if (!cancel && (dy < -36 || vy < -.4)) openPlayer(); return; }
    const dir = dx < 0 ? 1 : -1;
    if (cancel || !(Math.abs(dx) > 70 || Math.abs(vx) > .5) || (dir > 0 && !canNext())) return back_(mo);
    fly(mo, { transform: mo.style.transform, opacity: mo.style.opacity || 1 }, { transform: tr(-dir * 140, 0), opacity: 0 }, FAST).finished.then(() => {
      dir > 0 ? next() : prev();
      still(mo); anim(mo, [{ transform: tr(dir * 60, 0), opacity: 0 }, { transform: 'none', opacity: 1 }], { fill: 'none' });
    });
  },
});

gesture($('#sheet'), {
  hold: (dx, dy, t) => up(dx, dy) && atEnd($('#sheet .panel')) && !t.closest('input'),
  begin(ax, dx, dy, t) {
    const p = $('#sheet .panel'), m = closeAx(ax, dx, dy);
    if (!m || (m === 'y' && !atEnd(p)) || t.closest('input')) return;
    still(p, $('#sheet .shade')); return m;
  },
  move(m, dx, dy) { const p = $('#sheet .panel'); p.style.transform = away(m, dx, dy); $('#sheet .shade').style.opacity = 1 - Math.min(1, awayF(m, dx, dy, p.offsetWidth, p.offsetHeight)); },
  end(m, dx, dy, vx, vy, cancel) {
    const p = $('#sheet .panel'), sh = $('#sheet .shade');
    if (!cancel && enough(m, dx, dy, vx, vy, p.offsetWidth, p.offsetHeight)) {
      fly(sh, { opacity: sh.style.opacity || 1 }, { opacity: 0 }, 200);
      fly(p, { transform: p.style.transform }, { transform: gone(m, p.getBoundingClientRect().right, p.offsetHeight) }, 200).finished.then(() => { S.swipeOut = true; back(); });
    } else { back_(p); back_(sh); }
  },
});

// uptime: tap to move between cards; swipe it away or push it up to close, like everything else
gesture($('#up'), {
  skip: 'button',
  begin(ax, dx, dy) { const m = closeAx(ax, dx, dy); if (m) still($('#up')); return m; },
  move(m, dx, dy) { const u = $('#up'); u.style.transform = away(m, dx, dy); u.style.opacity = 1 - Math.min(.6, awayF(m, dx, dy, innerWidth, innerHeight)); },
  end(m, dx, dy, vx, vy, cancel) {
    const u = $('#up');
    if (!cancel && enough(m, dx, dy, vx, vy, innerWidth, innerHeight)) fly(u, { transform: u.style.transform, opacity: u.style.opacity }, { transform: gone(m, innerWidth, innerHeight), opacity: 0 }, 200).finished.then(() => { S.swipeOut = true; back(); });
    else back_(u);
  },
});

/* ---------- scrolling ---------- */
// lists start at the bottom. In a column-reverse list the bottom is scrollTop 0 and up is negative; elsewhere the usual way
const rev = sc => { const c = getComputedStyle(sc); return c.display === 'flex' && c.flexDirection === 'column-reverse'; };
const fromEnd = sc => { if (!sc) return 0; const max = sc.scrollHeight - sc.clientHeight; return max < 2 ? 0 : rev(sc) ? -sc.scrollTop : max - sc.scrollTop; };
const atEnd = sc => fromEnd(sc) < 2;
const scroller = () => S.pages.length ? $('#page .sc') : $('#wall');
function toBottom() { const sc = scroller(); sc.scrollTo({ top: rev(sc) ? 0 : sc.scrollHeight, behavior: reduce.matches ? 'auto' : 'smooth' }); }
// the lights drift with the scroll, each its own way, so the background moves with you
let scT = 0;
function scrolled() {
  if (scT) return;
  scT = requestAnimationFrame(() => {
    scT = 0;
    const d = fromEnd(scroller()), b = $('#tobot'), on = d > 240;
    if (b.classList.contains('on') !== on) { b.classList.toggle('on', on); b.tabIndex = on ? 0 : -1; }
    if (reduce.matches) return;
    const v = Math.min(innerWidth, innerHeight) / 100, au_ = $('#aura').style;
    au_.setProperty('--m1', `${-Math.sin(d / 800) * 14 * v}px ${Math.sin(d / 600) * 16 * v}px`);
    au_.setProperty('--m2', `${Math.sin(d / 500) * 18 * v}px ${-Math.sin(d / 700) * 12 * v}px`);
  });
}
document.addEventListener('scroll', e => { if (e.target === $('#wall') || e.target.matches?.('#page .sc')) scrolled(); }, true);
addEventListener('resize', scrolled);

/* ---------- likes, pins, removal ---------- */
function like(id) {
  const t = S.tracks.get(id); if (!t) return;
  t.liked = t.liked ? 0 : 1; t.likedAt = Date.now(); t.mtime = Date.now(); DB.put('tracks', t);
  for (const b of $$(`[data-like="${id}"]`)) { b.classList.toggle('on', !!t.liked); b.innerHTML = ico(t.liked ? 'heart-on' : 'heart'); b.setAttribute('aria-label', t.liked ? 'Unlike' : 'Like'); pop(b); }
  for (const r of $$(`.row[data-t="${id}"]`)) r.classList.toggle('lk', !!t.liked);
  if (playingId() === id) { drawPlayer(); $('#mini .mcv').classList.toggle('lk', !!t.liked); pop($('#player .hb')); }
  toast(t.liked ? 'Added to Liked' : 'Removed from Liked'); later();
  if (S.pages.at(-1)?.k === 'liked' && !t.liked) refreshPage();
}
function likeAlbum(a) {
  a.liked = a.liked ? 0 : 1; a.likedAt = Date.now(); a.mtime = Date.now(); DB.put('albums', a);
  for (const t of $$(`.tile[data-a="${a.id}"]`)) t.classList.toggle('lk', !!a.liked);
  toast(a.liked ? `Added “${nm(a.name)}” to Liked` : `Removed “${nm(a.name)}” from Liked`); later();
  const top = S.pages.at(-1);
  if (top?.k === 'liked' || top?.id === a.id) { refreshPage(); if (top.id === a.id) pop($('#page [data-act=likealbum]')); }
}
const pop = el => el && anim(el, [{ transform: 'scale(.82)' }, { transform: 'scale(1.12)', offset: .55 }, { transform: 'none' }], { duration: MOVE(), fill: 'none' });
function pin(a) {
  a.pinned = a.pinned ? 0 : Date.now(); a.mtime = Date.now(); DB.put('albums', a);
  toast(a.pinned ? `Pinned “${nm(a.name)}” to the corner` : `Unpinned “${nm(a.name)}”`); later();
  if (S.pages.length) { S.dirty = true; refreshPage(); } else renderWall(true);
}
async function removeAlbum(a) {
  a.deleted = 1; a.mtime = Date.now(); await DB.put('albums', a);
  const keep = new Set(liveAlbums().flatMap(x => x.tracks));
  const gone = a.tracks.map(id => S.tracks.get(id)).filter(t => t && !keep.has(t.id) && !t.deleted);
  for (const t of gone) { t.deleted = 1; t.mtime = Date.now(); DB.remove(t.id + '.' + t.ext); }
  await DB.put('tracks', gone);
  const drop = n => { DB.remove(n, 'covers'); S.cov.delete(n); };
  for (const n of [a.id + '-320.jpg', a.id + '-800.jpg']) drop(n);
  const arts = new Set([...S.tracks.values()].filter(t => !t.deleted).map(t => t.art).concat(liveAlbums().map(x => x.pic)));
  for (const h of new Set([...gone.map(t => t.art), a.pic])) if (h && !arts.has(h)) for (const k of [320, 800]) drop(`t${h}-${k}.jpg`);
  if (gone.some(t => t.id === playingId())) { au.pause(); }
  reindex(); toast(`Removed “${nm(a.name)}”`); later();
  if (S.pages.at(-1)?.id === a.id) { S.dirty = true; back(); } else renderWall(true);
}

/* ---------- menu ---------- */
// items: [icon, label, action, label once armed]; an item with a fourth part asks for a second tap first
function showMenu(title, items, x, y) {
  const m = $('#menu');
  m.innerHTML = `<p>${esc(title)}</p>` + items.map(([i, l, , c], k) => `<button role="menuitem" data-k="${k}"${c ? ' class="danger"' : ''}>${ico(i)}${l}</button>`).join('');
  m.hidden = false; m.classList.remove('out'); m.getAnimations().forEach(x => x.cancel());
  const w = m.offsetWidth, h = m.offsetHeight;
  m.style.left = Math.max(8, Math.min(innerWidth - w - 8, x - w)) + 'px';
  m.style.top = Math.max(8, Math.min(innerHeight - h - 8, y - h)) + 'px';
  m.style.transformOrigin = 'bottom right';
  anim(m, [{ opacity: 0, transform: 'scale(.94)' }, { opacity: 1, transform: 'none' }], { duration: FAST, fill: 'none' });
  const armed = new Set();
  m.onclick = e => {
    const b = e.target.closest('button'); if (!b || lpNow()) return;
    const k = +b.dataset.k, it = items[k];
    if (it[3] && !armed.has(k)) { armed.add(k); b.innerHTML = `${ico(it[0])}${it[3]}`; pop(b); return; }
    closeMenu(); it[2]();
  };
  $('button', m).focus({ preventScroll: true });
}
function openMenu(a, x, y) {
  const onPage = S.pages.at(-1)?.id === a.id, ids = () => albumTracks(a).map(t => t.id), n = nm(a.name);
  showMenu(n, [...onPage ? [] : [['play', 'Play', () => playList(ids(), cfg.shuffle ? null : 0, { k: 'album', id: a.id })]],
    ['pnext', 'Play next', () => enqueue(ids(), 1, n)],
    ['queue', 'Add to queue', () => enqueue(ids(), 0, n)],
    ...onPage ? [] : [[a.liked ? 'heart-on' : 'heart', a.liked ? 'Unlike album' : 'Like album', () => likeAlbum(a)]],
    [a.pinned ? 'pin-on' : 'pin', a.pinned ? 'Unpin from corner' : 'Pin to corner', () => pin(a)],
    ['palette', 'Change cover', () => openCover(a)],
    ['trash', 'Remove album', () => removeAlbum(a), 'Tap again to remove']], x, y);
}
function songMenu(t, x, y) {
  const a = albumOf(t.id), n = nm(t.title);
  showMenu(n, [['pnext', 'Play next', () => enqueue([t.id], 1, n)],
    ['queue', 'Add to queue', () => enqueue([t.id], 0, n)],
    [t.liked ? 'heart-on' : 'heart', t.liked ? 'Unlike' : 'Like', () => like(t.id)],
    ...a && S.pages.at(-1)?.id !== a.id ? [['vinyl', 'Go to album', () => openPage({ k: 'album', id: a.id })]] : []], x, y);
}
const menuOpen = () => !$('#menu').hidden && !$('#menu').classList.contains('out');
function closeMenu() { const m = $('#menu'); if (!menuOpen()) return; m.classList.add('out'); anim(m, [{ opacity: 1 }, { opacity: 0 }], { duration: FAST }).finished.then(() => { if (!m.classList.contains('out')) return; m.hidden = true; m.classList.remove('out'); m.getAnimations().forEach(x => x.cancel()); }); }
addEventListener('pointerdown', e => { if (menuOpen() && !e.target.closest('#menu')) closeMenu(); }, true);

/* ---------- toast ---------- */
let TT;
function toast(s, stay, frac) {
  const t = $('#toast');
  const was = t.classList.contains('show');
  t.innerHTML = esc(s) + (frac != null ? `<i style="transform:scaleX(${frac})"></i>` : '');
  t.classList.add('show');
  if (!was) anim(t, [{ opacity: 0, transform: 'translateY(-8px)' }, { opacity: 1, transform: 'none' }], { duration: FAST, fill: 'none' });
  clearTimeout(TT);
  if (!stay) TT = setTimeout(() => anim(t, [{ opacity: 1 }, { opacity: 0 }], { duration: FAST, fill: 'none' }).finished.then(() => t.classList.remove('show')), 2600);
}

/* ---------- mounting folders ---------- */
const AUDIO = /\.(mp3|flac|ogg|oga|opus|m4a|mp4|aac|wav|webm|weba)$/i, IMG = /\.(jpe?g|png|webp)$/i;
const duration = f => new Promise(ok => {
  const a = new Audio(), u = URL.createObjectURL(f); let fin = 0;
  const end = v => { if (fin++) return; URL.revokeObjectURL(u); a.removeAttribute('src'); ok(v); };
  a.preload = 'metadata'; a.onloadedmetadata = () => end(isFinite(a.duration) ? a.duration : 0); a.onerror = () => end(null);
  setTimeout(() => end(null), 10000); a.src = u;
});
async function makeCovers(blob) {
  const b = await createImageBitmap(blob), s = Math.min(b.width, b.height), out = {};
  for (const n of [320, 800]) {
    const c = document.createElement('canvas'); c.width = c.height = n;
    const x = c.getContext('2d'); x.imageSmoothingQuality = 'high';
    x.drawImage(b, (b.width - s) / 2, (b.height - s) / 2, s, s, 0, 0, n, n);
    out[n] = await new Promise(ok => c.toBlob(ok, 'image/jpeg', .84));
  }
  return Object.assign(out, palette(b));
}
// the two strongest colours of a cover, for --tint and --tint2
function palette(b) {
  const out = {}, c = document.createElement('canvas'); c.width = c.height = 24;
  const x = c.getContext('2d'); x.drawImage(b, 0, 0, 24, 24);
  const d = x.getImageData(0, 0, 24, 24).data, bins = Array.from({ length: 18 }, () => [0, 0, 0, 0]), avg = [0, 0, 0];
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i] / 255, g = d[i + 1] / 255, bl = d[i + 2] / 255, mx = Math.max(r, g, bl), mn = Math.min(r, g, bl), sat = mx ? (mx - mn) / mx : 0;
    avg[0] += d[i]; avg[1] += d[i + 1]; avg[2] += d[i + 2];
    if (mx - mn < .02) continue;
    let h = mx === r ? (g - bl) / (mx - mn) : mx === g ? 2 + (bl - r) / (mx - mn) : 4 + (r - g) / (mx - mn); h = (h * 60 + 360) % 360;
    const w = sat * sat * mx * (mx > .18 ? 1 : 0), k = bins[h / 20 | 0];
    k[0] += w; k[1] += d[i] * w; k[2] += d[i + 1] * w; k[3] += d[i + 2] * w;
  }
  const hx = rgb => '#' + rgb.map(v => Math.round(Math.min(255, v)).toString(16).padStart(2, '0')).join('');
  const order = bins.map((k, i) => [i, ...k]).sort((p, q) => q[1] - p[1]), best = order[0];
  out.tint = hx(best[1] > 3 ? best.slice(2).map(v => v / best[1]) : avg.map(v => v / 576));
  const far = (i, j) => Math.min(Math.abs(i - j), 18 - Math.abs(i - j)) >= 2;
  const sec = order.slice(1).find(k => k[1] > Math.max(1, best[1] * .22) && far(k[0], best[0]) && onTint(hx(k.slice(2).map(v => v / k[1]))) === onTint(out.tint));
  out.tint2 = sec ? hx(sec.slice(2).map(v => v / sec[1])) : shade(out.tint);
  return out;
}
async function mountItems(items) {
  const groups = new Map();
  for (const it of items) { const p = it.path || ''; const d = p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : ''; if (!groups.has(d)) groups.set(d, []); groups.get(d).push(it.file); }
  const all = [...groups.values()].flat().filter(f => AUDIO.test(f.name)).length;
  if (!all) return toast('No music found there. Pick a folder with audio files in it.');
  navigator.storage.persist?.();
  let n = 0, made = 0, bad = 0;
  for (const [dir, files] of groups) {
    const audio = files.filter(f => AUDIO.test(f.name)).sort((p, q) => cmp(p.name, q.name));
    if (!audio.length) continue;
    const imgs = files.filter(f => IMG.test(f.name));
    const img = imgs.find(f => /^(cover|folder|front)\b/i.test(f.name)) || imgs.find(f => /^album/i.test(f.name)) || (imgs.length === 1 ? imgs[0] : null);
    const got = [];
    let pic = null;
    for (const f of audio) {
      toast(`Mounting ${++n} of ${all}: ${f.name}`, 1, n / all);
      try {
        const buf = await f.arrayBuffer(), id = (await sha(buf)).slice(0, 32);
        const old = S.tracks.get(id);
        if (old && !old.deleted) { got.push(old); continue; }
        const dur = await duration(f);
        if (dur === null) { bad++; continue; }
        const tg = Tags.read(buf, f.name), ext = (f.name.match(/\.([a-z0-9]{2,5})$/i)?.[1] || 'mp3').toLowerCase();
        if (!pic && tg.pic) pic = new Blob([tg.pic.data], { type: tg.pic.mime });
        await DB.write(id + '.' + ext, f);
        const t = { id, title: tg.title, artist: tg.artist, album: tg.album || '', year: tg.year, track: tg.track, file: f.name, dur, ext, size: f.size, added: Date.now(), liked: 0, mtime: Date.now(), ...await saveArt(tg.pic) };
        S.tracks.set(id, t); await DB.put('tracks', t); got.push(t);
      } catch (e) { console.error(e); bad++; }
    }
    if (!got.length) continue;
    if (dir) { await makeAlbum(dir.split('/').pop(), got, img || pic); made++; }
    else {
      const by = new Map(); for (const t of got) { const k = t.album || 'Singles'; if (!by.has(k)) by.set(k, []); by.get(k).push(t); }
      for (const [k, ts] of by) { await makeAlbum(k, ts, img || pic); made++; }
    }
  }
  reindex(); later(); analyse();
  toast(`Mounted ${made} album${made === 1 ? '' : 's'}${bad ? `. ${bad} file${bad === 1 ? '' : 's'} couldn't be read.` : ''}`);
  if (S.pages.length) S.dirty = true; else renderWall(true);
}
// song covers live in covers/t<hash of the image>-320|800.jpg; they are made on each device from its own audio files, never synced
const ARTS = new Map();
async function saveArt(pic) {
  if (!pic) return { art: 0 };
  const h = (await sha(pic.data)).slice(0, 16);
  if (!ARTS.has(h)) {
    const have = await DB.names('covers');
    let pl = (await DB.kvget('arttint'))?.[h];
    if (!Array.isArray(pl) || !have.has(`t${h}-800.jpg`)) {
      try {
        const c = await makeCovers(new Blob([pic.data], { type: pic.mime }));
        await DB.write(`t${h}-320.jpg`, c[320], 'covers'); await DB.write(`t${h}-800.jpg`, c[800], 'covers'); S.cov.add(`t${h}-320.jpg`).add(`t${h}-800.jpg`);
        pl = [c.tint, c.tint2]; DB.kvset('arttint', { ...(await DB.kvget('arttint')), [h]: pl });
      } catch { return { art: 0 }; }
    }
    ARTS.set(h, pl);
  }
  return { art: h, tint: ARTS.get(h)[0], tint2: ARTS.get(h)[1] };
}
// measure a song's loudness (ITU BS.1770: K-weighting, 400 ms blocks, gated), decoded at 16 kHz to keep it light
async function loudness(buf) {
  const R = 16000, dec = await new OfflineAudioContext(1, 1, R).decodeAudioData(buf);
  if (dec.duration > 1200 || dec.duration < 1) return null;
  const ctx = new OfflineAudioContext(dec.numberOfChannels, dec.length, R), src = ctx.createBufferSource();
  const sh = ctx.createBiquadFilter(), hp = ctx.createBiquadFilter();
  sh.type = 'highshelf'; sh.frequency.value = 1500; sh.gain.value = 4; hp.type = 'highpass'; hp.frequency.value = 38; hp.Q.value = .5;
  src.buffer = dec; src.connect(sh).connect(hp).connect(ctx.destination); src.start();
  const out = await ctx.startRendering(), st = R / 10, ch = [...Array(out.numberOfChannels)].map((_, c) => out.getChannelData(c)), seg = [];
  for (let i = 0; i + st <= out.length; i += st) { let s = 0; for (const d of ch) for (let j = i; j < i + st; j++) s += d[j] * d[j]; seg.push(s / st); }
  const L = z => -.691 + 10 * Math.log10(z), mean = a => a.reduce((x, y) => x + y, 0) / a.length;
  let bl = []; for (let i = 0; i + 4 <= seg.length; i++) bl.push((seg[i] + seg[i + 1] + seg[i + 2] + seg[i + 3]) / 4);
  bl = bl.filter(z => z > 0 && L(z) > -70); if (!bl.length) return null;
  const rel = L(mean(bl)) - 10; bl = bl.filter(z => L(z) > rel);
  return Math.round(L(mean(bl)) * 10) / 10;
}
// one quiet pass over songs on this device: each song's own cover, its loudness, and the second colour of older album covers.
// None of this is synced; each device works it out from its own files.
async function analyse() {
  if (S.deriving) return S.again = true;
  S.deriving = true; S.again = false;
  try {
    for (const a of liveAlbums()) if (a.cover && !a.tint2) {
      try { Object.assign(a, palette(await createImageBitmap(await DB.file(a.id + '-320.jpg', 'covers')))); await DB.put('albums', a); } catch {}
    }
    const audio = await DB.names('audio');
    S.cov = await DB.names('covers');
    let drew = false;
    for (const pass of ['art', 'lufs']) for (const t of [...S.tracks.values()]) {
      const art = pass === 'art' && (t.art === undefined || (t.art && (!S.cov.has(`t${t.art}-320.jpg`) || !t.tint2))), lu = pass === 'lufs' && t.lufs === undefined;
      if (t.deleted || !audio.has(t.id + '.' + t.ext) || !(art || lu)) continue;
      try {
        const buf = await (await DB.file(t.id + '.' + t.ext)).arrayBuffer();
        if (art) Object.assign(t, await saveArt(Tags.read(buf, t.file || '').pic));
        if (lu) t.lufs = await loudness(buf).catch(() => null);
      } catch { if (art) t.art ??= 0; if (lu) t.lufs ??= null; }
      await DB.put('tracks', t);
      if (art) drew = true;
      if (t.id === playingId()) { if (art) nowPlaying(true); applyVol(); }
      await new Promise(r => setTimeout(r, 40));
      if (pass === 'lufs' && drew) { drew = false; if (S.pages.length) refreshPage(); }
    }
    if (drew && S.pages.length) refreshPage();
  } finally { S.deriving = false; }
  if (S.again) analyse();
}
const mostCommon = arr => { const m = new Map(); let best = null, bn = 0; for (const x of arr) { if (!x) continue; const v = (m.get(x) || 0) + 1; m.set(x, v); if (v > bn) { bn = v; best = x; } } return [best, bn]; };
async function makeAlbum(name, ts, pic) {
  const order = list => list.sort((p, q) => (p.track || 1e4) - (q.track || 1e4) || cmp(p.file, q.file));
  let a = liveAlbums().find(x => x.name === name && x.tracks.some(id => ts.some(t => t.id === id)));
  if (a) {
    const ids = new Set([...a.tracks, ...ts.map(t => t.id)]);
    a.tracks = order([...ids].map(id => S.tracks.get(id)).filter(Boolean)).map(t => t.id);
  } else {
    const ids = order(ts.slice()).map(t => t.id);
    const id = (await sha(new TextEncoder().encode(name + '|' + ids.slice().sort().join(',')))).slice(0, 16);
    a = S.albums.get(id) || { id, added: Date.now(), pinned: 0 };
    Object.assign(a, { name, tracks: ids, deleted: 0 });
  }
  const [art, n] = mostCommon(ts.map(t => t.artist));
  a.artist = n >= ts.length / 2 ? art : 'Various artists';
  if (pic && !hasCover(a)) {
    try {
      const c = await makeCovers(pic);
      await DB.write(a.id + '-320.jpg', c[320], 'covers'); await DB.write(a.id + '-800.jpg', c[800], 'covers'); S.cov.add(a.id + '-320.jpg').add(a.id + '-800.jpg');
      for (const k of [320, 800]) { const old = S.urls.get(`${a.id}-${k}.jpg`); if (old) URL.revokeObjectURL(old); S.urls.delete(`${a.id}-${k}.jpg`); }
      await url(a.id + '-320.jpg');
      a.cover = 1; a.tint = c.tint; a.tint2 = c.tint2;
    } catch (e) { console.error(e); }
  }
  a.mtime = Date.now();
  S.albums.set(a.id, a); await DB.put('albums', a);
}
$('#pickd').onchange = e => { const fs = [...e.target.files]; e.target.value = ''; mountItems(fs.map(f => ({ file: f, path: f.webkitRelativePath || f.name }))); };
let dragN = 0;
addEventListener('dragenter', e => { if (e.dataTransfer?.types.includes('Files')) { dragN++; if ($('#drop').hidden) { $('#drop').hidden = false; anim($('#drop'), [{ opacity: 0 }, { opacity: 1 }], { duration: FAST, fill: 'none' }); } } });
addEventListener('dragleave', () => { if (--dragN <= 0) { dragN = 0; $('#drop').hidden = true; } });
addEventListener('dragover', e => e.preventDefault());
addEventListener('drop', async e => {
  e.preventDefault(); dragN = 0; $('#drop').hidden = true;
  const items = [], walk = async (en, path) => {
    if (en.isFile) { const f = await new Promise(ok => en.file(ok, () => ok(null))); if (f) items.push({ file: f, path: path + f.name }); }
    else if (en.isDirectory) { const r = en.createReader(); let b; while ((b = await new Promise(ok => r.readEntries(ok, () => ok([])))).length) for (const x of b) await walk(x, path + en.name + '/'); }
  };
  const ens = [...e.dataTransfer.items].map(i => i.webkitGetAsEntry?.()).filter(Boolean);
  if (ens.length) for (const en of ens) await walk(en, ''); else for (const f of e.dataTransfer.files) items.push({ file: f, path: f.name });
  mountItems(items);
});

/* ---------- settings sheet ---------- */
const ago = t => { if (!t) return 'never'; const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : new Date(t).toLocaleDateString(); };
const swc = (id, on, title, sub) => `<label class="sw"><span><b>${title}</b>${sub ? `<small>${sub}</small>` : ''}</span><input type="checkbox" id="${id}"${on ? ' checked' : ''}><i></i></label>`;
const seg = (attr, cur, opts, label) => `<div class="seg" role="radiogroup" aria-label="${label}">${opts.map(([v, l]) => `<button role="radio" aria-checked="${cur === v}" data-${attr}="${v}">${l}</button>`).join('')}</div>`;
const syncText = () => synced() ? (S.syncing ? 'Syncing…' : `Last synced ${ago(cfg.synced)}. Tap ${ico('sync', 'inl')} in the bar to sync now.`) : 'Keep your music, likes and listening history the same on all your devices.';
// settings that only change how things look: off by default, so the app starts quiet
const LOOK = { 'f-full': 'full', 'f-nums': 'nums', 'f-lens': 'lens', 'f-wart': 'wart', 'f-dots': 'dots' };
function sheetHTML() {
  const years = [...new Set(S.plays.map(p => new Date(p.s).getFullYear()))].sort((a, b) => b - a);
  const size = liveAlbums().length, songs = [...S.tracks.values()].filter(t => !t.deleted).length;
  return `<button class="grip" data-act="back" aria-label="Close"></button>
  <section><h2>${ico('sync')}Sync</h2>
    <p class="st" id="syncst">${syncText()}</p>
    ${synced() ? swc('f-auto', cfg.auto, 'Sync automatically', "When mount opens, a little after you change something, and every 10 minutes while it's open.") : ''}
    <div class="acts">${synced() ? `<button class="btn" data-act="kexport">${ico('key')}Export keyring</button>` : `<button class="btn" data-act="kimport">${ico('key')}Import keyring</button>`}<button class="btn" data-act="ghform">${ico('github')}${synced() ? 'Repository' : 'Set up with GitHub'}</button></div>
    <div id="kform"></div>
    <div id="ghf" hidden>
      <p class="st">Create an empty private repository and a <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener">fine-grained token</a> with access to only that repository and the permission Contents: read and write.</p>
      <label class="fld"><span>Repository</span><input id="f-repo" placeholder="you/mount-data" value="${esc(cfg.repo || '')}" autocapitalize="off" spellcheck="false"></label>
      <label class="fld"><span>Token</span><input id="f-token" type="password" placeholder="github_pat_…" value="${esc(cfg.token || '')}" autocomplete="off"></label>
      <button class="btn pri" data-act="savegh">Save and sync</button>
    </div>
    ${synced() ? `<p class="st sm">The keyring is one file, locked with a password, that lets your other devices sync. <button class="lnk" data-act="kimport">Import one</button></p>` : ''}
  </section>
  <section><h2>${ico('palette')}Look</h2>
    ${seg('theme-set', cfg.theme, [['system', 'System'], ['light', 'Light'], ['dark', 'Dark']], 'Appearance')}
    <div class="lkrow"><span>Liked songs and albums</span>${seg('lk-set', cfg.lk, [['heart', 'Heart'], ['glow', 'Glow'], ['off', 'Off']], 'Liked songs and albums')}</div>
    ${swc('f-full', cfg.full, 'Full song titles', 'With what’s in ( ) and [ ], like “feat.” or “Remastered”.')}
    ${swc('f-nums', cfg.nums, 'Track numbers')}
    ${swc('f-lens', cfg.lens, 'Song lengths')}
    ${swc('f-wart', cfg.wart, 'Artists under albums')}
    ${swc('f-dots', cfg.dots, 'Menu button on songs', 'A ⋯ beside every song for Play next, Add to queue and more. Without it: long-press the song.')}
  </section>
  <section><h2>${ico('device')}This device</h2>
    <label class="fld"><span>Name, as uptime shows it</span><input id="f-host" value="${esc(cfg.host)}" maxlength="24"></label>
  </section>
  <section><h2>${ico('vinyl')}Library</h2>
    <p class="st">${plural(size, 'album')}, ${plural(songs, 'song')} on this device<span id="dfu"></span>. To add more, use the folder tile at the top of your albums, or drop folders on this window.</p>
  </section>
  ${years.length ? `<section><h2>${ico('chart')}uptime</h2><p class="st">Your year in music, from every device.</p><div class="acts">${years.map(y => `<button class="btn" data-up="${y}">${y}</button>`).join('')}</div></section>` : ''}
  <p class="ver">mount ${VER}</p>`;
}
// the sheet shows Settings, or the cover designer when given its HTML
async function openSheet(html) {
  const sh = $('#sheet'), p = $('.panel', sh);
  p.innerHTML = html || sheetHTML(); p.scrollTop = 0; sh.hidden = false; pushLayer('sheet');
  anim($('.shade', sh), [{ opacity: 0 }, { opacity: 1 }]);
  anim(p, reduce.matches ? [{ opacity: 0 }, { opacity: 1 }] : [{ transform: 'translateY(100%)' }, { transform: 'none' }]);
  if (html) return;
  const e = await navigator.storage.estimate?.(), dfu = $('#dfu');
  if (e && dfu) dfu.textContent = `, ${(e.usage / 1e9).toFixed(2)} GB used${cfg.rsize ? `, ${(cfg.rsize / 1e9).toFixed(2)} GB on GitHub` : ''}`;
}
async function closeSheet() {
  const sh = $('#sheet'), p = $('.panel', sh);
  const h = $('#f-host')?.value.trim(); if (h && h !== cfg.host) setHost(h);
  S.ced = null; S.qopen = false;
  if (S.swipeOut) { S.swipeOut = false; sh.hidden = true; still(p, $('.shade', sh)); return; }
  await done([anim($('.shade', sh), [{ opacity: 1 }, { opacity: 0 }]), anim(p, reduce.matches ? [{ opacity: 1 }, { opacity: 0 }] : [{ transform: 'none' }, { transform: 'translateY(100%)' }])]);
  if (S.layers.at(-1) !== 'sheet') sh.hidden = true;
}
function setHost(n) { cfg.host = n.slice(0, 24); save(); S.devs[cfg.dev] = { name: cfg.host, mtime: Date.now() }; DB.kvset('devs', S.devs); }
function applyTheme() {
  document.documentElement.dataset.theme = cfg.theme; setTint();
  for (const b of $$('[data-theme-set]')) b.setAttribute('aria-checked', b.dataset.themeSet === cfg.theme);
}
// redraw everything that shows names, numbers, lengths or likes
function applyLook() {
  document.body.dataset.lk = cfg.lk; document.body.dataset.dots = cfg.dots ? 1 : 0;
  for (const b of $$('[data-lk-set]')) b.setAttribute('aria-checked', b.dataset.lkSet === cfg.lk);
  renderWall(); refreshPage();
  const t = S.tracks.get(playingId());
  if (t) { $('#mini .mt b').textContent = nm(t.title); drawPlayer(); }
}

/* ---------- cover designer ----------
   One sheet for every kind of cover: the album's own, a generated one (style, seed, text), a picture you upload,
   or the cover of any song in the album. */
const picBtn = (h, label) => `<button role="radio" data-cs="pic" data-h="${h}" aria-label="${esc(label)}">${img(`data-cv="t${h}-320.jpg"`, S.urls.get(`t${h}-320.jpg`), '')}</button>`;
function openCover(a) {
  const own = hasCover(a), g = a.gen || (own ? null : defGen(a));
  // the album's songs' own covers, once each
  const arts = new Map();
  for (const t of albumTracks(a)) if (t.art && S.cov.has(`t${t.art}-320.jpg`) && !arts.has(t.art)) arts.set(t.art, { label: nm(t.title), pal: t.tint ? [t.tint, t.tint2 || shade(t.tint)] : null });
  const tints = new Map([...arts].map(([h, v]) => [h, v.pal]));
  if (a.pic) tints.set(a.pic, a.ptint);
  S.ced = { a, tints, g: hasPic(a) ? { s: 'pic', h: a.pic, n: g?.n ?? (Math.random() * 2 ** 31 | 0), x: '' } : g ? { ...g } : { s: 'orig', n: Math.random() * 2 ** 31 | 0, x: '' } };
  const mine = a.pic && !arts.has(a.pic) && hasPic(a);
  openSheet(`<button class="grip" data-act="back" aria-label="Close"></button>
  <section class="ced"><h2>${ico('palette')}Cover</h2>
    <div class="cpv"><canvas width="640" height="640"></canvas></div>
    <div class="cst" role="radiogroup" aria-label="Cover">${own ? `<button role="radio" data-cs="orig" aria-label="The album’s own cover">${cover({ ...a, gen: null, pic: null }, 320)}</button>` : ''}<button class="cup" data-act="cpick" aria-label="Upload a picture">${ico('upload')}</button><span class="cmine">${mine ? picBtn(a.pic, 'Your picture') : ''}</span>${STYLES.map(s => `<button role="radio" data-cs="${s}" aria-label="${s[0].toUpperCase() + s.slice(1)}"><canvas width="128" height="128"></canvas></button>`).join('')}</div>
    <div class="crow"><label class="fld"><span>Text on the cover</span><input id="f-ctext" maxlength="48" placeholder="None" value="${esc(S.ced.g.x || '')}"></label><button class="ib" data-act="creroll" aria-label="Other colours and shapes">${ico('dice')}</button></div>
    ${arts.size ? `<h3 class="sh">From the songs <span>${arts.size}</span></h3><div class="cst" role="radiogroup" aria-label="Song covers">${[...arts].map(([h, v]) => picBtn(h, v.label)).join('')}</div>` : ''}
    <div class="acts"><button class="btn pri" data-act="cuse">Use this cover</button></div>
  </section>`);
  hydrate($('#sheet .panel'));
  cedThumbs(); cedDraw();
}
function cedThumbs() {
  for (const c of $$('#sheet [data-cs] canvas')) genDraw(c.getContext('2d'), 128, { s: c.parentElement.dataset.cs, n: S.ced.g.n });
}
function cedDraw() {
  const { a, g } = S.ced, x = $('#sheet .cpv canvas').getContext('2d'), still_ = g.s === 'orig' || g.s === 'pic';
  for (const b of $$('#sheet [data-cs]')) b.setAttribute('aria-checked', b.dataset.cs === g.s && (g.s !== 'pic' || b.dataset.h === g.h));
  $('#f-ctext').disabled = still_; $('.crow').classList.toggle('off', still_);
  if (!still_) return FONT.then(() => { if (S.ced?.g === g) genDraw(x, 640, g); });
  url(g.s === 'pic' ? `t${g.h}-800.jpg` : a.id + '-800.jpg').then(u => { const im = new Image(); im.onload = () => { if (S.ced?.g === g) x.drawImage(im, 0, 0, 640, 640); }; im.src = u; });
}
// your own picture: cropped square, stored like a song cover (named by its content), shown at once
async function uploadCover(f) {
  if (!S.ced || !f) return;
  if (!/^image\//.test(f.type) && !IMG.test(f.name)) return toast('Pick a picture: JPG, PNG or WebP.');
  try {
    const h = (await sha(await f.arrayBuffer())).slice(0, 16), c = await makeCovers(f);
    await DB.write(`t${h}-320.jpg`, c[320], 'covers'); await DB.write(`t${h}-800.jpg`, c[800], 'covers');
    S.cov.add(`t${h}-320.jpg`).add(`t${h}-800.jpg`);
    for (const z of [320, 800]) { const n = `t${h}-${z}.jpg`, old = S.urls.get(n); if (old) URL.revokeObjectURL(old); S.urls.delete(n); }
    await url(`t${h}-320.jpg`);
    S.ced.tints.set(h, [c.tint, c.tint2]);
    const m = $('#sheet .cmine'); if (!m) return;
    m.innerHTML = picBtn(h, 'Your picture'); hydrate(m);
    S.ced.g = { ...S.ced.g, s: 'pic', h }; cedDraw();
  } catch (e) { console.error(e); toast("That picture couldn't be read. Try a JPG or PNG."); }
}
$('#pickc').onchange = e => { const f = e.target.files[0]; e.target.value = ''; uploadCover(f); };
async function useCover() {
  const { a, g, tints } = S.ced;
  a.gen = g.s === 'orig' || g.s === 'pic' ? null : { s: g.s, n: g.n, x: (g.x || '').trim() };
  if (g.s === 'pic') { a.pic = g.h; a.ptint = tints.get(g.h) || null; } else { a.pic = null; a.ptint = null; }
  a.mtime = Date.now(); await DB.put('albums', a); later();
  back(); toast('Cover changed');
  if (S.pages.length) { S.dirty = true; refreshPage(); } else renderWall();
  if (albumOf(playingId()) === a) nowPlaying(true);
}
function keyForm(mode, text) {
  const k = $('#kform');
  k.innerHTML = mode === 'export'
    ? `<label class="fld"><span>Password</span><input type="password" id="k1" autocomplete="new-password"></label><label class="fld"><span>Repeat password</span><input type="password" id="k2" autocomplete="new-password"></label><p class="err" id="kerr"></p><button class="btn pri" data-act="kdoexport">Download mount.keyring</button>`
    : `<label class="fld"><span>Keyring password</span><input type="password" id="k1" autocomplete="current-password"></label><p class="err" id="kerr"></p><button class="btn pri" data-act="kdoimport">Unlock and sync</button>`;
  S.ktext = text;
  fade(k, true, 8); $('#k1').focus();
}
async function kExport() {
  const a = $('#k1').value, b = $('#k2').value, err = $('#kerr');
  if (a.length < 6) return err.textContent = 'Use at least 6 characters.';
  if (a !== b) return err.textContent = "The passwords don't match.";
  err.textContent = 'Locking…';
  const blob = new Blob([await Keyring.seal({ repo: cfg.repo, token: cfg.token }, a)], { type: 'application/json' });
  const f = new File([blob], 'mount.keyring', { type: 'application/json' });
  if (navigator.canShare?.({ files: [f] }) && matchMedia('(pointer:coarse)').matches) { try { await navigator.share({ files: [f] }); } catch {} }
  else { const l = document.createElement('a'); l.href = URL.createObjectURL(blob); l.download = 'mount.keyring'; l.click(); }
  $('#kform').innerHTML = ''; toast('Keyring exported. Open it on your other device with Import keyring.');
}
async function kImport() {
  const err = $('#kerr'); err.textContent = 'Unlocking…';
  try {
    const r = await Keyring.open(S.ktext, $('#k1').value);
    cfg.repo = r.repo; cfg.token = r.token; save();
    $('.panel').innerHTML = sheetHTML(); toast('Keyring imported'); runSync();
  } catch (e) { err.textContent = e.message; pop($('#k1')); }
}
$('#pickk').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; if ($('#sheet').hidden) await openSheet(); keyForm('import', await f.text()); };

/* ---------- sync ---------- */
const synced = () => !!(cfg.token && cfg.repo);
// quiet: started by auto sync; shows progress only on the sync button, and a toast only when songs moved or it failed
async function runSync(quiet) {
  if (!synced()) { if (!quiet) { toast('Set up sync in Settings first.'); openSheet(); } return; }
  if (S.syncing) return;
  if (quiet && !navigator.onLine) return;
  clearTimeout(S.later);
  S.syncing = true; persist(); syncBtn();
  const st = () => $('#syncst');
  const b = $('#syncb');
  const say = (s, f) => { b.style.setProperty('--sp', f ?? 0); b.title = s; if (st()) st().textContent = s; };
  try {
    const shown = () => { if (S.pages.length) { S.dirty = true; refreshPage(); } else renderWall(true); };
    const r = await Sync.run(say, { covers: () => { reindex(); shown(); if (playingId()) nowPlaying(true); } });
    reindex();
    S.cov = await DB.names('covers');
    for (const a of liveAlbums()) if (hasCover(a) || hasPic(a)) await url(coverFile(a, 320));
    // only say "in sync" when every file arrived
    if (r.bad) toast(`${plural(r.bad, 'file')} didn't download. Sync again to get them.`, 0);
    else if (r.down || r.up) toast(`In sync. ${plural(r.down, 'song')} downloaded, ${r.up} uploaded.`);
    else if (!quiet) toast('In sync');
    if (r.changed) shown();
    if (r.down) analyse();
    navigator.serviceWorker?.getRegistration().then(g => g?.update()).catch(() => {});
  } catch (e) { if (!quiet || e.status) toast(e.message, 0); }
  S.syncing = false; syncBtn(); b.title = 'Sync now'; b.style.removeProperty('--sp');
  if (st()) st().innerHTML = syncText();
}
function syncBtn() { const b = $('#syncb'); b.hidden = !synced(); b.classList.toggle('busy', !!S.syncing); $('#mini .mtog').classList.toggle('busy', !!S.syncing); b.setAttribute('aria-label', S.syncing ? 'Syncing' : 'Sync now'); }
// auto sync: soon after a change, and every 10 minutes while open
function later() { if (!cfg.auto || !synced()) return; clearTimeout(S.later); S.later = setTimeout(() => runSync(true), 20000); }
setInterval(() => { if (cfg.auto && !document.hidden) runSync(true); }, 600000);
addEventListener('online', () => { if (cfg.auto) runSync(true); });

/* ---------- events ---------- */
const ACT = {
  back, mount: () => $('#pickd').click(), settings: () => { tools(false); openSheet(); }, sync: () => runSync(),
  liked: () => { tools(false); S.pages.at(-1)?.k === 'liked' ? back() : openPage({ k: 'liked' }); },
  tools: () => tools(), queue: openQueue,
  player: () => playingId() ? openPlayer() : shuffleAll(), toggle, prev, next, likecur: () => like(playingId()), uptime: () => Uptime.open(new Date().getFullYear()),
  shuffle: () => setShuffle(!cfg.shuffle),
  playall: () => { if (S.list.length) playList(S.list, cfg.shuffle ? null : 0, S.pages.at(-1)); },
  likealbum: () => { const a = S.albums.get(S.pages.at(-1)?.id); if (a) likeAlbum(a); },
  more: e => { const a = S.albums.get(S.pages.at(-1)?.id), r = e.target.closest('button').getBoundingClientRect(); if (a) openMenu(a, r.right, r.top - 6); },
  ghform: () => { const f = $('#ghf'); f.hidden = !f.hidden; if (!f.hidden) { fade(f, true, 8); $('#f-repo').focus(); } },
  creroll: () => { S.ced.g = { ...S.ced.g, n: Math.random() * 2 ** 31 | 0 }; if (S.ced.g.s === 'orig' || S.ced.g.s === 'pic') S.ced.g.s = STYLES[0]; cedThumbs(); cedDraw(); },
  cuse: useCover,
  qclear: () => { q.value = ''; q.dispatchEvent(new Event('input')); q.focus(); },
  savegh: () => {
    cfg.repo = $('#f-repo').value.trim().replace(/^https:\/\/github\.com\/|\.git$|\/$/g, ''); cfg.token = $('#f-token').value.trim(); save();
    $('.panel').innerHTML = sheetHTML(); syncBtn(); idle(); if (!S.pages.length) renderWall();
    if (synced()) runSync(); else toast('Saved');
  },
  tobottom: toBottom, cpick: () => $('#pickc').click(),
  kexport: () => keyForm('export'), kimport: () => $('#pickk').click(), kdoexport: kExport, kdoimport: kImport,
};
document.addEventListener('click', e => {
  if (swipedNow() || lpNow()) return;
  const like_ = e.target.closest('[data-like]');
  if (like_) { e.stopPropagation(); return like(like_.dataset.like); }
  const mo = e.target.closest('[data-more]');
  if (mo) { const r = mo.getBoundingClientRect(); return songMenu(S.tracks.get(mo.dataset.more), r.right, r.top - 6); }
  const qrm = e.target.closest('[data-qrm]');
  if (qrm) return unqueue(+qrm.dataset.qrm);
  const act = e.target.closest('[data-act]');
  if (act) return ACT[act.dataset.act]?.(e);
  const th = e.target.closest('[data-theme-set]');
  if (th) { cfg.theme = th.dataset.themeSet; save(); return applyTheme(); }
  const lk = e.target.closest('[data-lk-set]');
  if (lk) { cfg.lk = lk.dataset.lkSet; save(); return applyLook(); }
  if (e.target.id === 'f-auto') { cfg.auto = e.target.checked; save(); if (cfg.auto) runSync(true); return; }
  if (LOOK[e.target.id]) { cfg[LOOK[e.target.id]] = e.target.checked; save(); return applyLook(); }
  const cs = e.target.closest('[data-cs]');
  if (cs && S.ced) { S.ced.g = { ...S.ced.g, s: cs.dataset.cs, h: cs.dataset.h }; return cedDraw(); }
  const up = e.target.closest('[data-up]');
  if (up) return Uptime.open(+up.dataset.up);
  const tile = e.target.closest('.tile[data-a]');
  if (tile) return openPage({ k: 'album', id: tile.dataset.a }, $('.cvw', tile));
  const qr = e.target.closest('.qrow');
  if (qr) return start(+qr.dataset.q);
  const row = e.target.closest('.row');
  if (row) { const p = S.pages.at(-1); if (playingId() === row.dataset.t) return openPlayer(); playList(S.list, +row.dataset.i, p); }
});
// long-press / right-click on an album cover or a song
let lp = null;
const menuFor = (el, x, y) => el.dataset.a ? openMenu(S.albums.get(el.dataset.a), x, y) : songMenu(S.tracks.get(el.dataset.t), x, y);
const menuEl = t => t.closest('.tile[data-a],.row[data-t]:not(.qrow)');
document.addEventListener('pointerdown', e => {
  const el = menuEl(e.target); if (!el || e.button) return;
  lp = { x: e.clientX, y: e.clientY, tm: setTimeout(() => { S.longpress = true; navigator.vibrate?.(8); menuFor(el, lp.x, lp.y); lp = null; }, 450) };
});
document.addEventListener('pointermove', e => { if (lp && Math.hypot(e.clientX - lp.x, e.clientY - lp.y) > 8) { clearTimeout(lp.tm); lp = null; } });
// lifting the finger after a long press must not also tap whatever the menu opened under it
const lpNow = () => Date.now() - (S.lpUp || 0) < 250;
for (const ev of ['pointerup', 'pointercancel']) document.addEventListener(ev, () => { if (lp) { clearTimeout(lp.tm); lp = null; } if (S.longpress) { S.longpress = false; S.lpUp = Date.now(); } });
document.addEventListener('contextmenu', e => {
  const el = menuEl(e.target); if (!el) return;
  e.preventDefault(); if (menuOpen()) return;
  menuFor(el, e.clientX, e.clientY);
});
// search: just an icon until you tap it; it folds away again when it's empty and you leave it
const q = $('#q'), qs = $('#qs');
q.addEventListener('input', () => {
  const v = q.value.trim(), top = S.pages.at(-1);
  qs.classList.toggle('has', !!q.value);
  if (v) { if (top?.k === 'search') { top.q = v; drawPage(); } else openPage({ k: 'search', q: v }); }
  else if (top?.k === 'search') back();
});
q.addEventListener('focus', () => { qs.classList.add('open'); tools(true); });
q.addEventListener('blur', () => { if (!q.value) qs.classList.remove('open'); });
// on phones only the player bar shows; search, Liked, sync and Settings slide up from the button at its end
const dock = $('#dock');
function tools(open) { open ??= !dock.classList.contains('tools'); dock.classList.toggle('tools', open); $('#mini .mtog').setAttribute('aria-expanded', open); }
addEventListener('pointerdown', e => { if (dock.classList.contains('tools') && !e.target.closest('#dock') && !q.value) tools(false); }, true);
function searchDone() { if (q.value) { q.value = ''; qs.classList.remove('has'); } if (document.activeElement !== q) qs.classList.remove('open'); }
document.addEventListener('input', e => { if (e.target.id === 'f-ctext' && S.ced) { S.ced.g = { ...S.ced.g, x: e.target.value }; cedDraw(); } });
// keys
document.addEventListener('keydown', e => {
  const k = e.key, inField = e.target.matches('input:not([type=checkbox]),textarea');
  if (k === 'Escape') { if (inField && e.target.value && e.target === q) { q.value = ''; q.dispatchEvent(new Event('input')); } else if (inField) e.target.blur(); else back(); return; }
  if (!$('#up').hidden) return Uptime.key(e);
  if (inField || e.ctrlKey || e.metaKey || e.altKey) return;
  if (k === ' ' && !e.target.matches('button,[role=button]')) { e.preventDefault(); toggle(); }
  else if (k === 'Enter' && e.target.matches('.row')) e.target.click();
  else if (k === 'ArrowLeft') seek(au.currentTime - 10);
  else if (k === 'ArrowRight') seek(au.currentTime + 10);
  else if (k === '/') { e.preventDefault(); q.focus(); }
  else if ((k === 'ArrowUp' || k === 'ArrowDown') && $$('#page .row').length) {
    e.preventDefault();
    const rs = $$('#page .row'), i = rs.indexOf(document.activeElement);
    rs[Math.max(0, Math.min(rs.length - 1, i < 0 ? 0 : i + (k === 'ArrowUp' ? 1 : -1)))].focus();
  }
});

/* ---------- boot ---------- */
(async () => {
  applyTheme();
  try { await DB.open(); }
  catch (e) { $('#wall').innerHTML = `<div class="empty"><h1>Storage is blocked</h1><p>This browser window can't store files (private windows usually can't). Open mount in a normal window.</p></div>`; return; }
  const [tr, al, pl, dv] = await Promise.all([DB.all('tracks'), DB.all('albums'), DB.all('plays'), DB.kvget('devs')]);
  for (const t of tr) S.tracks.set(t.id, t);
  for (const a of al) S.albums.set(a.id, a);
  S.plays = pl; for (const p of pl) S.pids.set(p.id, p);
  S.devs = dv || {};
  if (!S.devs[cfg.dev]) setHost(cfg.host);
  reindex();
  S.cov = await DB.names('covers');
  document.body.dataset.lk = cfg.lk; document.body.dataset.dots = cfg.dots ? 1 : 0;
  navigator.storage?.persist?.(); // ask the browser to keep the app and the music, offline
  await Promise.all(liveAlbums().map(a => effGen(a) ? genURL(effGen(a), 320) : url(coverFile(a, 320))));
  renderWall(); syncBtn(); paintShuffle();
  new ResizeObserver(() => document.documentElement.style.setProperty('--dock-h', $('#dock').offsetHeight + 'px')).observe($('#dock'));
  applyVol();
  const tiles = $$('#wall .tile').slice(0, 24);
  if (!reduce.matches && !sessionStorage.getItem('mount:in')) {
    sessionStorage.setItem('mount:in', 1);
    tiles.forEach((t, i) => anim(t, [{ opacity: 0, transform: 'translate(10px,14px) scale(.96)' }, { opacity: 1, transform: 'none' }], { delay: Math.min(i * 10, 200), duration: 240, fill: 'backwards' }));
  }
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
  setTimeout(() => { analyse(); if (cfg.auto) runSync(true); }, 1200);
})();
