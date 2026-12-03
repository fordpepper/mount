'use strict';
const VER = '2.2.0';
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
const fmt = s => { s = Math.max(0, Math.round(s || 0)); return `${s / 60 | 0}:${String(s % 60).padStart(2, '0')}`; };
const num = n => Math.round(n).toLocaleString('en');
const cmp = (a, b) => String(a || '').localeCompare(String(b || ''), undefined, { sensitivity: 'base', numeric: true });
const ico = (id, cls = '') => `<svg class="${cls}"><use href="#i-${id}"/></svg>`;
const sha = async buf => hex(await crypto.subtle.digest('SHA-256', buf));
const ua = navigator.userAgent;

const cfg = Object.assign({ theme: 'system', vol: 1, auto: true, shuffle: false }, JSON.parse(localStorage.getItem('mount') || '{}'));
cfg.dev ||= Math.random().toString(36).slice(2, 10);
cfg.host ||= /Android/.test(ua) ? 'Phone' : /iPhone|iPad/.test(ua) ? 'iPhone' : /Mac/.test(ua) ? 'Mac' : /Win/.test(ua) ? 'Windows PC' : 'Linux PC';
const save = () => localStorage.setItem('mount', JSON.stringify(cfg));
save();

const S = { tracks: new Map(), albums: new Map(), plays: [], pids: new Map(), devs: {}, urls: new Map(), t2a: new Map(), last: new Map(),
  queue: [], qi: -1, src: null, play: null, pages: [], layers: [] };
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
function hashHue(s) { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h % 360; }
function hsl2hex(h, s, l) {
  s /= 100; l /= 100; const k = n => (n + h / 30) % 12, a = s * Math.min(l, 1 - l);
  return '#' + [0, 8, 4].map(n => Math.round(255 * (l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1)))).toString(16).padStart(2, '0')).join('');
}
const lum = h => { const [r, g, b] = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(c => c <= .03928 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b; };
const onTint = h => lum(h) > .36 ? '#15171C' : '#FFFFFF';
// second gradient colour when a cover gave only one: the tint, a little deeper (or lighter, for light tints)
const shade = (h, f = .32) => { const k = onTint(h) === '#FFFFFF' ? 0 : 255; return '#' + [1, 3, 5].map(i => Math.round(parseInt(h.slice(i, i + 2), 16) * (1 - f) + k * f).toString(16).padStart(2, '0')).join(''); };
const albumPal = a => a?.tint ? [a.tint, a.tint2 || shade(a.tint)] : null;
const songPal = t => t?.art && t.tint ? [t.tint, t.tint2 || shade(t.tint)] : albumPal(albumOf(t?.id));
function cover(a, size, cls = '') {
  if (a?.cover) { const n = `${a.id}-${size}.jpg`; return `<img class="cv ${cls}" data-cv="${n}" src="${S.urls.get(n) || ''}" alt="" draggable="false">`; }
  return `<div class="cv gen ${cls}" style="--g:${a ? a.tint : '#5D636E'}"><span>${esc(a?.name || '')}</span></div>`;
}
// a song's own cover (embedded art), else its album's
function songCover(t, size, cls = '') {
  if (t?.art) { const n = `t${t.art}-${size}.jpg`; return `<img class="cv ${cls}" data-cv="${n}" src="${S.urls.get(n) || ''}" alt="" draggable="false">`; }
  return cover(albumOf(t?.id), size, cls);
}
function hydrate(root) {
  for (const img of $$('img[data-cv]', root)) if (!img.getAttribute('src')) url(img.dataset.cv).then(u => { if (u) img.src = u; });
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
function uptimeTile() {
  const now = new Date(), Y = now.getFullYear();
  if (now.getMonth() !== 11 || !yearStats(Y)) return '';
  return `<button class="tile up-tile" data-act="uptime"><div class="cvw"><div class="cv upc"><span>uptime</span><b>${Y}</b></div></div><div class="tt">uptime ${Y}</div><div class="ta">Your year in music</div></button>`;
}
function wallHTML() {
  const L = wallOrder();
  if (!L.length) return `<div class="empty">
    <h1>Nothing mounted yet</h1>
    <p>Each folder you add becomes an album, with its cover.</p>
    <div class="acts"><button class="btn pri" data-act="mount">${ico('folder')}Mount a folder</button>${synced() ? '' : `<button class="btn" data-act="kimport">Import keyring</button>`}</div>
    <p class="hint">${synced() ? 'Or tap sync to bring in the music from your other devices.' : 'Already using mount on another device? Import its keyring.'}</p></div>`;
  return `<div class="wall-in">${uptimeTile()}${L.map(a => `<button class="tile" data-a="${a.id}" aria-label="${esc(a.name)} by ${esc(a.artist)}">
    <div class="cvw" style="--g:${a.tint}">${cover(a, 320)}${a.pinned ? `<span class="badge">${ico('pin-on')}</span>` : ''}</div>
    <div class="tt">${esc(a.name)}</div><div class="ta">${esc(a.artist)}</div></button>`).join('')}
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
  markPlaying(); idle();
}

/* ---------- pages (album / liked / search) ---------- */
function trackRow(t, i, opts = {}) {
  const a = albumOf(t.id), sub = opts.thumb ? `${esc(t.artist)}${a ? ' · ' + esc(a.name) : ''}` : (a && t.artist !== a.artist ? esc(t.artist) : '');
  return `<div class="row" role="button" tabindex="0" data-i="${i}" data-t="${t.id}">
    ${opts.thumb ? `<span class="rth">${songCover(t, 320)}</span>` : `<span class="no">${i + 1}</span>`}
    <span class="rt"><b>${esc(t.title)}</b>${sub ? `<small>${sub}</small>` : ''}</span>
    <button class="ib hb${t.liked ? ' on' : ''}" data-like="${t.id}" aria-label="${t.liked ? 'Unlike' : 'Like'}">${ico(t.liked ? 'heart-on' : 'heart')}</button>
    <span class="du">${fmt(t.dur)}</span></div>`;
}
function head(cv, title, sub, meta, acts) {
  return `<header class="ah"><div class="ahx"><h1>${title}</h1>${sub ? `<p>${sub}</p>` : ''}<p class="meta">${meta}</p><div class="acts">${acts}</div></div><div class="hcv">${cv}</div></header>`;
}
const total = ts => { const m = Math.round(ts.reduce((s, t) => s + (t.dur || 0), 0) / 60); return m >= 60 ? `${m / 60 | 0} h ${m % 60} min` : `${m} min`; };
const playBtn = () => `<button class="btn pri" data-act="playall">${cfg.shuffle ? ico('shuffle') + 'Shuffle' : ico('play') + 'Play'}</button>`;
function pageHTML(p) {
  if (p.k === 'album') {
    const a = S.albums.get(p.id), ts = albumTracks(a), yr = ts.map(t => t.year).filter(Boolean).sort().pop();
    S.list = ts.map(t => t.id);
    return head(cover(a, 800), esc(a.name), esc(a.artist), `${ts.length} song${ts.length === 1 ? '' : 's'}, ${total(ts)}${yr ? ', ' + esc(yr) : ''}`,
      `${playBtn()}<button class="ib${a.pinned ? ' on' : ''}" data-act="pin" aria-label="${a.pinned ? 'Unpin' : 'Pin to corner'}">${ico(a.pinned ? 'pin-on' : 'pin')}</button><button class="ib rm" data-act="remove" aria-label="Remove album">${ico('trash')}</button>`) +
      `<div class="rows">${ts.map((t, i) => trackRow(t, i)).join('')}</div>`;
  }
  if (p.k === 'liked') {
    const ts = [...S.tracks.values()].filter(t => t.liked && !t.deleted).sort((x, y) => (y.likedAt || y.mtime) - (x.likedAt || x.mtime));
    S.list = ts.map(t => t.id);
    return head(`<div class="cv likec">${ico('heart-on')}</div>`, 'Liked songs', '', ts.length ? `${ts.length} song${ts.length === 1 ? '' : 's'}, ${total(ts)}` : 'Tap the heart next to any song to keep it here.',
      ts.length ? playBtn() : '') + `<div class="rows">${ts.map((t, i) => trackRow(t, i, { thumb: 1 })).join('')}</div>`;
  }
  const q = p.q.toLowerCase().split(/\s+/).filter(Boolean), hit = s => q.every(w => s.toLowerCase().includes(w));
  const al = liveAlbums().filter(a => hit(`${a.name} ${a.artist}`)).slice(0, 24);
  const ts = [...S.tracks.values()].filter(t => !t.deleted && albumOf(t.id) && hit(`${t.title} ${t.artist} ${albumOf(t.id).name}`)).slice(0, 80);
  S.list = ts.map(t => t.id);
  if (!al.length && !ts.length) return `<p class="none">No albums or songs match “${esc(p.q)}”.</p>`;
  return (ts.length ? `<div class="rows">${ts.map((t, i) => trackRow(t, i, { thumb: 1 })).join('')}</div><h3 class="sh">Songs</h3>` : '') +
    (al.length ? `<div class="srow">${al.map(a => `<button class="tile" data-a="${a.id}"><div class="cvw" style="--g:${a.tint}">${cover(a, 320)}</div><div class="tt">${esc(a.name)}</div><div class="ta">${esc(a.artist)}</div></button>`).join('')}</div><h3 class="sh">Albums</h3>` : '');
}
function drawPage() {
  const p = S.pages[S.pages.length - 1], pg = $('#page');
  pg.className = 'pg-' + p.k;
  const pl = p.k === 'album' ? albumPal(S.albums.get(p.id)) : null;
  pg.style.cssText = pl ? `--tint:${pl[0]};--tint2:${pl[1]};--on-tint:${onTint(pl[0])}` : '';
  pg.innerHTML = `<div class="bg"></div><div class="sc">${pageHTML(p)}</div>`;
  const sc = $('.sc', pg); sc.scrollTop = sc.scrollHeight; // start at the bottom, in every layout
  hydrate(pg); markPlaying();
}
function openPage(p, fromEl) {
  const pg = $('#page'), first = !S.pages.length, from = visibleRect(fromEl);
  if (!first && S.pages[S.pages.length - 1].k === 'search' && p.k === 'search') { S.pages[S.pages.length - 1] = p; drawPage(); return; }
  S.pages.push(p); pushLayer('page');
  drawPage();
  pg.hidden = false; likedOn();
  const sc = $('.sc', pg); sc.scrollTop = sc.scrollHeight;
  if (first) anim($('.bg', pg), [{ opacity: 0 }, { opacity: 1 }]);
  flip($('.hcv', pg), from);
  fade([$('.ahx', pg), $('.rows', pg), $('.none', pg), $('.srow', pg), ...$$('.sh', pg)].filter(Boolean), true);
}
async function closePage() {
  const pg = $('#page'), p = S.pages.pop(), swiped = S.swipeOut;
  const tile = p.k === 'album' && S.pages.length === 0 ? $(`#wall .tile[data-a="${p.id}"] .cvw`) : null;
  S.swipeOut = false; likedOn();
  if (swiped) {
    still(pg);
    if (S.pages.length) { drawPage(); anim(pg, [{ transform: 'translateX(-18%)', opacity: 0 }, { transform: 'none', opacity: 1 }], { fill: 'none' }); return; }
    if (S.dirty) { renderWall(); S.dirty = false; }
    pg.hidden = true; pg.innerHTML = ''; if ($('#q').value) $('#q').value = '';
    return;
  }
  if (S.pages.length) { await done(fade($('.sc', pg), false, 0)); drawPage(); fade($('.sc', pg), true, 0); return; }
  if (S.dirty) { renderWall(); S.dirty = false; }
  const hc = $('.hcv', pg), to = visibleRect(tile);
  const a = [anim($('.bg', pg), [{ opacity: 1 }, { opacity: 0 }]), ...fade([$('.ahx', pg), $('.rows', pg), $('.none', pg), $('.srow', pg), ...$$('.sh', pg)].filter(Boolean), false)];
  if (to && hc) a.push(flip(hc, to, true)); else if (hc) a.push(...fade(hc, false, 0));
  if (tile) tile.style.visibility = 'hidden';
  await done(a);
  if (tile) tile.style.visibility = '';
  pg.hidden = true; pg.innerHTML = '';
  if ($('#q').value) $('#q').value = '';
}
const likedOn = () => $('[data-act=liked]').classList.toggle('on', S.pages.at(-1)?.k === 'liked');
const refreshPage = () => { if (S.pages.length) { const sc = $('#page .sc'), y = sc?.scrollTop; drawPage(); if (y) $('#page .sc').scrollTop = y; } };

/* ---------- layers + back ---------- */
function pushLayer(n) { S.layers.push(n); history.pushState({ n: S.layers.length }, ''); }
function back() { if (!$('#menu').hidden) return closeMenu(); if (S.layers.length) history.back(); }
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
  S.base = ids.slice(); S.src = src;
  if (cfg.shuffle) { i ??= Math.random() * ids.length | 0; S.queue = [ids[i], ...mix(ids.filter((_, k) => k !== i))]; i = 0; }
  else S.queue = ids.slice();
  await start(i ?? 0);
}
function setShuffle(on) {
  cfg.shuffle = on; save();
  const id = playingId();
  if (id && S.base) {
    if (on) { S.queue = [id, ...mix(S.base.filter(x => x !== id))]; S.qi = 0; }
    else { S.queue = S.base.slice(); S.qi = Math.max(0, S.queue.indexOf(id)); }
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
  catch { if (auto && i < S.queue.length - 1) return start(i + 1, 1); toast(`“${t.title}” isn't on this device yet. Sync to download it.`); return; }
  if (tok !== TOK) return;
  S.qi = i;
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
// loudness: every song is played at about -16 LUFS (like streaming apps); the slider scales on top of that
const TARGET = -16;
const gain = t => t?.lufs == null ? .5 : Math.min(1, 10 ** ((TARGET - t.lufs) / 20));
function applyVol() { au.volume = Math.max(0, Math.min(1, cfg.vol * gain(S.cur))); const v = $('#vol'); v.value = Math.round(cfg.vol * 100); v.style.setProperty('--p', cfg.vol * 100 + '%'); }
$('#vol').addEventListener('input', e => { cfg.vol = e.target.value / 100; applyVol(); save(); });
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
for (const ev of ['play', 'pause', 'ratechange']) au.addEventListener(ev, () => { if ('mediaSession' in navigator) navigator.mediaSession.playbackState = au.paused ? 'paused' : 'playing'; posState(); });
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
    $('.mt b', mini).textContent = t.title; $('.mt span', mini).textContent = t.artist;
    anim($('.mt', mini), [{ opacity: 0, transform: 'translateX(10px)' }, { opacity: 1, transform: 'none' }], { duration: FAST, fill: 'none' });
    drawPlayer();
    markPlaying();
    if ('mediaSession' in navigator) {
      navigator.mediaSession.metadata = new MediaMetadata({ title: t.title, artist: t.artist, album: a?.name || '' });
      // artwork as data: URLs, which every OS media widget can load (blob: URLs fail on some)
      const art = [];
      for (const z of [320, 800]) {
        const n = t.art ? `t${t.art}-${z}.jpg` : a?.cover ? `${a.id}-${z}.jpg` : null;
        if (n) try { art.push({ src: await new Promise(async (ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(await DB.file(n, 'covers')); }), sizes: `${z}x${z}`, type: 'image/jpeg' }); } catch {}
      }
      if (art.length && playingId() === t.id) navigator.mediaSession.metadata = new MediaMetadata({ title: t.title, artist: t.artist, album: a?.name || '', artwork: art });
    }
  }
  markPlaying();
}
function markPlaying() {
  const id = playingId();
  for (const r of $$('.row.on')) if (r.dataset.t !== id) r.classList.remove('on');
  if (id) for (const r of $$(`.row[data-t="${id}"]`)) r.classList.add('on');
  for (const r of $$('.row.on .no')) r.innerHTML = ico(au.paused ? 'pause' : 'play');
  for (const r of $$('.row:not(.on) .no')) if (r.querySelector('svg')) r.textContent = +r.parentElement.dataset.i + 1;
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
  const t = S.tracks.get(playingId()), a = t && albumOf(t.id), p = $('#player');
  if (!t) return;
  $('.pcv', p).innerHTML = songCover(t, 800); hydrate(p);
  if (S.slide) slideIn();
  $('.pt h2', p).textContent = t.title;
  $('.pt p', p).textContent = a ? `${t.artist} · ${a.name}` : t.artist;
  const hb = $('.hb', p); hb.classList.toggle('on', !!t.liked); hb.innerHTML = ico(t.liked ? 'heart-on' : 'heart');
  tick();
}
function openPlayer() {
  if (!playingId()) return;
  const p = $('#player'), from = visibleRect($('#mini .mcv')) || $('#mini .mcv').getBoundingClientRect();
  pushLayer('player'); drawPlayer(); p.hidden = false; tick();
  anim($('.bg', p), [{ opacity: 0 }, { opacity: 1 }]);
  flip($('.pcv', p), from);
  fade([$('.pinfo', p), $('.scrub', p), $('.pctl', p)], true, 24);
}
async function closePlayer() {
  const p = $('#player'), to = $('#mini .mcv').getBoundingClientRect();
  if (S.swipeOut) { S.swipeOut = false; p.hidden = true; still($('.pin', p), $('.bg', p), $('.pcv', p)); return; }
  await done([anim($('.bg', p), [{ opacity: 1 }, { opacity: 0 }]), flip($('.pcv', p), to, true), ...fade([$('.pinfo', p), $('.scrub', p), $('.pctl', p)], false, 24)]);
  p.hidden = true;
}
const seekEl = $('#seek');
seekEl.addEventListener('input', () => { S.seeking = true; const f = seekEl.value / 1000; seekEl.style.setProperty('--p', f * 100 + '%'); $('#t0').textContent = fmt(f * (au.duration || 0)); });
seekEl.addEventListener('change', () => { seek(seekEl.value / 1000 * (au.duration || 0)); S.seeking = false; });

/* ---------- touch gestures ----------
   page: swipe right to go back, swipe a song left to like it
   player bar: swipe sideways for next / previous, up to open the player
   player: drag down to close, swipe the cover sideways for next / previous
   settings: drag down to close; uptime: swipe sideways between cards, down to close
   Each follows the finger, then finishes or springs back. */
const swipedNow = () => Date.now() - (S.swiped || 0) < 350;
function gesture(el, o) {
  let s = null;
  el.addEventListener('touchstart', e => {
    const t = e.touches[0];
    s = e.touches.length === 1 && !e.target.closest(o.skip || 'input') ? { x: t.clientX, y: t.clientY, el: e.target, mode: null, dx: 0, dy: 0, h: [] } : null;
  }, { passive: true });
  el.addEventListener('touchmove', e => {
    if (!s) return;
    const t = e.touches[0], dx = t.clientX - s.x, dy = t.clientY - s.y;
    if (!s.mode) {
      if (Math.hypot(dx, dy) < 10) return;
      s.mode = o.begin(Math.abs(dx) > Math.abs(dy) ? 'x' : 'y', dx, dy, s.el);
      if (!s.mode) { s = null; return; }
    }
    if (e.cancelable) e.preventDefault();
    s.dx = dx; s.dy = dy; s.h.push([e.timeStamp, t.clientX, t.clientY]);
    while (s.h.length > 2 && e.timeStamp - s.h[0][0] > 100) s.h.shift();
    o.move(s.mode, dx, dy);
  }, { passive: false });
  const end = e => {
    if (!s?.mode) { s = null; return; }
    const a = s.h[0], b = s.h.at(-1), dt = Math.max(1, b[0] - a[0]), cancel = e.type === 'touchcancel';
    S.swiped = Date.now();
    o.end(s.mode, s.dx, s.dy, cancel ? 0 : (b[1] - a[1]) / dt, cancel ? 0 : (b[2] - a[2]) / dt, cancel);
    s = null;
  };
  el.addEventListener('touchend', end); el.addEventListener('touchcancel', end);
}
const SNAP = 220;
const tr = (x, y) => `translate(${x}px,${y}px)`;
// finish a drag: animate from where the finger left it, to the end state
const fly = (el, from, to, ms = SNAP) => { el.style.transform = el.style.opacity = ''; return anim(el, [from, to], { duration: ms, easing: EASE }); };
const back_ = el => fly(el, { transform: el.style.transform || 'none', opacity: el.style.opacity || 1 }, { transform: 'none', opacity: 1 }).finished.then(() => still(el));

gesture($('#page'), {
  skip: '.srow,input',
  begin(ax, dx, dy, t) {
    if (ax !== 'x') return;
    if (dx > 0) { still($('#page')); return 'back'; }
    const r = t.closest('.row'); if (r) { S.grow = r; return 'like'; }
  },
  move(m, dx) {
    if (m === 'back') $('#page').style.transform = tr(Math.max(0, dx), 0);
    else { const x = Math.max(-120, Math.min(0, dx)); S.grow.style.transform = tr(x, 0); S.grow.classList.toggle('arm', x < -72); }
  },
  end(m, dx, dy, vx, vy, cancel) {
    const pg = $('#page');
    if (m === 'back') {
      if (!cancel && (dx > innerWidth * .3 || vx > .5)) fly(pg, { transform: tr(Math.max(0, dx), 0) }, { transform: tr(innerWidth, 0) }, 200).finished.then(() => { S.swipeOut = true; back(); });
      else back_(pg);
      return;
    }
    const r = S.grow, x = Math.max(-120, Math.min(0, dx)); S.grow = null;
    r.classList.remove('arm'); back_(r);
    if (!cancel && x <= -72) like(r.dataset.t);
  },
});

function slideIn() {
  const d = S.slide, c = $('#player .pcv'); S.slide = 0; clearTimeout(S.slideT);
  still(c); anim(c, [{ transform: tr(d * innerWidth * .4, 0), opacity: 0 }, { transform: 'none', opacity: 1 }], { fill: 'none' });
}
const canNext = () => S.qi < S.queue.length - 1;
gesture($('#player'), {
  skip: 'input',
  begin(ax, dx, dy, t) {
    const p = $('#player');
    if (ax === 'y' && dy > 0) { still($('.pin', p), $('.bg', p), $('.pcv', p), ...$$('.pinfo,.scrub,.pctl,.vol', p)); return 'close'; }
    if (ax === 'x' && t.closest('.pcv')) { still($('.pcv', p)); return 'skip'; }
  },
  move(m, dx, dy) {
    const p = $('#player');
    if (m === 'close') { $('.pin', p).style.transform = tr(0, Math.max(0, dy)); $('.bg', p).style.opacity = 1 - Math.min(1, Math.max(0, dy) / innerHeight) * .8; }
    else { const edge = dx < 0 && !canNext() ? .3 : 1; $('.pcv', p).style.transform = `${tr(dx * edge, 0)} rotate(${dx * edge / innerWidth * 5}deg)`; }
  },
  end(m, dx, dy, vx, vy, cancel) {
    const p = $('#player'), pin = $('.pin', p), bg = $('.bg', p), c = $('.pcv', p);
    if (m === 'close') {
      if (!cancel && (dy > innerHeight * .2 || vy > .5)) {
        fly(bg, { opacity: bg.style.opacity || 1 }, { opacity: 0 }, 200);
        fly(pin, { transform: pin.style.transform }, { transform: tr(0, innerHeight) }, 200).finished.then(() => { S.swipeOut = true; back(); });
      } else { back_(pin); back_(bg); }
      return;
    }
    const dir = dx < 0 ? 1 : -1;
    if (cancel || !(Math.abs(dx) > innerWidth * .25 || Math.abs(vx) > .5) || (dir > 0 && !canNext())) return back_(c);
    fly(c, { transform: c.style.transform }, { transform: tr(-dir * innerWidth * .7, 0), opacity: 0 }, 180).finished.then(() => {
      S.slide = dir; dir > 0 ? next() : prev();
      S.slideT = setTimeout(() => { if (S.slide) slideIn(); }, 350); // previous only rewound the song
    });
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
  begin(ax, dx, dy, t) {
    const p = $('#sheet .panel');
    if (ax === 'y' && dy > 0 && p.scrollTop <= 0 && !t.closest('input')) { still(p, $('#sheet .shade')); return 'close'; }
  },
  move(m, dx, dy) { const p = $('#sheet .panel'); p.style.transform = tr(0, Math.max(0, dy)); $('#sheet .shade').style.opacity = 1 - Math.min(1, Math.max(0, dy) / p.offsetHeight); },
  end(m, dx, dy, vx, vy, cancel) {
    const p = $('#sheet .panel'), sh = $('#sheet .shade');
    if (!cancel && (dy > p.offsetHeight * .25 || vy > .5)) {
      fly(sh, { opacity: sh.style.opacity || 1 }, { opacity: 0 }, 200);
      fly(p, { transform: p.style.transform }, { transform: tr(0, p.offsetHeight) }, 200).finished.then(() => { S.swipeOut = true; back(); });
    } else { back_(p); back_(sh); }
  },
});

gesture($('#up'), {
  skip: 'button',
  begin(ax, dx, dy) { if (ax === 'x') return 'card'; if (dy > 0) { still($('#up')); return 'close'; } },
  move(m, dx, dy) {
    const u = $('#up');
    if (m === 'card') { const c = $('.ucard:last-child .uin', u); if (c) { still(c); c.style.transform = tr(dx, 0); } }
    else { u.style.transform = tr(0, Math.max(0, dy)); u.style.opacity = 1 - Math.min(.6, Math.max(0, dy) / innerHeight); }
  },
  end(m, dx, dy, vx, vy, cancel) {
    const u = $('#up');
    if (m === 'close') {
      if (!cancel && (dy > innerHeight * .2 || vy > .5)) fly(u, { transform: u.style.transform, opacity: u.style.opacity }, { transform: tr(0, innerHeight), opacity: 0 }, 200).finished.then(() => { S.swipeOut = true; back(); });
      else back_(u);
      return;
    }
    const c = $('.ucard:last-child .uin', u);
    if (cancel || !(Math.abs(dx) > 60 || Math.abs(vx) > .45) || !Uptime.step(dx < 0 ? 1 : -1)) { if (c) back_(c); }
  },
});

/* ---------- likes, pins, removal ---------- */
function like(id) {
  const t = S.tracks.get(id); if (!t) return;
  t.liked = t.liked ? 0 : 1; t.likedAt = Date.now(); t.mtime = Date.now(); DB.put('tracks', t);
  for (const b of $$(`[data-like="${id}"]`)) { b.classList.toggle('on', !!t.liked); b.innerHTML = ico(t.liked ? 'heart-on' : 'heart'); b.setAttribute('aria-label', t.liked ? 'Unlike' : 'Like'); pop(b); }
  if (playingId() === id) { drawPlayer(); pop($('#player .hb')); }
  toast(t.liked ? 'Added to Liked songs' : 'Removed from Liked songs'); later();
  if (S.pages.at(-1)?.k === 'liked' && !t.liked) refreshPage();
}
const pop = el => el && anim(el, [{ transform: 'scale(.82)' }, { transform: 'scale(1.12)', offset: .55 }, { transform: 'none' }], { duration: MOVE(), fill: 'none' });
function pin(a) {
  a.pinned = a.pinned ? 0 : Date.now(); a.mtime = Date.now(); DB.put('albums', a);
  toast(a.pinned ? `Pinned “${a.name}” to the corner` : `Unpinned “${a.name}”`); later();
  if (S.pages.length) { S.dirty = true; refreshPage(); } else renderWall(true);
}
async function removeAlbum(a) {
  a.deleted = 1; a.mtime = Date.now(); await DB.put('albums', a);
  const keep = new Set(liveAlbums().flatMap(x => x.tracks));
  const gone = a.tracks.map(id => S.tracks.get(id)).filter(t => t && !keep.has(t.id) && !t.deleted);
  for (const t of gone) { t.deleted = 1; t.mtime = Date.now(); DB.remove(t.id + '.' + t.ext); }
  await DB.put('tracks', gone);
  for (const n of [a.id + '-320.jpg', a.id + '-800.jpg']) DB.remove(n, 'covers');
  const arts = new Set([...S.tracks.values()].filter(t => !t.deleted).map(t => t.art));
  for (const h of new Set(gone.map(t => t.art))) if (h && !arts.has(h)) for (const k of [320, 800]) DB.remove(`t${h}-${k}.jpg`, 'covers');
  if (gone.some(t => t.id === playingId())) { au.pause(); }
  reindex(); toast(`Removed “${a.name}”`); later();
  if (S.pages.at(-1)?.id === a.id) { S.dirty = true; back(); } else renderWall(true);
}

/* ---------- menu ---------- */
function openMenu(a, x, y) {
  const m = $('#menu');
  const items = [['play', 'Play', () => playList(albumTracks(a).map(t => t.id), 0, { k: 'album', id: a.id })],
    ['pin', a.pinned ? 'Unpin from corner' : 'Pin to corner', () => pin(a)],
    ['x', 'Remove album', 'confirm']];
  m.innerHTML = `<p>${esc(a.name)}</p>` + items.map(([i, l], k) => `<button role="menuitem" data-k="${k}"${k === 2 ? ' class="danger"' : ''}>${ico(i)}${l}</button>`).join('');
  m.hidden = false;
  const w = m.offsetWidth, h = m.offsetHeight;
  m.style.left = Math.max(8, Math.min(innerWidth - w - 8, x - w)) + 'px';
  m.style.top = Math.max(8, Math.min(innerHeight - h - 8, y - h)) + 'px';
  m.style.transformOrigin = 'bottom right';
  anim(m, [{ opacity: 0, transform: 'scale(.94)' }, { opacity: 1, transform: 'none' }], { duration: FAST, fill: 'none' });
  m.onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    const it = items[+b.dataset.k];
    if (it[2] === 'confirm') { it[2] = () => removeAlbum(a); b.innerHTML = `${ico('x')}Tap again to remove`; pop(b); return; }
    closeMenu(); it[2]();
  };
  $('button', m).focus({ preventScroll: true });
}
function closeMenu() { const m = $('#menu'); if (m.hidden) return; anim(m, [{ opacity: 1 }, { opacity: 0 }], { duration: FAST }).finished.then(() => { m.hidden = true; m.getAnimations().forEach(x => x.cancel()); }); }
addEventListener('pointerdown', e => { if (!$('#menu').hidden && !e.target.closest('#menu')) closeMenu(); }, true);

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
        await DB.write(`t${h}-320.jpg`, c[320], 'covers'); await DB.write(`t${h}-800.jpg`, c[800], 'covers');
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
    let covers = await DB.names('covers');
    for (const t of [...S.tracks.values()]) {
      const art = t.art === undefined || (t.art && (!covers.has(`t${t.art}-320.jpg`) || !t.tint2)), lu = t.lufs === undefined;
      if (t.deleted || !audio.has(t.id + '.' + t.ext) || !(art || lu)) continue;
      try {
        const buf = await (await DB.file(t.id + '.' + t.ext)).arrayBuffer();
        if (art) Object.assign(t, await saveArt(Tags.read(buf, t.file || '').pic));
        if (lu) t.lufs = await loudness(buf).catch(() => null);
      } catch { t.art ??= 0; t.lufs ??= null; }
      await DB.put('tracks', t);
      covers = await DB.names('covers');
      if (t.id === playingId()) { if (art) nowPlaying(true); applyVol(); }
      await new Promise(r => setTimeout(r, 40));
    }
    if (S.pages.length) refreshPage();
  } finally { S.deriving = false; }
  if (S.again) analyse();
}
const mostCommon = arr => { const m = new Map(); let best = null, bn = 0; for (const x of arr) { if (!x) continue; const v = (m.get(x) || 0) + 1; m.set(x, v); if (v > bn) { bn = v; best = x; } } return [best, bn]; };
async function makeAlbum(name, ts, coverBlob) {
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
  if (coverBlob && !a.cover) {
    try {
      const c = await makeCovers(coverBlob);
      await DB.write(a.id + '-320.jpg', c[320], 'covers'); await DB.write(a.id + '-800.jpg', c[800], 'covers');
      for (const k of [320, 800]) { const old = S.urls.get(`${a.id}-${k}.jpg`); if (old) URL.revokeObjectURL(old); S.urls.delete(`${a.id}-${k}.jpg`); }
      await url(a.id + '-320.jpg');
      a.cover = 1; a.tint = c.tint; a.tint2 = c.tint2;
    } catch (e) { console.error(e); }
  }
  if (!a.cover) { a.tint = hsl2hex(hashHue(name), 42, 44); a.tint2 = hsl2hex(hashHue(name) + 36, 48, 32); }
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
function sheetHTML() {
  const years = [...new Set(S.plays.map(p => new Date(p.s).getFullYear()))].sort((a, b) => b - a);
  const size = liveAlbums().length, songs = [...S.tracks.values()].filter(t => !t.deleted).length;
  return `<div class="grip"></div>
  <section><h2>${ico('sync')}Sync</h2>
    <p class="st" id="syncst">${synced() ? (S.syncing ? 'Syncing…' : `Last synced ${ago(cfg.synced)}. Tap ${ico('sync', 'inl')} in the bar to sync now.`) : 'Not set up. Sync keeps your music, likes and listening history the same on all your devices.'}</p>
    <label class="sw"><span><b>Sync automatically</b><small>When mount opens, a little after you change something, and every 10 minutes while it's open.</small></span><input type="checkbox" id="f-auto"${cfg.auto ? ' checked' : ''}><i></i></label>
  </section>
  <section><h2>${ico('key')}Keyring</h2>
    <p class="st">One file with everything another device needs to sync, locked with a password.</p>
    <div class="acts">${synced() ? `<button class="btn" data-act="kexport">Export keyring</button>` : ''}<button class="btn" data-act="kimport">Import keyring</button></div>
    <div id="kform"></div>
  </section>
  <section><h2>${ico('github')}GitHub repository</h2>
    <p class="st">Create an empty private repository and a <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener">fine-grained token</a> with access to only that repository and the permission Contents: read and write.</p>
    <label class="fld"><span>Repository</span><input id="f-repo" placeholder="you/mount-data" value="${esc(cfg.repo || '')}" autocapitalize="off" spellcheck="false"></label>
    <label class="fld"><span>Token</span><input id="f-token" type="password" placeholder="github_pat_…" value="${esc(cfg.token || '')}" autocomplete="off"></label>
    <button class="btn" data-act="savegh">Save</button>
  </section>
  <section><h2>${ico('device')}This device</h2>
    <label class="fld"><span>Name</span><input id="f-host" value="${esc(cfg.host)}" maxlength="24"></label>
    <div class="seg" role="radiogroup" aria-label="Appearance">${['system', 'light', 'dark'].map(t => `<button role="radio" aria-checked="${cfg.theme === t}" data-theme-set="${t}">${t[0].toUpperCase() + t.slice(1)}</button>`).join('')}</div>
  </section>
  <section><h2>${ico('vinyl')}Library</h2>
    <p class="st">${size} album${size === 1 ? '' : 's'}, ${songs} song${songs === 1 ? '' : 's'} on this device<span id="dfu"></span>. To add more, use the folder tile at the top of your albums, or drop folders on this window.</p>
  </section>
  ${years.length ? `<section><h2>${ico('chart')}uptime</h2><p class="st">Your year in music, from every device.</p><div class="acts">${years.map(y => `<button class="btn" data-up="${y}">${y}</button>`).join('')}</div></section>` : ''}
  <p class="ver">mount ${VER}</p>`;
}
async function openSheet() {
  const sh = $('#sheet'), p = $('.panel', sh);
  p.innerHTML = sheetHTML(); sh.hidden = false; pushLayer('sheet');
  anim($('.shade', sh), [{ opacity: 0 }, { opacity: 1 }]);
  anim(p, reduce.matches ? [{ opacity: 0 }, { opacity: 1 }] : [{ transform: 'translateY(100%)' }, { transform: 'none' }]);
  const e = await navigator.storage.estimate?.(), dfu = $('#dfu');
  if (e && dfu) dfu.textContent = ` · ${(e.usage / 1e9).toFixed(2)} GB used${cfg.rsize ? `, ${(cfg.rsize / 1e9).toFixed(2)} GB on GitHub` : ''}`;
}
async function closeSheet() {
  const sh = $('#sheet'), p = $('.panel', sh);
  const h = $('#f-host')?.value.trim(); if (h && h !== cfg.host) setHost(h);
  if (S.swipeOut) { S.swipeOut = false; sh.hidden = true; still(p, $('.shade', sh)); return; }
  await done([anim($('.shade', sh), [{ opacity: 1 }, { opacity: 0 }]), anim(p, reduce.matches ? [{ opacity: 1 }, { opacity: 0 }] : [{ transform: 'none' }, { transform: 'translateY(100%)' }])]);
  sh.hidden = true;
}
function setHost(n) { cfg.host = n.slice(0, 24); save(); S.devs[cfg.dev] = { name: cfg.host, mtime: Date.now() }; DB.kvset('devs', S.devs); }
function applyTheme() {
  document.documentElement.dataset.theme = cfg.theme; setTint();
  for (const b of $$('[data-theme-set]')) b.setAttribute('aria-checked', b.dataset.themeSet === cfg.theme);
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
    const r = await Sync.run(say);
    reindex();
    for (const a of liveAlbums()) if (a.cover) await url(a.id + '-320.jpg');
    if (r.down || r.up) toast(`In sync. ${r.down} song${r.down === 1 ? '' : 's'} downloaded, ${r.up} uploaded.`);
    else if (!quiet) toast('In sync');
    if (r.changed) { if (S.pages.length) { S.dirty = true; refreshPage(); } else renderWall(true); }
    if (r.down) analyse();
    navigator.serviceWorker?.getRegistration().then(g => g?.update()).catch(() => {});
  } catch (e) { if (!quiet || e.status) toast(e.message, 0); }
  S.syncing = false; syncBtn(); b.title = 'Sync now'; b.style.removeProperty('--sp');
  if (st()) st().innerHTML = `Last synced ${ago(cfg.synced)}. Tap ${ico('sync', 'inl')} in the bar to sync now.`;
}
function syncBtn() { const b = $('#syncb'); b.hidden = !synced(); b.classList.toggle('busy', !!S.syncing); b.setAttribute('aria-label', S.syncing ? 'Syncing' : 'Sync now'); }
// auto sync: soon after a change, and every 10 minutes while open
function later() { if (!cfg.auto || !synced()) return; clearTimeout(S.later); S.later = setTimeout(() => runSync(true), 20000); }
setInterval(() => { if (cfg.auto && !document.hidden) runSync(true); }, 600000);
addEventListener('online', () => { if (cfg.auto) runSync(true); });

