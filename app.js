'use strict';
const VER = '2.0.0';
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
const fmt = s => { s = Math.max(0, Math.round(s || 0)); return `${s / 60 | 0}:${String(s % 60).padStart(2, '0')}`; };
const num = n => Math.round(n).toLocaleString('en');
const cmp = (a, b) => String(a || '').localeCompare(String(b || ''), undefined, { sensitivity: 'base', numeric: true });
const ico = (id, cls = '') => `<svg class="${cls}"><use href="#i-${id}"/></svg>`;
const sha = async buf => hex(await crypto.subtle.digest('SHA-256', buf));
const ua = navigator.userAgent;

const cfg = Object.assign({ theme: 'system', vol: 1 }, JSON.parse(localStorage.getItem('mount') || '{}'));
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
function cover(a, size, cls = '') {
  if (a?.cover) { const n = `${a.id}-${size}.jpg`; return `<img class="cv ${cls}" data-cv="${n}" src="${S.urls.get(n) || ''}" alt="" draggable="false">`; }
  return `<div class="cv gen ${cls}" style="--g:${a ? a.tint : '#5D636E'}"><span>${esc(a?.name || '')}</span></div>`;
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
    <div class="acts"><button class="btn pri" data-act="mount">${ico('folder')}Mount a folder</button>${cfg.token ? `<button class="btn" data-act="sync">${ico('sync')}Sync now</button>` : `<button class="btn" data-act="settings">Set up sync</button>`}</div>
    <p class="hint">You can also drop folders anywhere on this window.</p></div>`;
  return `<div class="wall-in">${uptimeTile()}${L.map(a => `<button class="tile" data-a="${a.id}" aria-label="${esc(a.name)} by ${esc(a.artist)}">
    <div class="cvw" style="--g:${a.tint}">${cover(a, 320)}${a.pinned ? `<span class="badge">${ico('pin')}</span>` : ''}</div>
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
  markPlaying();
}

/* ---------- pages (album / liked / search) ---------- */
function trackRow(t, i, opts = {}) {
  const a = albumOf(t.id), sub = opts.thumb ? `${esc(t.artist)}${a ? ' · ' + esc(a.name) : ''}` : (a && t.artist !== a.artist ? esc(t.artist) : '');
  return `<div class="row" role="button" tabindex="0" data-i="${i}" data-t="${t.id}">
    ${opts.thumb ? `<span class="rth">${cover(a, 320)}</span>` : `<span class="no">${i + 1}</span>`}
    <span class="rt"><b>${esc(t.title)}</b>${sub ? `<small>${sub}</small>` : ''}</span>
    <button class="ib hb${t.liked ? ' on' : ''}" data-like="${t.id}" aria-label="${t.liked ? 'Unlike' : 'Like'}">${ico(t.liked ? 'heart-on' : 'heart')}</button>
    <span class="du">${fmt(t.dur)}</span></div>`;
}
function head(cv, title, sub, meta, acts) {
  return `<header class="ah"><div class="ahx"><h1>${title}</h1>${sub ? `<p>${sub}</p>` : ''}<p class="meta">${meta}</p><div class="acts">${acts}</div></div><div class="hcv">${cv}</div></header>`;
}
const total = ts => { const m = Math.round(ts.reduce((s, t) => s + (t.dur || 0), 0) / 60); return m >= 60 ? `${m / 60 | 0} h ${m % 60} min` : `${m} min`; };
function pageHTML(p) {
  if (p.k === 'album') {
    const a = S.albums.get(p.id), ts = albumTracks(a), yr = ts.map(t => t.year).filter(Boolean).sort().pop();
    S.list = ts.map(t => t.id);
    return head(cover(a, 800), esc(a.name), esc(a.artist), `${ts.length} song${ts.length === 1 ? '' : 's'}, ${total(ts)}${yr ? ', ' + esc(yr) : ''}`,
      `<button class="btn pri" data-act="playall">${ico('play')}Play</button><button class="ib${a.pinned ? ' on' : ''}" data-act="pin" aria-label="${a.pinned ? 'Unpin' : 'Pin to corner'}">${ico('pin')}</button><button class="ib" data-act="amenu" aria-label="More">${ico('more')}</button>`) +
      `<div class="rows">${ts.map((t, i) => trackRow(t, i)).join('')}</div>`;
  }
  if (p.k === 'liked') {
    const ts = [...S.tracks.values()].filter(t => t.liked && !t.deleted).sort((x, y) => (y.likedAt || y.mtime) - (x.likedAt || x.mtime));
    S.list = ts.map(t => t.id);
    return head(`<div class="cv likec">${ico('heart-on')}</div>`, 'Liked songs', '', ts.length ? `${ts.length} song${ts.length === 1 ? '' : 's'}, ${total(ts)}` : 'Tap the heart next to any song to keep it here.',
      ts.length ? `<button class="btn pri" data-act="playall">${ico('play')}Play</button>` : '') + `<div class="rows">${ts.map((t, i) => trackRow(t, i, { thumb: 1 })).join('')}</div>`;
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
  const tint = p.k === 'album' ? S.albums.get(p.id)?.tint : null;
  pg.style.cssText = tint ? `--tint:${tint};--on-tint:${onTint(tint)}` : '';
  pg.innerHTML = `<div class="bg"></div><div class="sc">${pageHTML(p)}</div>`;
  hydrate(pg); markPlaying();
}
function openPage(p, fromEl) {
  const pg = $('#page'), first = !S.pages.length, from = visibleRect(fromEl);
  if (!first && S.pages[S.pages.length - 1].k === 'search' && p.k === 'search') { S.pages[S.pages.length - 1] = p; drawPage(); return; }
  S.pages.push(p); pushLayer('page');
  drawPage();
  pg.hidden = false; $('#back').hidden = false;
  if (first) anim($('.bg', pg), [{ opacity: 0 }, { opacity: 1 }]);
  flip($('.hcv', pg), from);
  fade([$('.ahx', pg), $('.rows', pg), $('.none', pg), $('.srow', pg), ...$$('.sh', pg)].filter(Boolean), true);
  anim($('#back'), [{ opacity: 0, transform: 'scale(.6)' }, { opacity: 1, transform: 'none' }], { duration: FAST });
}
async function closePage() {
  const pg = $('#page'), p = S.pages.pop();
  const tile = p.k === 'album' && S.pages.length === 0 ? $(`#wall .tile[data-a="${p.id}"] .cvw`) : null;
  if (S.pages.length) { await done(fade($('.sc', pg), false, 0)); drawPage(); fade($('.sc', pg), true, 0); return; }
  if (S.dirty) { renderWall(); S.dirty = false; }
  const hc = $('.hcv', pg), to = visibleRect(tile);
  const a = [anim($('.bg', pg), [{ opacity: 1 }, { opacity: 0 }]), ...fade([$('.ahx', pg), $('.rows', pg), $('.none', pg), $('.srow', pg), ...$$('.sh', pg)].filter(Boolean), false)];
  if (to && hc) a.push(flip(hc, to, true)); else if (hc) a.push(...fade(hc, false, 0));
  if (tile) tile.style.visibility = 'hidden';
  await done(a);
  if (tile) tile.style.visibility = '';
  pg.hidden = true; pg.innerHTML = ''; $('#back').hidden = true;
  if ($('#q').value) $('#q').value = '';
}
const refreshPage = () => { if (S.pages.length) { const sc = $('#page .sc'), y = sc?.scrollTop; drawPage(); if (y) $('#page .sc').scrollTop = y; } };

/* ---------- layers + back ---------- */
function pushLayer(n) { S.layers.push(n); history.pushState({ n: S.layers.length }, ''); }
function back() { if (!$('#menu').hidden) return closeMenu(); if (S.layers.length) history.back(); }
addEventListener('popstate', () => {
  const n = S.layers.pop();
  if (n === 'page') closePage(); else if (n === 'player') closePlayer(); else if (n === 'sheet') closeSheet(); else if (n === 'up') Uptime.close();
});

/* ---------- player ---------- */
const playingId = () => S.qi >= 0 ? S.queue[S.qi] : null;
let TOK = 0;
async function playList(ids, i, src) { S.queue = ids.slice(); S.src = src; await start(i); }
async function start(i) {
  finish(false);
  const tok = ++TOK, t = S.tracks.get(S.queue[i]);
  if (!t) return;
  let f;
  try { f = await DB.file(t.id + '.' + t.ext); } catch { toast(`“${t.title}” isn't on this device yet. Sync to download it.`); return; }
  if (tok !== TOK) return;
  S.qi = i;
  if (S.url) URL.revokeObjectURL(S.url);
  au.src = S.url = URL.createObjectURL(f);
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
function next() { if (S.qi < S.queue.length - 1) start(S.qi + 1); }
function prev() { if (au.currentTime > 3 || S.qi <= 0) au.currentTime = 0; else start(S.qi - 1); }
function toggle() { if (!playingId()) { if (S.list?.length && S.pages.length) playList(S.list, 0, S.pages.at(-1)); return; } au.paused ? au.play() : au.pause(); }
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
  if (S.qi < S.queue.length - 1) start(S.qi + 1);
  else { au.currentTime = 0; S.ended = true; nowPlaying(); }
});
au.addEventListener('play', () => {
  if (!S.play && playingId()) { S.play = { id: cfg.dev + '-' + Date.now().toString(36), t: playingId(), d: cfg.dev, s: Date.now(), ms: 0, c: 0, k: 0 }; S.saved = false; S.savedMs = 0; }
  S.lastT = au.currentTime; nowPlaying();
});
au.addEventListener('pause', () => nowPlaying());
au.addEventListener('loadedmetadata', () => { posState(); const t = S.tracks.get(playingId()); if (t && !t.dur && isFinite(au.duration)) { t.dur = au.duration; DB.put('tracks', t); } });
function posState() { try { if (au.duration) navigator.mediaSession.setPositionState({ duration: au.duration, position: Math.min(au.currentTime, au.duration), playbackRate: 1 }); } catch {} }
for (const [a, f] of [['play', () => au.play()], ['pause', () => au.pause()], ['previoustrack', prev], ['nexttrack', next], ['seekto', d => seek(d.seekTime)], ['seekbackward', () => seek(au.currentTime - 10)], ['seekforward', () => seek(au.currentTime + 10)]])
  try { navigator.mediaSession.setActionHandler(a, f); } catch {}
addEventListener('pagehide', persist);
document.addEventListener('visibilitychange', () => { if (document.hidden) persist(); });

function setTint(a) {
  const c = a?.tint || '#2E5BFF', r = document.documentElement.style;
  r.setProperty('--tint', c); r.setProperty('--on-tint', onTint(c));
}
async function nowPlaying(changed) {
  const t = S.tracks.get(playingId()), a = t && albumOf(t.id), mini = $('#mini');
  if (!t) return;
  const icon = au.paused ? 'play' : 'pause', lbl = au.paused ? 'Play' : 'Pause';
  for (const b of $$('.pp')) { b.innerHTML = ico(icon); b.setAttribute('aria-label', lbl); }
  if (changed) {
    setTint(a);
    $('.mcv', mini).innerHTML = cover(a, 320); hydrate(mini);
    $('.mt b', mini).textContent = t.title; $('.mt span', mini).textContent = t.artist;
    if (mini.hidden) { mini.hidden = false; anim(mini, reduce.matches ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 0, transform: 'translateY(100%)' }, { opacity: 1, transform: 'none' }], { fill: 'none' }); }
    else anim($('.mt', mini), [{ opacity: 0, transform: 'translateX(10px)' }, { opacity: 1, transform: 'none' }], { duration: FAST, fill: 'none' });
    drawPlayer();
    markPlaying();
    if ('mediaSession' in navigator) {
      const art = a?.cover ? await url(a.id + '-800.jpg') : '';
      navigator.mediaSession.metadata = new MediaMetadata({ title: t.title, artist: t.artist, album: a?.name || '', artwork: art ? [{ src: art, sizes: '800x800', type: 'image/jpeg' }] : [] });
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
  $('.pcv', p).innerHTML = cover(a, 800); hydrate(p);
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
  fade([$('.pinfo', p), $('.scrub', p), $('.pctl', p), $('.grab', p)], true, 24);
}
async function closePlayer() {
  const p = $('#player'), to = $('#mini .mcv').getBoundingClientRect();
  await done([anim($('.bg', p), [{ opacity: 1 }, { opacity: 0 }]), flip($('.pcv', p), to, true), ...fade([$('.pinfo', p), $('.scrub', p), $('.pctl', p), $('.grab', p)], false, 24)]);
  p.hidden = true;
}
const seekEl = $('#seek');
seekEl.addEventListener('input', () => { S.seeking = true; const f = seekEl.value / 1000; seekEl.style.setProperty('--p', f * 100 + '%'); $('#t0').textContent = fmt(f * (au.duration || 0)); });
seekEl.addEventListener('change', () => { seek(seekEl.value / 1000 * (au.duration || 0)); S.seeking = false; });
// swipe down to close the player
let sw = null;
$('#player').addEventListener('pointerdown', e => { if (!e.target.closest('input,button')) sw = { y: e.clientY, t: Date.now() }; });
$('#player').addEventListener('pointerup', e => { if (sw && e.clientY - sw.y > 70 && Date.now() - sw.t < 600) back(); sw = null; });

/* ---------- likes, pins, removal ---------- */
function like(id) {
  const t = S.tracks.get(id); if (!t) return;
  t.liked = t.liked ? 0 : 1; t.likedAt = Date.now(); t.mtime = Date.now(); DB.put('tracks', t);
  for (const b of $$(`[data-like="${id}"]`)) { b.classList.toggle('on', !!t.liked); b.innerHTML = ico(t.liked ? 'heart-on' : 'heart'); b.setAttribute('aria-label', t.liked ? 'Unlike' : 'Like'); pop(b); }
  if (playingId() === id) { drawPlayer(); pop($('#player .hb')); }
  toast(t.liked ? 'Added to Liked songs' : 'Removed from Liked songs');
  if (S.pages.at(-1)?.k === 'liked' && !t.liked) refreshPage();
}
const pop = el => el && anim(el, [{ transform: 'scale(.82)' }, { transform: 'scale(1.12)', offset: .55 }, { transform: 'none' }], { duration: MOVE(), fill: 'none' });
function pin(a) {
  a.pinned = a.pinned ? 0 : Date.now(); a.mtime = Date.now(); DB.put('albums', a);
  toast(a.pinned ? `Pinned “${a.name}” to the corner` : `Unpinned “${a.name}”`);
  if (S.pages.length) { S.dirty = true; refreshPage(); } else renderWall(true);
}
async function removeAlbum(a) {
  a.deleted = 1; a.mtime = Date.now(); await DB.put('albums', a);
  const keep = new Set(liveAlbums().flatMap(x => x.tracks));
  const gone = a.tracks.map(id => S.tracks.get(id)).filter(t => t && !keep.has(t.id) && !t.deleted);
  for (const t of gone) { t.deleted = 1; t.mtime = Date.now(); DB.remove(t.id + '.' + t.ext); }
  await DB.put('tracks', gone);
  for (const n of [a.id + '-320.jpg', a.id + '-800.jpg']) DB.remove(n, 'covers');
  if (gone.some(t => t.id === playingId())) { au.pause(); }
  reindex(); toast(`Removed “${a.name}”`);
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
  if (!was) anim(t, [{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: FAST, fill: 'none' });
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
  const c = document.createElement('canvas'); c.width = c.height = 24;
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
  const best = bins.sort((p, q) => q[0] - p[0])[0];
  const rgb = best[0] > 3 ? best.slice(1).map(v => v / best[0]) : avg.map(v => v / 576);
  out.tint = '#' + rgb.map(v => Math.round(Math.min(255, v)).toString(16).padStart(2, '0')).join('');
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
        const t = { id, title: tg.title, artist: tg.artist, album: tg.album || '', year: tg.year, track: tg.track, file: f.name, dur, ext, size: f.size, added: Date.now(), liked: 0, mtime: Date.now() };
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
  reindex();
  toast(`Mounted ${made} album${made === 1 ? '' : 's'}${bad ? `. ${bad} file${bad === 1 ? '' : 's'} couldn't be read.` : ''}`);
  if (S.pages.length) S.dirty = true; else renderWall(true);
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
      a.cover = 1; a.tint = c.tint;
    } catch (e) { console.error(e); }
  }
  if (!a.cover) a.tint = hsl2hex(hashHue(name), 42, 44);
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
  <section><h2>Sync</h2>
    <p class="st" id="syncst">${cfg.token && cfg.repo ? (S.syncing ? 'Syncing…' : `Last synced ${ago(cfg.synced)}`) : 'Not set up. Sync keeps albums, likes and listening history the same on all your devices.'}</p>
    ${cfg.token && cfg.repo ? `<button class="btn pri" data-act="sync">${ico('sync')}Sync now</button>` : ''}
  </section>
  <section><h2>Keyring</h2>
    <p class="st">One file with everything another device needs to sync, locked with a password.</p>
    <div class="acts">${cfg.token && cfg.repo ? `<button class="btn" data-act="kexport">Export keyring</button>` : ''}<button class="btn" data-act="kimport">Import keyring</button></div>
    <div id="kform"></div>
  </section>
  <section><h2>GitHub repository</h2>
    <p class="st">Create an empty private repository and a <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener">fine-grained token</a> with access to only that repository and the permission Contents: read and write.</p>
    <label class="fld"><span>Repository</span><input id="f-repo" placeholder="you/mount-data" value="${esc(cfg.repo || '')}" autocapitalize="off" spellcheck="false"></label>
    <label class="fld"><span>Token</span><input id="f-token" type="password" placeholder="github_pat_…" value="${esc(cfg.token || '')}" autocomplete="off"></label>
    <button class="btn" data-act="savegh">Save</button>
  </section>
  <section><h2>This device</h2>
    <label class="fld"><span>Name</span><input id="f-host" value="${esc(cfg.host)}" maxlength="24"></label>
    <div class="seg" role="radiogroup" aria-label="Appearance">${['system', 'light', 'dark'].map(t => `<button role="radio" aria-checked="${cfg.theme === t}" data-theme-set="${t}">${t[0].toUpperCase() + t.slice(1)}</button>`).join('')}</div>
  </section>
  <section><h2>Library</h2>
    <p class="st">${size} album${size === 1 ? '' : 's'}, ${songs} song${songs === 1 ? '' : 's'} on this device<span id="dfu"></span></p>
    <div class="acts"><button class="btn" data-act="mount">${ico('folder')}Mount a folder</button></div>
  </section>
  ${years.length ? `<section><h2>uptime</h2><p class="st">Your year in music, from every device.</p><div class="acts">${years.map(y => `<button class="btn" data-up="${y}">${y}</button>`).join('')}</div></section>` : ''}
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
  await done([anim($('.shade', sh), [{ opacity: 1 }, { opacity: 0 }]), anim(p, reduce.matches ? [{ opacity: 1 }, { opacity: 0 }] : [{ transform: 'none' }, { transform: 'translateY(100%)' }])]);
  sh.hidden = true;
}
function setHost(n) { cfg.host = n.slice(0, 24); save(); S.devs[cfg.dev] = { name: cfg.host, mtime: Date.now() }; DB.kvset('devs', S.devs); }
function applyTheme() {
  document.documentElement.dataset.theme = cfg.theme;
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
$('#pickk').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (f) keyForm('import', await f.text()); };

/* ---------- sync ---------- */
async function runSync() {
  if (!cfg.token || !cfg.repo) { toast('Set up sync in Settings first.'); return openSheet(); }
  if (S.syncing) return;
  S.syncing = true; persist();
  const st = () => $('#syncst');
  const say = (s, f) => { toast(s, 1, f); if (st()) st().textContent = s; };
  try {
    const r = await Sync.run(say);
    reindex();
    for (const a of liveAlbums()) if (a.cover) await url(a.id + '-320.jpg');
    toast(r.down || r.up ? `In sync. ${r.down} song${r.down === 1 ? '' : 's'} downloaded, ${r.up} uploaded.` : 'In sync');
    if (r.changed) { if (S.pages.length) { S.dirty = true; refreshPage(); } else renderWall(true); }
    navigator.serviceWorker?.getRegistration().then(g => g?.update()).catch(() => {});
  } catch (e) { toast(e.message, 0); }
  S.syncing = false;
  if (st()) st().textContent = `Last synced ${ago(cfg.synced)}`;
}

/* ---------- events ---------- */
const ACT = {
  back, mount: () => $('#pickd').click(), settings: openSheet, sync: runSync, liked: () => { if (S.pages.at(-1)?.k !== 'liked') openPage({ k: 'liked' }); },
  player: openPlayer, toggle, prev, next, likecur: () => like(playingId()), uptime: () => Uptime.open(new Date().getFullYear()),
  playall: () => { if (S.list.length) playList(S.list, 0, S.pages.at(-1)); },
  pin: () => { const a = S.albums.get(S.pages.at(-1)?.id); if (a) pin(a); },
  amenu: e => { const a = S.albums.get(S.pages.at(-1)?.id), r = e.target.closest('button').getBoundingClientRect(); if (a) openMenu(a, r.right, r.top - 6); },
  savegh: () => {
    cfg.repo = $('#f-repo').value.trim().replace(/^https:\/\/github\.com\/|\.git$|\/$/g, ''); cfg.token = $('#f-token').value.trim(); save();
    $('.panel').innerHTML = sheetHTML(); toast(cfg.repo && cfg.token ? 'Saved. Tap Sync now to start.' : 'Saved');
  },
  kexport: () => keyForm('export'), kimport: () => $('#pickk').click(), kdoexport: kExport, kdoimport: kImport,
};
document.addEventListener('click', e => {
  const like_ = e.target.closest('[data-like]');
  if (like_) { e.stopPropagation(); return like(like_.dataset.like); }
  const act = e.target.closest('[data-act]');
  if (act) return ACT[act.dataset.act]?.(e);
  const th = e.target.closest('[data-theme-set]');
  if (th) { cfg.theme = th.dataset.themeSet; save(); return applyTheme(); }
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
  renderWall();
  new ResizeObserver(() => document.documentElement.style.setProperty('--dock-h', $('#dock').offsetHeight + 'px')).observe($('#dock'));
  au.volume = cfg.vol;
  const tiles = $$('#wall .tile').slice(0, 24);
  if (!reduce.matches && !sessionStorage.getItem('mount:in')) {
    sessionStorage.setItem('mount:in', 1);
    tiles.forEach((t, i) => anim(t, [{ opacity: 0, transform: 'translate(10px,14px) scale(.96)' }, { opacity: 1, transform: 'none' }], { delay: Math.min(i * 10, 200), duration: 240, fill: 'backwards' }));
  }
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
})();
