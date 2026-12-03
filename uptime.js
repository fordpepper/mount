'use strict';
// uptime: the yearly Wrapped, as full-screen cards that rise from the bottom right.
const Uptime = (() => {
  const MON = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const el = document.getElementById('up');
  let C = null;
  const hm = ms => { const m = Math.round(ms / 60000); return m >= 60 ? `${m / 60 | 0} h ${m % 60} min` : `${m} min`; };
  const A = id => S.albums.get(id), T = id => S.tracks.get(id);
  const row = (cv, title, sub, right, big) => `<div class="ur${big ? ' big' : ''}">${cv(big ? 800 : 320)}<div><b>${esc(title)}</b><small>${esc(sub)}, ${right}</small></div></div>`;

  // every card takes its colours from the cover it shows; cards without a cover cycle through the top songs' colours
  function cards(s) {
    const topA = A(s.alb[0]?.k), topT = T(s.top[0].k), list = [];
    const days = Math.floor(s.ms / 864e5), hours = Math.floor(s.ms % 864e5 / 36e5);
    list.push({ h: `<p class="uk">uptime ${s.Y}</p><div class="ubig">${num(s.ms / 60000)}</div><p class="ulead">minutes of music</p>
      <p>That's ${days ? `${days} day${days === 1 ? '' : 's'} and ` : ''}${hours} hour${hours === 1 ? '' : 's'}, ${num(s.n)} full plays of ${num(s.tracks)} different songs.</p>` });
    if (s.alb.length) list.push({ p: albumPal(topA), h: `<h2>Your albums</h2><div class="ul">${s.alb.map((r, i) => row(z => cover(A(r.k), z), A(r.k).name, A(r.k).artist, hm(r.ms), !i)).join('')}</div>` });
    list.push({ p: songPal(topT), h: `<h2>Your songs</h2><div class="ul">${s.top.map((r, i) => row(z => songCover(T(r.k), z), T(r.k).title, T(r.k).artist, `${r.n}×`, !i)).join('')}</div>` });
    const art = s.art[0], artT = T(s.artSong(art.k));
    list.push({ p: songPal(artT), h: `<div class="uhero">${songCover(artT, 800)}</div><p class="uk">Your artist</p><div class="uname">${esc(art.k)}</div><p>${hm(art.ms)} together, ${num(art.n)} plays.</p>` });
    const mx = Math.max(...s.mon) || 1;
    list.push({ h: `<h2>When you listened</h2><div class="ubars">${s.mon.map((v, i) => `<div><i style="--h:${v / mx}"></i><span>${MON[i][0]}</span></div>`).join('')}</div>
      <p>Most of it in ${MON[s.month]}, usually around ${s.peak}:00.</p>` });
    if (s.streak > 1) list.push({ h: `<p class="uk">Longest streak</p><div class="ubig">${s.streak}</div><p class="ulead">days in a row with music</p>` });
    if (s.skip && s.skip.n > 2) { const t = T(s.skip.k); list.push({ p: songPal(t), h: `<div class="uhero">${songCover(t, 800)}</div><p class="uk">Most skipped</p><div class="uname">${esc(t.title)}</div><p>Skipped ${s.skip.n} times. Still in the library, though.</p>` }); }
    if (s.dev.length > 1) list.push({ h: `<h2>Your devices</h2><div class="udev">${s.dev.map(d => `<div><span>${esc(S.devs[d.k]?.name || 'Other device')} <b>${hm(d.ms)}</b></span><i style="--w:${d.ms / s.ms}"></i></div>`).join('')}</div>` });
    list.push({ p: albumPal(topA) || songPal(topT), share: 1, h: `<p class="uk">uptime ${s.Y}</p><div class="ustack">${s.alb.slice(0, 5).map(r => cover(A(r.k), 320)).join('')}</div>
      <dl class="usum"><div><dt>Minutes</dt><dd>${num(s.ms / 60000)}</dd></div><div><dt>Top artist</dt><dd>${esc(art.k)}</dd></div><div><dt>Top song</dt><dd>${esc(T(s.top[0].k).title)}</dd></div>${topA ? `<div><dt>Top album</dt><dd>${esc(topA.name)}</dd></div>` : ''}</dl>
      <div class="acts"><button class="btn inv" data-uact="save">Save image</button></div>` });
    const pals = s.top.map(r => songPal(T(r.k))).filter(Boolean);
    list.forEach((c, i) => { c.p ||= pals[i % pals.length] || ['#2E5BFF', '#1B3FC4']; });
    return list;
  }

  function draw(dir) {
    const c = C.cards[C.i], [tint, tint2] = c.p;
    el.style.setProperty('--ut', tint); el.style.setProperty('--ut2', tint2); el.style.setProperty('--uon', onTint(tint));
    const old = el.querySelector('.ucard');
    el.querySelector('.useg').innerHTML = C.cards.map((_, i) => `<i class="${i < C.i ? 'f' : i === C.i ? 'c' : ''}"></i>`).join('');
    const n = document.createElement('div');
    n.className = 'ucard'; n.innerHTML = `<div class="uin">${c.h}</div>`;
    el.querySelector('.ucards').append(n);
    hydrate(n);
    const kf = reduce.matches ? [{ opacity: 0 }, { opacity: 1 }] : dir >= 0 ? [{ opacity: 0, transform: 'translate(24px,48px)' }, { opacity: 1, transform: 'none' }] : [{ opacity: 0, transform: 'translate(-16px,-32px)' }, { opacity: 1, transform: 'none' }];
    anim(n.firstChild, kf);
    if (old) anim(old, [{ opacity: 1 }, { opacity: 0, transform: `translateX(${-dir * 40}px)` }], { duration: FAST }).finished.then(() => old.remove());
  }
  function open(Y) {
    const s = yearStats(Y);
    if (!s) return toast(`No listening recorded in ${Y} yet.`);
    C = { Y, s, cards: cards(s), i: 0 };
    el.innerHTML = `<div class="useg"></div><button class="ib ux" data-act="back" aria-label="Close">${ico('x')}</button><div class="ucards"></div>`;
    el.hidden = false; pushLayer('up');
    anim(el, [{ opacity: 0 }, { opacity: 1 }]);
    draw(1);
  }
  async function close(now) {
    if (!now) await anim(el, [{ opacity: 1 }, { opacity: 0 }]).finished;
    el.hidden = true; el.innerHTML = ''; C = null; el.getAnimations().forEach(a => a.cancel());
  }
  function step(d) { const i = C.i + d; if (i < 0 || i >= C.cards.length) return false; C.i = i; draw(d); return true; }
  function key(e) {
    if ([' ', 'Enter', 'ArrowRight', 'ArrowUp'].includes(e.key) && !e.target.matches('button')) { e.preventDefault(); step(1); }
    else if (['ArrowLeft', 'ArrowDown'].includes(e.key)) { e.preventDefault(); step(-1); }
  }
  el.addEventListener('click', e => {
    if (swipedNow()) return;
    if (e.target.closest('[data-uact]')) return save();
    if (e.target.closest('button,a')) return;
    step(e.clientX < innerWidth / 3 ? -1 : 1);
  });

  async function save() {
    const s = C.s, W = 1080, H = 1350, c = document.createElement('canvas'), x = c.getContext('2d');
    c.width = W; c.height = H;
    const [tint, tint2] = C.cards[0].p, on = onTint(tint), F = 'Figtree, system-ui, sans-serif', TX = F;
    await Promise.all([document.fonts.load(`800 100px ${F}`), document.fonts.load(`500 40px ${TX}`)]).catch(() => {});
    const g = x.createRadialGradient(W, H, 0, W, H, H * 1.1); g.addColorStop(0, tint2); g.addColorStop(.75, tint);
    x.fillStyle = g; x.fillRect(0, 0, W, H);
    x.fillStyle = on; x.textAlign = 'right'; x.textBaseline = 'alphabetic';
    const P = 84, R = W - P;
    x.font = `600 44px ${TX}`; x.globalAlpha = .75; x.fillText(`uptime ${s.Y}`, R, 130); x.globalAlpha = 1;
    // covers, first one in the bottom-right of the stack
    const alb = s.alb.slice(0, 5).map(r => A(r.k)), sz = 300;
    for (let i = alb.length - 1; i >= 0; i--) {
      const a = alb[i], cx = R - sz - i * 150, cy = 210 + (alb.length - 1 - i) * 0;
      x.save(); x.beginPath(); x.roundRect(cx, cy, sz, sz, 14); x.clip();
      if (a.cover) { const img = new Image(); img.src = await url(a.id + '-800.jpg'); await img.decode().catch(() => {}); x.drawImage(img, cx, cy, sz, sz); }
      else { x.fillStyle = a.tint; x.fillRect(cx, cy, sz, sz); x.fillStyle = onTint(a.tint); x.textAlign = 'left'; x.font = `700 34px ${F}`; x.fillText(a.name.slice(0, 14), cx + 22, cy + sz - 26); x.textAlign = 'right'; }
      x.restore();
      x.strokeStyle = tint; x.lineWidth = 8; x.beginPath(); x.roundRect(cx, cy, sz, sz, 14); x.stroke();
    }
    x.fillStyle = on;
    x.font = `800 200px ${F}`; x.fillText(num(s.ms / 60000), R, 760);
    x.font = `500 48px ${TX}`; x.fillText('minutes of music', R, 830);
    const fit = (t, w) => { while (x.measureText(t).width > w && t.length > 4) t = t.slice(0, -2).trimEnd() + '…'; return t; };
    const line = (k, v, y) => { x.globalAlpha = .7; x.font = `500 36px ${TX}`; x.fillText(k, R, y); x.globalAlpha = 1; x.font = `700 52px ${F}`; x.fillText(fit(v, W - 2 * P), R, y + 62); };
    line('Top artist', s.art[0].k, 950); line('Top song', T(s.top[0].k).title, 1090);
    x.globalAlpha = .6; x.font = `500 30px ${TX}`; x.textAlign = 'left'; x.fillText('mount', P, H - 70);
    c.toBlob(async b => {
      const f = new File([b], `uptime-${s.Y}.png`, { type: 'image/png' });
      if (navigator.canShare?.({ files: [f] }) && matchMedia('(pointer:coarse)').matches) { try { await navigator.share({ files: [f] }); return; } catch {} }
      const l = document.createElement('a'); l.href = URL.createObjectURL(b); l.download = f.name; l.click();
      toast(`Saved uptime-${s.Y}.png`);
    });
  }
  return { open, close, key, step };
})();