/* ---------- events ---------- */
const ACT = {
  back, mount: () => $('#pickd').click(), settings: openSheet, sync: () => runSync(),
  liked: () => S.pages.at(-1)?.k === 'liked' ? back() : openPage({ k: 'liked' }),
  player: () => playingId() ? openPlayer() : shuffleAll(), toggle, prev, next, likecur: () => like(playingId()), uptime: () => Uptime.open(new Date().getFullYear()),
  shuffle: () => setShuffle(!cfg.shuffle),
  playall: () => { if (S.list.length) playList(S.list, cfg.shuffle ? null : 0, S.pages.at(-1)); },
  pin: () => { const a = S.albums.get(S.pages.at(-1)?.id); if (a) pin(a); },
  remove: e => {
    const a = S.albums.get(S.pages.at(-1)?.id), b = e.target.closest('button');
    if (!a) return;
    if (b.classList.contains('sure')) return removeAlbum(a);
    b.classList.add('sure'); b.innerHTML = `${ico('trash')}<span>Tap again to remove</span>`; pop(b);
    setTimeout(() => { if (b.isConnected) { b.classList.remove('sure'); b.innerHTML = ico('trash'); } }, 3000);
  },
  savegh: () => {
    cfg.repo = $('#f-repo').value.trim().replace(/^https:\/\/github\.com\/|\.git$|\/$/g, ''); cfg.token = $('#f-token').value.trim(); save();
    $('.panel').innerHTML = sheetHTML(); syncBtn(); idle(); if (!S.pages.length) renderWall();
    if (synced()) runSync(); else toast('Saved');
  },
  kexport: () => keyForm('export'), kimport: () => $('#pickk').click(), kdoexport: kExport, kdoimport: kImport,
};
document.addEventListener('click', e => {
  if (swipedNow()) return;
  const like_ = e.target.closest('[data-like]');
  if (like_) { e.stopPropagation(); return like(like_.dataset.like); }
  const act = e.target.closest('[data-act]');
  if (act) return ACT[act.dataset.act]?.(e);
  // tapping the big cover, or empty space around a page or the player, goes back
  if (e.target.closest('#page .hcv, #player .pcv') || e.target.matches('#page .sc, #page .ah, #player .pin')) return back();
  const th = e.target.closest('[data-theme-set]');
  if (th) { cfg.theme = th.dataset.themeSet; save(); return applyTheme(); }
  if (e.target.id === 'f-auto') { cfg.auto = e.target.checked; save(); if (cfg.auto) runSync(true); return; }
  const up = e.target.closest('[data-up]');
  if (up) return Uptime.open(+up.dataset.up);
  if (S.longpress) { S.longpress = false; return; }
  const tile = e.target.closest('.tile[data-a]');
  if (tile) return openPage({ k: 'album', id: tile.dataset.a }, $('.cvw', tile));
  const row = e.target.closest('.row');
  if (row) { const p = S.pages.at(-1); if (playingId() === row.dataset.t) return openPlayer(); playList(S.list, +row.dataset.i, p); }
});
// long-press / right-click on an album cover
let lp = null;
document.addEventListener('pointerdown', e => {
  const tile = e.target.closest('.tile[data-a]'); if (!tile || e.button) return;
  lp = { x: e.clientX, y: e.clientY, tm: setTimeout(() => { S.longpress = true; navigator.vibrate?.(8); openMenu(S.albums.get(tile.dataset.a), lp.x, lp.y); lp = null; }, 450) };
});
document.addEventListener('pointermove', e => { if (lp && Math.hypot(e.clientX - lp.x, e.clientY - lp.y) > 8) { clearTimeout(lp.tm); lp = null; } });
document.addEventListener('pointerup', () => { if (lp) { clearTimeout(lp.tm); lp = null; } });
document.addEventListener('pointercancel', () => { if (lp) { clearTimeout(lp.tm); lp = null; } });
document.addEventListener('contextmenu', e => {
  const tile = e.target.closest('.tile[data-a]'); if (!tile) return;
  e.preventDefault(); if (!$('#menu').hidden) return;
  openMenu(S.albums.get(tile.dataset.a), e.clientX, e.clientY);
});
// search
const q = $('#q');
q.addEventListener('input', () => {
  const v = q.value.trim(), top = S.pages.at(-1);
  if (v) { if (top?.k === 'search') { top.q = v; drawPage(); } else openPage({ k: 'search', q: v }); }
  else if (top?.k === 'search') back();
});
// keys
document.addEventListener('keydown', e => {
  const k = e.key, inField = e.target.matches('input,textarea');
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
  await Promise.all(liveAlbums().filter(a => a.cover).map(a => url(a.id + '-320.jpg')));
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
