'use strict';
const NAME = 'tuxtape', VER = '1.0.0';
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
const pad = (s, n) => String(s).padStart(n);
const num = n => Math.round(n).toLocaleString('en');
const fmt = s => { s = Math.max(0, Math.round(s || 0)); const h = s / 3600 | 0, m = (s % 3600) / 60 | 0, x = String(s % 60).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${x}` : `${m}:${x}`; };
const hm = ms => { const m = Math.round(ms / 60000); return m >= 60 ? `${m / 60 | 0}h ${String(m % 60).padStart(2, '0')}m` : `${m}m`; };
const bar = (f, n) => { const k = Math.round(Math.min(1, f) * n); return '[' + '#'.repeat(k) + '.'.repeat(n - k) + ']'; };
const cmp = (a, b) => (a || '').localeCompare(b || '', undefined, { sensitivity: 'base', numeric: true });
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };
const ua = navigator.userAgent;

const cfg = Object.assign({ theme: 'tty', vol: 1, shuf: 0, rpt: 'off', user: 'user', scan: 1 }, JSON.parse(localStorage.getItem(NAME) || '{}'));
cfg.dev ||= Math.random().toString(36).slice(2, 10);
cfg.host ||= /Android/.test(ua) ? 'android' : /iPhone|iPad/.test(ua) ? 'iphone' : /Mac/.test(ua) ? 'mac' : /Win/.test(ua) ? 'windows' : 'linux';
const save = () => localStorage.setItem(NAME, JSON.stringify(cfg));
save();

const S = { tracks: new Map(), lists: new Map(), plays: [], pids: new Map(), devs: {}, view: 'lib', cwd: null, sort: '', filter: '',
  cur: 0, pos: {}, rows: [], base: [], queue: [], qi: -1, play: null, text: '' };
const au = $('#au');
const THEMES = ['tty', 'phosphor', 'amber', 'gruvbox', 'nord', 'paper'];
const TUX = Wrapped.TUX.join('\n');

/* ---------- stats helpers ---------- */
const counted = p => p.c || p.ms >= 30000;
let CNT = null;
const invalidate = () => { CNT = null; };
function counts() {
  if (CNT) return CNT;
  CNT = new Map();
  for (const p of S.plays) { const c = CNT.get(p.t) || { n: 0, ms: 0 }; c.ms += p.ms; c.n += counted(p) ? 1 : 0; CNT.set(p.t, c); }
  return CNT;
}
const live = () => [...S.tracks.values()].filter(t => !t.deleted);
const listBy = n => [...S.lists.values()].find(l => !l.deleted && l.name.toLowerCase() === String(n).toLowerCase().replace(/^~?\/?(lists\/)?|\/$/g, ''));

/* ---------- views ---------- */
function path() {
  if (S.view === 'lists') return '~/lists';
  if (S.view === 'lib' && S.cwd) return '~/lists/' + (S.lists.get(S.cwd)?.name || '');
  return '~';
}
const prompt = () => `<span class="ps"><b class="acc">${esc(cfg.user)}@${esc(cfg.host)}</b>:<b class="path">${esc(path())}</b>$</span>`;

function visible() {
  let ts;
  if (S.cwd) ts = (S.lists.get(S.cwd)?.tracks || []).map(id => S.tracks.get(id)).filter(t => t && !t.deleted);
  else {
    ts = live(); const c = counts();
    ts.sort(S.sort === 't' ? (a, b) => b.added - a.added : S.sort === 'p' ? (a, b) => (c.get(b.id)?.ms || 0) - (c.get(a.id)?.ms || 0)
      : (a, b) => cmp(a.artist, b.artist) || cmp(a.album, b.album) || (a.track || 0) - (b.track || 0) || cmp(a.title, b.title));
  }
  if (S.filter) {
    const q = S.filter.toLowerCase().split(/\s+/).filter(Boolean);
    ts = ts.filter(t => { const h = `${t.artist} ${t.title} ${t.album} ${t.year}`.toLowerCase(); return q.every(w => h.includes(w)); });
  }
  return ts.map(t => t.id);
}
const playingId = () => S.qi >= 0 ? S.queue[S.qi] : null;
function row(t, i, c) {
  const on = playingId() === t.id;
  return `<div class="r${i === S.cur ? ' sel' : ''}${on ? ' on' : ''}" data-i="${i}"><span class="m">${on ? (au.paused ? '‖' : '▶') : ''}</span>` +
    `<span class="p">${t.liked ? '-rwxr-xr-x' : '-rw-r--r--'}</span><span class="n">${c?.n || 0}</span><span class="d">${fmt(t.dur)}</span>` +
    `<span class="t">${esc(t.artist)} <i>—</i> <b>${esc(t.title)}</b>${t.liked ? '<b class="acc">*</b>' : ''}</span>` +
    `<span class="a">${esc(t.album)}</span><span class="x" data-x="${i}">⋮</span></div>`;
}
function libView() {
  const ids = S.rows = visible();
  const hd = `<div class="hd">${prompt()} ls -l${S.sort ? ' -' + S.sort : ''}${S.filter ? ` | grep -i "${esc(S.filter)}"` : ''}</div>`;
  if (!S.cwd && !live().length) return hd + `<div class="welcome"><p class="dim">ls: ~/music is empty.</p><pre class="acc">${esc(TUX)}</pre>
    <p><a class="btn" data-cmd="add">[ + add files ]</a> <a class="btn" data-cmd="add -d">[ + add folder ]</a></p>
    <p class="dim">or drop music anywhere. <span class="acc">sync</span> pulls your library from GitHub, <span class="acc">help</span> shows the manual.</p></div>`;
  if (!ids.length) return hd + `<div class="dim">${S.filter ? 'grep: no match' : 'total 0 — copy tracks here with the ⋮ menu or: cp ' + esc(S.lists.get(S.cwd)?.name)}</div>`;
  S.cur = Math.min(S.cur, ids.length - 1);
  const c = counts(), dur = ids.reduce((a, id) => a + (S.tracks.get(id).dur || 0), 0);
  return hd + `<div class="dim tot">total ${ids.length} · ${hm(dur * 1000)}</div>` + ids.map((id, i) => row(S.tracks.get(id), i, c.get(id))).join('');
}
function listsView() {
  const ls = S.rows = [...S.lists.values()].filter(l => !l.deleted).sort((a, b) => cmp(a.name, b.name)).map(l => l.id);
  const hd = `<div class="hd">${prompt()} ls -l</div>`;
  if (!ls.length) return hd + `<div class="dim">total 0 — playlists are directories: mkdir &lt;name&gt;</div>`;
  S.cur = Math.min(S.cur, ls.length - 1);
  return hd + ls.map((id, i) => {
    const l = S.lists.get(id), ts = l.tracks.filter(x => S.tracks.get(x) && !S.tracks.get(x).deleted);
    return `<div class="r${i === S.cur ? ' sel' : ''}" data-i="${i}"><span class="m"></span><span class="p">drwxr-xr-x</span><span class="n">${ts.length}</span>` +
      `<span class="d">${hm(ts.reduce((a, x) => a + S.tracks.get(x).dur * 1000, 0))}</span><span class="t"><b class="path">${esc(l.name)}/</b></span></div>`;
  }).join('');
}
function meter(lbl, ms, span) {
  const n = 18, f = Math.min(1, ms / span), k = Math.round(f * n);
  return `<span class="acc">${lbl}</span>[<span class="acc">${'|'.repeat(k)}</span>${' '.repeat(n - k)}${pad((f * 100).toFixed(1), 5)}%] ${pad(hm(ms), 8)}`;
}
function topView() {
  const now = new Date(), d0 = +new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const w0 = d0 - ((now.getDay() + 6) % 7) * 864e5, m0 = +new Date(now.getFullYear(), now.getMonth(), 1), y0 = +new Date(now.getFullYear(), 0, 1);
  const sum = a => S.plays.reduce((s, p) => p.s >= a ? s + p.ms : s, 0);
  const st = Wrapped.stats(now.getFullYear()), all = S.plays.reduce((s, p) => s + p.ms, 0);
  let h = `<div class="hd">${prompt()} top</div><pre class="htop">` +
    `${meter('  day ', sum(d0), 864e5)}   ${meter('week ', sum(w0), 7 * 864e5)}\n` +
    `${meter('month ', sum(m0), now - m0 + 1)}   ${meter('year ', sum(y0), now - y0 + 1)}\n` +
    `  Tasks: <b>${num(live().length)}</b> tracks, <b>${new Set(live().map(t => t.artist)).size}</b> artists, <b>${[...S.lists.values()].filter(l => !l.deleted).length}</b> lists` +
    `   Uptime: <b>${hm(all)}</b> listened all time\n</pre>`;
  if (!st) return h + `<div class="dim">no plays in ${now.getFullYear()} yet</div>`;
  const tb = (rows, lbl, f) => `<div class="th"><span>  PID</span><span>PLAYS</span><span>  TIME+</span><span>${lbl} (${st.Y})</span></div>` +
    rows.map((r, i) => `<div class="tr"><span>${pad(i + 1, 5)}</span><span>${pad(r.n, 5)}</span><span>${pad(hm(r.ms), 7)}</span><span>${f(r)}</span></div>`).join('');
  return h + tb(st.top, 'SONG', r => { const t = S.tracks.get(r.k); return `${esc(t.artist)} — <b>${esc(t.title)}</b>`; }) +
    '<br>' + tb(st.art, 'ARTIST', r => `<b>${esc(r.k)}</b>`);
}
function histView() {
  const ps = S.plays.filter(p => S.tracks.has(p.t)).sort((a, b) => b.s - a.s).slice(0, 300);
  S.rows = ps.map(p => p.t);
  let h = `<div class="hd">${prompt()} journalctl -r -u ${NAME}</div>`, day = '';
  if (!ps.length) return h + '<div class="dim">-- No entries --</div>';
  S.cur = Math.min(S.cur, ps.length - 1);
  ps.forEach((p, i) => {
    const d = new Date(p.s), dd = d.toDateString();
    if (dd !== day) { h += `<div class="dim day">-- ${dd} --</div>`; day = dd; }
    const t = S.tracks.get(p.t);
    h += `<div class="r h${i === S.cur ? ' sel' : ''}" data-i="${i}"><span class="d">${d.toTimeString().slice(0, 5)}</span><span class="n">${fmt(p.ms / 1000)}</span>` +
      `<span class="t">${esc(t.artist)} <i>—</i> <b>${esc(t.title)}</b>${p.k ? ' <span class="err">[skip]</span>' : ''}</span><span class="a">${esc(S.devs[p.d]?.name || p.d)}</span></div>`;
  });
  return h;
}
const ART = new Map();
function art(t) {
  if (!t.cover) return TUX;
  if (ART.has(t.id)) return ART.get(t.id);
  const img = new Image();
  img.onload = () => {
    const W = 40, H = 20, c = document.createElement('canvas'); c.width = W; c.height = H;
    const x = c.getContext('2d'); x.drawImage(img, 0, 0, W, H);
    const d = x.getImageData(0, 0, W, H).data, L = [];
    for (let k = 0; k < d.length; k += 4) L.push(0.2126 * d[k] + 0.7152 * d[k + 1] + 0.0722 * d[k + 2]);
    const lo = Math.min(...L), hi = Math.max(...L) - lo || 1, R = ' .:-=+*#%@';
    let s = '';
    L.forEach((v, i) => { s += R[Math.min(9, (v - lo) / hi * 10 | 0)] + (i % W === W - 1 ? '\n' : ''); });
    ART.set(t.id, s);
    const el = $('.art'); if (el && S.view === 'np' && playingId() === t.id) el.textContent = s;
  };
  img.src = t.cover;
  return TUX;
}
function npView() {
  const t = S.tracks.get(playingId());
  if (!t) return `<div class="hd">${prompt()} mpc status</div><div class="dim">nothing playing. ls, then pick a track.</div>`;
  return `<div class="np"><pre class="art acc">${esc(art(t))}</pre><div class="meta">` +
    `<div class="tt">${esc(t.title)}</div><div>${esc(t.artist)}</div><div class="dim">${esc(t.album)} ${esc(t.year)}</div>` +
    `<div class="seek big" id="bigbar"></div><div class="dim" id="bigtime"></div>` +
    `<div class="ctl2"><a data-a="prev">[ |&lt; ]</a><a data-a="toggle" id="bigplay">[ ${au.paused ? '&gt;' : '||'} ]</a><a data-a="next">[ &gt;| ]</a></div>` +
    `<div class="ctl2 sm"><a data-a="like">[${t.liked ? '*' : ' '}] like</a><a data-a="shuf">[${cfg.shuf ? 'x' : ' '}] shuf</a><a data-a="rpt">rpt:${cfg.rpt}</a><a data-a="menu">⋮ more</a></div></div></div>`;
}
const MAN = () => `<div class="hd">${prompt()} man ${NAME}</div><pre class="man">${esc(NAME.toUpperCase())}(1)                 User Commands                 ${esc(NAME.toUpperCase())}(1)

<b>NAME</b>
       ${NAME} - minimal local music player that counts what you hear

<b>BROWSE</b>
       <b>ls</b> [-t|-p]       library (by name, -t newest, -p most played)
       <b>find</b> words       filter the current list   (also: /)
       <b>cd</b> lists|name|~  playlists are directories
       <b>top</b>  <b>history</b>     what you listened to
       <b>wrapped</b> [year] [-f]   your year, from Dec 1   (<b>neofetch</b>: summary)

<b>PLAY</b>
       <b>play</b> [words]     play matches, or pause/resume
       <b>next</b>  <b>prev</b>  <b>shuf</b>  <b>rpt</b> [off|all|one]  <b>vol</b> [0-100|+10|-10]
       <b>like</b>             mark the playing track (shown as -rwx and *)

<b>FILES</b>
       <b>add</b> [-d]         import files (-d: a whole folder), or drop them
       <b>mkdir</b> name  <b>rmdir</b> name  <b>mv</b> old new   playlists
       <b>cp</b> name          copy the selected track into a playlist
       <b>rm</b>               remove selected track from the playlist;
                        in ~ it asks for <b>rm -f</b>, which deletes everywhere

<b>SYNC</b>
       The app only goes online when you run <b>sync</b>. Everything (audio,
       likes, playlists, plays) goes to a private GitHub repo:
         1. create an empty private repo, e.g. you/${NAME}-data
         2. github.com/settings/personal-access-tokens/new
            repository access: only that repo; Contents: read and write
         3. <b>export GH_REPO=you/${NAME}-data</b>
            <b>export GH_TOKEN=github_pat_...</b>
         4. <b>sync</b> (same on every device; files over 100 MB stay local)
       <b>env</b>  <b>unset</b> GH_TOKEN  <b>df</b>  <b>hostname</b> [name]  <b>su</b> [name]

<b>LOOK</b>
       <b>theme</b> [${THEMES.join('|')}]   <b>scan</b> on|off   <b>clear</b>  <b>uname</b>

<b>KEYS</b>
       j k ↑ ↓ move    enter play    space pause    n p next/prev
       h l seek ±10s   + - volume    L like         s shuf   r rpt
       / search        : command     m menu         0-4 tabs   o now playing
       g G top/bottom  esc back      tab completes

${NAME} ${VER}                         ${new Date().getFullYear()}</pre>`;

function render() {
  closeMenu();
  const v = $('#view');
  v.innerHTML = S.view === 'lib' ? libView() : S.view === 'lists' ? listsView() : S.view === 'top' ? topView() : S.view === 'hist' ? histView()
    : S.view === 'np' ? npView() : S.view === 'wrapped' ? Wrapped.html() : S.view === 'man' ? MAN() : S.text;
  v.className = S.view;
  $('#ps').innerHTML = prompt();
  tabs(); tick();
  $('.r.sel')?.scrollIntoView({ block: 'nearest' });
  if (S.view === 'wrapped') document.querySelectorAll('.wr .ln').forEach((e, i) => { e.style.animationDelay = i * 55 + 'ms'; });
}
function go(view, keepCur) {
  S.pos[S.view + S.cwd] = S.cur;
  S.view = view;
  if (!keepCur) S.cur = S.pos[view + S.cwd] || 0;
  if (view !== 'wrapped') $('#view').scrollTop = 0;
  render();
}
function select(i) {
  const rs = document.querySelectorAll('#view .r'); if (!rs.length) return;
  i = Math.max(0, Math.min(rs.length - 1, i));
  rs[S.cur]?.classList.remove('sel'); rs[i].classList.add('sel'); S.cur = i;
  rs[i].scrollIntoView({ block: 'nearest' });
}
function text(h) { S.text = h; go('text'); }
function out(line, replace) {
  if (S.view !== 'text') text('');
  const v = $('#view');
  if (replace && v.lastChild) v.lastChild.textContent = line; else v.insertAdjacentHTML('beforeend', `<div>${esc(line)}</div>`);
  S.text = v.innerHTML; v.scrollTop = v.scrollHeight;
}

/* ---------- tmux bar + status ---------- */
const TABS = [['~', 'lib'], ['lists', 'lists'], ['top', 'top'], ['hist', 'hist'], ['wrapped', 'wrapped']];
const clock = () => { const d = new Date(); return `${d.toTimeString().slice(0, 5)} ${pad(d.getDate(), 2)}-${d.toLocaleString('en', { month: 'short' })}`; };
function tabs() {
  $('#tabs').innerHTML = `<span class="sess">[${NAME}]</span>` + TABS.map(([n, v], i) => {
    const on = v === 'lists' ? S.view === 'lists' || (S.view === 'lib' && S.cwd) : v === 'lib' ? S.view === 'lib' && !S.cwd : S.view === v;
    return `<a data-tab="${i}" class="${on ? 'on' : ''}">${i}:${n}${on ? '*' : ''}</a>`;
  }).join('') + `<span class="sp"></span><a data-cmd="add">+add</a><a data-cmd="sync">sync</a><a data-cmd="help">?</a><span class="clk">"${esc(cfg.host)}" ${clock()}</span>`;
}
function status() {
  const t = S.tracks.get(playingId());
  $('#now').innerHTML = t ? `${esc(t.artist)} — <b>${esc(t.title)}</b>` : '<span class="dim">■ stopped</span>';
  $('#tog').innerHTML = au.paused ? '&gt;' : '||';
  if ($('#bigplay')) $('#bigplay').innerHTML = `[ ${au.paused ? '&gt;' : '||'} ]`;
  $('#flags').textContent = `vol ${Math.round(cfg.vol * 100)}%${cfg.shuf ? ' shuf' : ''}${cfg.rpt !== 'off' ? ' rpt:' + cfg.rpt : ''}`;
  const m = $('.r.on .m'); if (m) m.textContent = au.paused ? '‖' : '▶';
  tick();
}
let CW = 8;
function seekbar(el) {
  if (!el) return;
  const n = Math.max(4, Math.floor(el.clientWidth / CW) - 2), d = au.duration || 0, f = d ? Math.min(n, Math.round(au.currentTime / d * n)) : 0;
  el.innerHTML = `[<b class="acc">${'='.repeat(Math.max(0, f - 1))}${f ? '&gt;' : ''}</b><span class="dim">${'-'.repeat(n - f)}</span>]`;
}
function tick() {
  const t = S.tracks.get(playingId()), tm = t ? `${fmt(au.currentTime)}/${fmt(au.duration || t.dur)}` : '-:--/-:--';
  $('#time').textContent = tm;
  seekbar($('#bar')); seekbar($('#bigbar'));
  if ($('#bigtime')) $('#bigtime').textContent = tm;
}
let MSGT;
function msg(s, keep) { $('#msg').innerHTML = s ? esc(s) : ''; clearTimeout(MSGT); if (s && !keep) MSGT = setTimeout(() => { $('#msg').textContent = ''; }, 7000); }

/* ---------- player ---------- */
let TOK = 0;
async function start(i) {
  finish(false);
  const tok = ++TOK, id = S.queue[i], t = S.tracks.get(id);
  if (!t) return;
  S.qi = i;
  let f;
  try { f = await DB.file(t.id + '.' + t.ext); } catch { msg(`play: ${t.title}: No such file — sync to download it`); return; }
  if (tok !== TOK) return;
  if (S.url) URL.revokeObjectURL(S.url);
  au.src = S.url = URL.createObjectURL(f);
  au.play().catch(e => msg('play: ' + e.message));
  S.play = { id: cfg.dev + '-' + Date.now().toString(36), t: id, d: cfg.dev, s: Date.now(), ms: 0, c: 0, k: 0 };
  S.last = 0; S.saved = false; S.savedMs = 0;
  media(t);
  if (S.view === 'lib' || S.view === 'np') render(); else status();
}
function persist() {
  const p = S.play; if (!p || p.ms < 1000) return;
  if (!S.saved) { S.plays.push(p); S.pids.set(p.id, p); S.saved = true; }
  invalidate();
  DB.put('plays', { ...p, ms: Math.round(p.ms) });
}
function finish(done) {
  const p = S.play; if (!p) return;
  const t = S.tracks.get(p.t);
  p.c = done ? 1 : 0;
  p.k = !done && p.ms < 30000 && (t?.dur || 0) > 31 ? 1 : 0;
  if (done || p.ms >= 1000) { p.ms = Math.max(p.ms, 1000); persist(); }
  S.play = null;
}
function playFrom(ids, i) {
  if (!ids.length) return;
  S.base = ids.slice();
  if (cfg.shuf) { S.queue = [ids[i], ...shuffle(ids.filter((_, k) => k !== i))]; start(0); }
  else { S.queue = ids.slice(); start(i); }
}
function advance(dir, user) {
  if (!S.queue.length) return;
  if (!user && cfg.rpt === 'one') return start(S.qi);
  let i = S.qi + dir;
  if (i >= S.queue.length) { if (cfg.rpt === 'all' || user) i = 0; else { finish(true); S.qi = -1; status(); render(); return; } }
  if (i < 0) i = S.queue.length - 1;
  start(i);
}
function toggle() {
  if (playingId() && au.src) au.paused ? au.play() : au.pause();
  else if (S.view === 'lib' && S.rows.length) playFrom(S.rows, S.cur);
  else if (live().length) { S.cwd = null; playFrom(visible(), 0); }
}
function prev() { if (au.currentTime > 3) au.currentTime = 0; else advance(-1, true); }
function seek(s) { if (au.duration) au.currentTime = Math.max(0, Math.min(au.duration - 0.5, s)); }
function setShuf(v) {
  cfg.shuf = v; save();
  const id = playingId();
  if (id && S.base.length) {
    if (v) { S.queue = [id, ...shuffle(S.base.filter(x => x !== id))]; S.qi = 0; }
    else { S.queue = S.base.slice(); S.qi = Math.max(0, S.queue.indexOf(id)); }
  }
  status(); if (S.view === 'np') render();
}
function vol(v) { cfg.vol = Math.max(0, Math.min(1, v)); au.volume = cfg.vol; save(); status(); }
function media(t) {
  if (!('mediaSession' in navigator)) return;
  navigator.mediaSession.metadata = new MediaMetadata({ title: t.title, artist: t.artist, album: t.album || '', artwork: t.cover ? [{ src: t.cover, sizes: '160x160', type: 'image/jpeg' }] : [] });
}
au.addEventListener('timeupdate', () => {
  const p = S.play;
  if (p) {
    const c = au.currentTime, d = c - S.last; S.last = c;
    if (!au.paused && !au.seeking && d > 0 && d < 15) { p.ms += d * 1000; if (p.ms - (S.savedMs || 0) > 5000) { S.savedMs = p.ms; persist(); } }
  }
  tick();
});
au.addEventListener('seeked', () => { S.last = au.currentTime; posState(); });
au.addEventListener('ended', () => { finish(true); advance(1); });
au.addEventListener('play', () => { if (!S.play && playingId()) { S.play = { id: cfg.dev + '-' + Date.now().toString(36), t: playingId(), d: cfg.dev, s: Date.now(), ms: 0, c: 0, k: 0 }; S.saved = false; } S.last = au.currentTime; status(); });
au.addEventListener('pause', status);
au.addEventListener('loadedmetadata', () => {
  posState();
  const t = S.tracks.get(playingId());
  if (t && isFinite(au.duration) && Math.abs((t.dur || 0) - au.duration) > 1 && !t.dur) { t.dur = au.duration; DB.put('tracks', t); }
});
function posState() { try { if (au.duration) navigator.mediaSession.setPositionState({ duration: au.duration, position: Math.min(au.currentTime, au.duration), playbackRate: 1 }); } catch {} }
for (const [a, f] of [['play', () => au.play()], ['pause', () => au.pause()], ['previoustrack', prev], ['nexttrack', () => advance(1, true)],
  ['seekto', d => seek(d.seekTime)], ['seekbackward', () => seek(au.currentTime - 10)], ['seekforward', () => seek(au.currentTime + 10)]])
  try { navigator.mediaSession.setActionHandler(a, f); } catch {}
addEventListener('pagehide', () => persist());
document.addEventListener('visibilitychange', () => { if (document.hidden) persist(); });

/* ---------- import ---------- */
const AUDIO = /\.(mp3|flac|ogg|oga|opus|m4a|mp4|aac|wav|webm|weba)$/i;
const duration = f => new Promise(ok => {
  const a = new Audio(), u = URL.createObjectURL(f);
  let fin = 0; const end = v => { if (fin++) return; URL.revokeObjectURL(u); a.removeAttribute('src'); ok(v); };
  a.preload = 'metadata'; a.onloadedmetadata = () => end(isFinite(a.duration) ? a.duration : 0); a.onerror = () => end(null);
  setTimeout(() => end(null), 10000); a.src = u;
});
async function cover(pic) {
  if (!pic || !pic.data?.length) return '';
  try {
    const b = await createImageBitmap(new Blob([pic.data], { type: pic.mime })), c = document.createElement('canvas'), s = Math.min(b.width, b.height);
    c.width = c.height = 160;
    c.getContext('2d').drawImage(b, (b.width - s) / 2, (b.height - s) / 2, s, s, 0, 0, 160, 160);
    return c.toDataURL('image/jpeg', 0.8);
  } catch { return ''; }
}
async function importFiles(files) {
  files = [...files].filter(f => AUDIO.test(f.name) || /^audio\//.test(f.type));
  if (!files.length) return msg('add: no audio files there');
  navigator.storage.persist?.();
  let n = 0, skip = 0, bad = 0;
  for (const [k, f] of files.entries()) {
    msg(`add: ${bar(k / files.length, 20)} ${k}/${files.length} ${f.name}`, 1);
    try {
      const buf = await f.arrayBuffer(), id = hex(await crypto.subtle.digest('SHA-256', buf)).slice(0, 32);
      if (S.tracks.get(id) && !S.tracks.get(id).deleted) { skip++; continue; }
      const dur = await duration(f);
      if (dur === null) { bad++; continue; }
      const tg = Tags.read(buf, f.name), ext = (f.name.match(/\.([a-z0-9]{2,5})$/i)?.[1] || f.type.split('/')[1] || 'mp3').toLowerCase();
      await DB.write(id + '.' + ext, f);
      const t = { id, title: tg.title, artist: tg.artist, album: tg.album || '', year: tg.year, track: tg.track, dur, ext, size: f.size,
        added: Date.now(), liked: 0, mtime: Date.now(), cover: await cover(tg.pic) };
      S.tracks.set(id, t); await DB.put('tracks', t); n++;
    } catch (e) { console.error(e); bad++; }
  }
  msg(`add: ${n} added${skip ? `, ${skip} already there` : ''}${bad ? `, ${bad} unreadable` : ''}`);
  if (S.view === 'lib') render(); else { S.cwd = null; go('lib'); }
}
const pick = (dir) => $(dir ? '#pickd' : '#pick').click();
$('#pick').onchange = $('#pickd').onchange = e => { importFiles(e.target.files); e.target.value = ''; };
addEventListener('dragover', e => { e.preventDefault(); document.body.classList.add('drop'); });
addEventListener('dragleave', e => { if (!e.relatedTarget) document.body.classList.remove('drop'); });
addEventListener('drop', async e => {
  e.preventDefault(); document.body.classList.remove('drop');
  const files = [], walk = async en => {
    if (en.isFile) files.push(await new Promise(ok => en.file(ok, () => ok(null))));
    else if (en.isDirectory) { const r = en.createReader(); let b; while ((b = await new Promise(ok => r.readEntries(ok, () => ok([])))).length) for (const x of b) await walk(x); }
  };
  const ens = [...e.dataTransfer.items].map(i => i.webkitGetAsEntry?.()).filter(Boolean);
  if (ens.length) for (const en of ens) await walk(en); else files.push(...e.dataTransfer.files);
  importFiles(files.filter(Boolean));
});

/* ---------- library edits ---------- */
const touch = t => { t.mtime = Date.now(); DB.put('tracks', t); };
function like(t) { if (!t) return msg('like: nothing selected'); t.liked = t.liked ? 0 : 1; touch(t); msg(`chmod ${t.liked ? '+x' : '-x'} '${t.title}'`); render(); }
function delTrack(t) {
  t.deleted = 1; t.cover = ''; touch(t); DB.remove(t.id + '.' + t.ext);
  if (playingId() === t.id) { au.pause(); au.removeAttribute('src'); finish(false); S.qi = -1; }
  msg(`removed '${t.title}'`); render(); status();
}
function saveList(l) { l.mtime = Date.now(); S.lists.set(l.id, l); DB.put('lists', l); }
function mkdir(name) {
  name = String(name || '').trim().replace(/\//g, '-');
  if (!name) { msg('mkdir: missing operand'); return null; }
  if (listBy(name)) { msg(`mkdir: cannot create directory '${name}': File exists`); return null; }
  const l = { id: Math.random().toString(36).slice(2, 10), name, tracks: [], mtime: 0 };
  saveList(l); return l;
}
function cpTo(t, name) {
  if (!t) return msg('cp: no track selected');
  const l = listBy(name) || mkdir(name);
  if (!l) return;
  if (l.tracks.includes(t.id)) return msg(`cp: '${t.title}' is already in ${l.name}/`);
  l.tracks.push(t.id); saveList(l); msg(`'${t.title}' -> ~/lists/${l.name}/`);
  if (S.view === 'lists') render();
}
const selTrack = () => (S.view === 'lib' || S.view === 'hist') && S.rows.length ? S.tracks.get(S.rows[S.cur]) : S.tracks.get(playingId());

/* ---------- ⋮ menu (whiptail style) ---------- */
let MENU = null;
function openMenu(i, anchor) {
  const t = S.tracks.get(S.rows[i]); if (!t) return;
  S.cur = i; select(i);
  const inList = S.view === 'lib' && S.cwd;
  const items = [['play next', () => { if (S.qi < 0) return playFrom([t.id], 0); S.queue.splice(S.qi + 1, 0, t.id); msg(`queued '${t.title}'`); }],
    [t.liked ? 'unlike (chmod -x)' : 'like (chmod +x)', () => like(t)],
    ...[...S.lists.values()].filter(l => !l.deleted && l.id !== S.cwd).sort((a, b) => cmp(a.name, b.name)).map(l => [`cp → ${l.name}/`, () => cpTo(t, l.name)]),
    ['cp → new list…', () => { setTimeout(() => { inp.value = 'cp '; inp.focus(); }); }],
    inList ? ['rm from this list', () => { const l = S.lists.get(S.cwd); l.tracks = l.tracks.filter(x => x !== t.id); saveList(l); render(); }]
      : ['rm (delete everywhere)', 'confirm']];
  closeMenu();
  const m = document.createElement('div');
  m.className = 'menu';
  m.innerHTML = `<div class="mt">${esc(t.title)}</div>` + items.map((x, k) => `<a data-k="${k}"${k ? '' : ' class="on"'}>${esc(x[0])}</a>`).join('');
  document.body.append(m);
  const r = anchor.getBoundingClientRect(), h = m.offsetHeight, w = m.offsetWidth;
  m.style.top = Math.max(4, Math.min(innerHeight - h - 4, r.bottom)) + 'px';
  m.style.left = Math.max(4, Math.min(innerWidth - w - 4, r.right - w)) + 'px';
  MENU = { m, items, k: 0, t };
  m.onclick = e => { const a = e.target.closest('a'); if (a) runMenu(+a.dataset.k); };
}
function runMenu(k) {
  const it = MENU.items[k];
  if (it[1] === 'confirm') { it[1] = () => delTrack(MENU.t); it[0] = `really delete '${MENU.t.title}'? (rm -f)`; MENU.m.querySelector(`[data-k="${k}"]`).textContent = it[0]; MENU.m.querySelector(`[data-k="${k}"]`).classList.add('err'); return; }
  const f = it[1]; closeMenu(); f();
}
function closeMenu() { MENU?.m.remove(); MENU = null; }
function menuKey(e) {
  const as = MENU.m.querySelectorAll('a'), mv = d => { as[MENU.k].classList.remove('on'); MENU.k = (MENU.k + d + as.length) % as.length; as[MENU.k].classList.add('on'); };
  if (e.key === 'j' || e.key === 'ArrowDown') mv(1); else if (e.key === 'k' || e.key === 'ArrowUp') mv(-1);
  else if (e.key === 'Enter' || e.key === ' ') runMenu(MENU.k); else if (e.key === 'Escape' || e.key === 'q' || e.key === 'm') closeMenu(); else return;
  e.preventDefault();
}
addEventListener('pointerdown', e => { if (MENU && !MENU.m.contains(e.target) && !e.target.closest('.x')) closeMenu(); });

/* ---------- commands ---------- */
function setHost(n) { cfg.host = n; save(); S.devs[cfg.dev] = { name: n, mtime: Date.now() }; DB.kvset('devs', S.devs); }
function applyTheme() { document.documentElement.dataset.theme = cfg.theme; document.body.classList.toggle('scan', !!cfg.scan); document.querySelector('meta[name=theme-color]').content = getComputedStyle(document.body).getPropertyValue('--bg').trim(); }
const C = {
  help: () => go('man'), man: () => go('man'),
  ls(a) { S.sort = a.includes('-t') ? 't' : a.includes('-p') ? 'p' : ''; S.filter = ''; go(S.view === 'lists' ? 'lists' : 'lib'); },
  ll: a => C.ls(a),
  cd(a) {
    const p = a.join(' ').trim();
    if (!p || p === '~' || p === '/' || p === '~/') { S.cwd = null; S.filter = ''; return go('lib'); }
    if (p === '..') { if (S.view === 'lib' && S.cwd) { S.cwd = null; return go('lists'); } S.cwd = null; return go('lib'); }
    if (/^(~\/)?lists\/?$/.test(p)) { S.cwd = null; return go('lists'); }
    const l = listBy(p); if (!l) return msg(`cd: ${p}: No such file or directory`);
    S.filter = ''; S.view = 'lists'; S.pos.lists = S.cur; S.cwd = l.id; go('lib');
  },
  find(a) { S.filter = a.join(' '); if (S.view !== 'lib') go('lib'); else { S.cur = 0; render(); } },
  grep: a => C.find(a),
  play(a) {
    if (!a.length) return toggle();
    S.filter = a.join(' '); S.cwd = null; S.cur = 0;
    const ids = visible();
    if (!ids.length) { S.filter = ''; return msg(`play: no match for '${a.join(' ')}'`); }
    go('lib'); playFrom(ids, 0);
  },
  pause: () => au.pause(), next: () => advance(1, true), prev: () => prev(),
  shuf: () => { setShuf(cfg.shuf ? 0 : 1); msg(`shuffle ${cfg.shuf ? 'on' : 'off'}`); },
  rpt(a) { cfg.rpt = ['off', 'all', 'one'].includes(a[0]) ? a[0] : { off: 'all', all: 'one', one: 'off' }[cfg.rpt]; save(); status(); msg(`repeat ${cfg.rpt}`); if (S.view === 'np') render(); },
  vol(a) { if (!a[0]) return msg(`vol ${Math.round(cfg.vol * 100)}%`); const v = parseFloat(a[0]); if (isNaN(v)) return msg('vol: 0-100, +10 or -10'); vol(/^[+-]/.test(a[0]) ? cfg.vol + v / 100 : v / 100); },
  like: () => like(S.tracks.get(playingId()) || selTrack()),
  add: a => pick(a.includes('-d')), import: a => pick(a.includes('-d')),
  mkdir(a) { const l = mkdir(a.join(' ')); if (l) { msg(`mkdir: created ~/lists/${l.name}/`); if (S.view === 'lists') render(); } },
  rmdir(a) { const l = listBy(a.join(' ')); if (!l) return msg(`rmdir: failed to remove '${a.join(' ')}': No such file or directory`); l.deleted = 1; l.tracks = []; saveList(l); if (S.cwd === l.id) S.cwd = null; msg(`rmdir: removed ${l.name}/`); render(); },
  mv(a) { const l = listBy(a[0]); if (!l || !a[1]) return msg('mv: usage: mv <list> <new name>   (quote names with spaces)'); if (listBy(a[1])) return msg(`mv: '${a[1]}' exists`); l.name = a[1]; saveList(l); render(); },
  cp(a) { if (!a.length) return msg('cp: missing destination list'); cpTo(selTrack(), a.join(' ')); },
  rm(a) {
    const t = selTrack(); if (!t) return msg('rm: nothing selected');
    if (S.view === 'lib' && S.cwd) { const l = S.lists.get(S.cwd); l.tracks = l.tracks.filter(x => x !== t.id); saveList(l); return render(); }
    if (S.view === 'lists') return msg('rm: cannot remove: Is a directory (use rmdir)');
    if (!a.includes('-f')) return msg(`rm: remove '${t.title}' from every device? type: rm -f`);
    delTrack(t);
  },
  top: () => go('top'), history: () => go('hist'), journalctl: () => go('hist'),
  wrapped(a) { const y = parseInt(a.find(x => /^\d{4}$/.test(x))) || new Date().getFullYear(); Wrapped.open(y, a.includes('-f') || y < new Date().getFullYear()); },
  neofetch: () => Wrapped.open(new Date().getFullYear(), true, true),
  theme(a) { if (!THEMES.includes(a[0])) return msg(`theme: ${THEMES.map(t => t === cfg.theme ? `[${t}]` : t).join(' ')}`); cfg.theme = a[0]; save(); applyTheme(); },
  scan(a) { cfg.scan = a[0] === 'off' ? 0 : a[0] === 'on' ? 1 : cfg.scan ? 0 : 1; save(); applyTheme(); },
  clear() { S.filter = ''; msg(''); S.cwd = null; go('lib'); },
  hostname(a) { if (!a[0]) return msg(cfg.host); setHost(a.join('-').slice(0, 24)); tabs(); render(); },
  su(a) { if (!a[0]) return msg('su: usage: su <name>'); cfg.user = a[0].slice(0, 24); save(); render(); },
  whoami: () => msg(cfg.user),
  uname: () => msg(`${NAME} ${VER} #1 PWA ${cfg.host} ${navigator.platform || ''} GNU/Linux`),
  export(a) {
    const m = a.join(' ').match(/^(GH_TOKEN|GH_REPO)=(.*)$/); if (!m) return msg('export: GH_TOKEN=… or GH_REPO=owner/repo');
    if (m[1] === 'GH_TOKEN') cfg.token = m[2].trim(); else cfg.repo = m[2].trim().replace(/^https:\/\/github\.com\/|\.git$|\/$/g, '');
    save(); msg(`${m[1]} set`);
  },
  unset(a) { if (a[0] === 'GH_TOKEN') delete cfg.token; if (a[0] === 'GH_REPO') delete cfg.repo; save(); },
  env: () => msg(`GH_REPO=${cfg.repo || ''}  GH_TOKEN=${cfg.token ? cfg.token.slice(0, 11) + '…' : ''}  HOST=${cfg.host}  DEV=${cfg.dev}`),
  async df() {
    const e = await navigator.storage.estimate?.() || {}, sz = live().reduce((a, t) => a + (t.size || 0), 0);
    msg(`local ${(sz / 1e9).toFixed(2)} GB in ${live().length} tracks · quota ${((e.quota || 0) / 1e9).toFixed(0)} GB` +
      (cfg.rsize != null ? ` · github ${(cfg.rsize / 1e9).toFixed(2)} GB${cfg.rsize > 4e9 ? ' (big repos get slow past ~5 GB)' : ''}` : ''), 1);
  },
  async sync() {
    if (!cfg.token || !cfg.repo) return go('man') || msg('sync: GH_TOKEN / GH_REPO not set — see SYNC in the manual', 1);
    if (S.syncing) return msg('sync: already running');
    S.syncing = true; persist();
    text(`<div class="hd">${prompt()} sync</div>`);
    const t0 = Date.now();
    try {
      const r = await Sync.run(out);
      out(`done in ${((Date.now() - t0) / 1000).toFixed(1)}s: ${r.down} down, ${r.up} up${r.bad ? `, ${r.bad} failed` : ''}`);
      navigator.serviceWorker?.getRegistration().then(g => g?.update()).catch(() => {});
      invalidate(); msg('sync: ok');
    } catch (e) { out('sync: ' + e.message); msg('sync failed: ' + e.message, 1); }
    S.syncing = false;
  },
  sudo: () => msg(`${cfg.user} is not in the sudoers file. This incident will be reported.`),
  exit: () => { S.cwd = null; go('lib'); }, q: () => C.exit(),
  o: () => go('np'), np: () => go('np'),
};
const parse = s => (s.match(/"[^"]*"|'[^']*'|\S+/g) || []).map(x => x.replace(/^(["'])(.*)\1$/, '$2'));
function run(line) {
  line = line.trim(); if (!line) return;
  const [c, ...a] = parse(line);
  if (C[c]) C[c](a); else msg(`${c}: command not found (try help)`);
}

/* ---------- command line ---------- */
const inp = $('#in');
const HIST = JSON.parse(localStorage.getItem(NAME + ':h') || '[]');
let hi = -1;
$('#cli').onsubmit = e => {
  e.preventDefault();
  const v = inp.value; inp.value = '';
  if (v.startsWith('/')) { inp.blur(); return; }
  if (v.trim()) { HIST.unshift(v); HIST.length = Math.min(HIST.length, 50); localStorage.setItem(NAME + ':h', JSON.stringify(HIST)); }
  hi = -1; inp.blur(); run(v.replace(/^:/, ''));
};
inp.addEventListener('input', () => {
  if (inp.value.startsWith('/')) { S.filter = inp.value.slice(1); S.cur = 0; if (S.view !== 'lib') go('lib', 1); else render(); }
});
function complete() {
  const v = inp.value, parts = parse(v), sp = /\s$/.test(v);
  let cands, pre;
  if (parts.length <= 1 && !sp) { pre = parts[0] || ''; cands = Object.keys(C); }
  else {
    pre = sp ? '' : parts[parts.length - 1];
    const c = parts[0];
    cands = ['cd', 'rmdir', 'mv', 'cp'].includes(c) ? [...S.lists.values()].filter(l => !l.deleted).map(l => l.name)
      : c === 'theme' ? THEMES : c === 'export' ? ['GH_TOKEN=', 'GH_REPO='] : ['play', 'find', 'grep'].includes(c) ? [...new Set(live().flatMap(t => [t.artist, t.title]))] : [];
  }
  const m = cands.filter(x => x.toLowerCase().startsWith(pre.toLowerCase()));
  if (!m.length) return;
  let com = m[0];
  for (const x of m) while (!x.toLowerCase().startsWith(com.toLowerCase())) com = com.slice(0, -1);
  if (com.length < pre.length) com = pre;
  const q = s => /\s/.test(s) && parts[0] !== 'play' && parts[0] !== 'find' ? `"${s}"` : s;
  inp.value = v.slice(0, v.length - pre.length) + (m.length === 1 ? q(m[0]) + (m[0].endsWith('=') ? '' : ' ') : com);
  if (m.length > 1) msg(m.slice(0, 30).join('  ') + (m.length > 30 ? '  …' : ''));
}
inp.addEventListener('keydown', e => {
  if (e.key === 'Escape') { if (inp.value.startsWith('/')) { S.filter = ''; render(); } inp.value = ''; inp.blur(); }
  else if (e.key === 'Tab') { e.preventDefault(); complete(); }
  else if (e.key === 'ArrowUp' && HIST.length) { e.preventDefault(); hi = Math.min(HIST.length - 1, hi + 1); inp.value = HIST[hi]; }
  else if (e.key === 'ArrowDown') { e.preventDefault(); hi = Math.max(-1, hi - 1); inp.value = hi < 0 ? '' : HIST[hi]; }
});

/* ---------- keys + clicks ---------- */
function enter(i) {
  if (S.view === 'lists') { const l = S.lists.get(S.rows[i]); if (l) { S.cur = i; C.cd([l.name]); } }
  else if (S.view === 'lib') playFrom(S.rows, i);
  else if (S.view === 'hist') playFrom([S.rows[i]], 0);
}
document.addEventListener('keydown', e => {
  if (e.target === inp || e.ctrlKey || e.metaKey || e.altKey) return;
  if (MENU) return menuKey(e);
  const k = e.key;
  if (S.view === 'wrapped') {
    if ([' ', 'Enter', 'ArrowRight', 'l', 'j'].includes(k)) Wrapped.step(1);
    else if (['ArrowLeft', 'h', 'k', 'Backspace'].includes(k)) Wrapped.step(-1);
    else if (k === 'q' || k === 'Escape') go('lib');
    else if (/^[0-4]$/.test(k)) tab(+k);
    else return;
    return e.preventDefault();
  }
  const A = {
    j: () => select(S.cur + 1), ArrowDown: () => select(S.cur + 1), k: () => select(S.cur - 1), ArrowUp: () => select(S.cur - 1),
    g: () => select(0), G: () => select(1e9), Home: () => select(0), End: () => select(1e9),
    PageDown: () => select(S.cur + 15), PageUp: () => select(S.cur - 15),
    Enter: () => enter(S.cur), ' ': toggle, n: () => advance(1, true), p: prev,
    h: () => seek(au.currentTime - 10), l: () => seek(au.currentTime + 10), ArrowLeft: () => seek(au.currentTime - 10), ArrowRight: () => seek(au.currentTime + 10),
    '+': () => vol(cfg.vol + 0.05), '=': () => vol(cfg.vol + 0.05), '-': () => vol(cfg.vol - 0.05),
    L: C.like, s: C.shuf, r: () => C.rpt([]), o: () => go(S.view === 'np' ? 'lib' : 'np'),
    m: () => { const r = $('#view .r.sel'); if (r && S.view !== 'lists') openMenu(S.cur, r); },
    '/': () => { inp.value = '/' + S.filter; inp.focus(); }, ':': () => inp.focus(),
    Escape: () => { if (S.filter) { S.filter = ''; render(); } else if (S.view === 'lib' && S.cwd) C.cd(['..']); else if (S.view !== 'lib') go('lib'); },
    Backspace: () => { if (S.cwd) C.cd(['..']); },
  };
  if (/^[0-4]$/.test(k)) tab(+k);
  else if (A[k]) A[k](); else return;
  e.preventDefault();
});
function tab(i) {
  const v = TABS[i][1];
  if (v === 'wrapped') return C.wrapped([]);
  if (v === 'lib' || v === 'lists') S.cwd = null;
  go(v);
}
$('#tabs').onclick = e => {
  const a = e.target.closest('a'); if (!a) return;
  if (a.dataset.tab) tab(+a.dataset.tab); else run(a.dataset.cmd);
};
$('#view').addEventListener('click', e => {
  const x = e.target.closest('.x'), r = e.target.closest('.r'), a = e.target.closest('[data-a],[data-cmd]');
  if (x) return openMenu(+x.dataset.x, x);
  if (a) return a.dataset.cmd ? run(a.dataset.cmd) : act(a.dataset.a);
  if (r) return enter(+r.dataset.i);
  if (S.view === 'wrapped' && !e.target.closest('.nos')) Wrapped.step(e.clientX < innerWidth / 4 ? -1 : 1);
});
$('#view').addEventListener('contextmenu', e => {
  const r = e.target.closest('.r'); if (!r || S.view === 'lists') return;
  e.preventDefault(); openMenu(+r.dataset.i, r);
});
function act(a) {
  ({ prev, next: () => advance(1, true), toggle, like: C.like, shuf: C.shuf, rpt: () => C.rpt([]), scrot: () => Wrapped.png(), wq: () => go('lib'),
    menu: () => { const i = S.rows.indexOf(playingId()); if (i >= 0) openMenu(i, $('[data-a=menu]')); else msg('not in the current list'); } })[a]?.();
  if (S.view === 'np' && ['like', 'shuf'].includes(a)) render();
}
$('#ctl').onclick = e => { const a = e.target.closest('[data-a]'); if (a) act(a.dataset.a); };
$('#now').onclick = () => go(S.view === 'np' ? 'lib' : 'np');
let dragging = false;
const seekAt = e => { const el = e.target.closest('#bar,#bigbar'); if (!el || !au.duration) return; const r = el.getBoundingClientRect(); seek((e.clientX - r.left) / r.width * au.duration); };
addEventListener('pointerdown', e => { if (e.target.closest('#bar,#bigbar')) { dragging = true; seekAt(e); } });
addEventListener('pointermove', e => { if (dragging) seekAt(e); });
addEventListener('pointerup', () => { dragging = false; });

/* ---------- boot ---------- */
function measure() { const s = document.createElement('span'); s.textContent = 'M'.repeat(20); s.style.cssText = 'position:absolute;visibility:hidden;white-space:pre'; document.body.append(s); CW = s.getBoundingClientRect().width / 20 || 8; s.remove(); }
(async () => {
  try { await DB.open(); }
  catch (e) { $('#view').innerHTML = `<pre class="err">kernel panic: storage unavailable (${esc(e.message)}).\nprivate windows block it — open ${NAME} in a normal window.</pre>`; return; }
  for (const t of await DB.all('tracks')) S.tracks.set(t.id, t);
  for (const l of await DB.all('lists')) S.lists.set(l.id, l);
  S.plays = await DB.all('plays'); for (const p of S.plays) S.pids.set(p.id, p);
  S.devs = (await DB.kvget('devs')) || {};
  if (!S.devs[cfg.dev]) setHost(cfg.host);
  applyTheme(); measure(); au.volume = cfg.vol;
  render(); status();
  addEventListener('resize', tick);
  setInterval(() => { const c = $('.clk'); if (c) c.textContent = `"${cfg.host}" ${clock()}`; }, 20000);
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    const had = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.register('sw.js').catch(() => {});
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (had) msg('system updated — reload to reboot into the new version', 1); });
  }
})();
