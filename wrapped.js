'use strict';
// Yearly Wrapped: stats from the merged play log of every device, shown as boot screens.
const Wrapped = (() => {
  const TUX = ['        .--.     ', '       |o_o |    ', '       |:_/ |    ', '      //   \\ \\   ', '     (|     | )  ', "    /'\\_   _/`\\  ", '    \\___)=(___/  '];
  const MON = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  const DAY = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
  const dayKey = ts => { const d = new Date(ts); return d.getFullYear() * 10000 + d.getMonth() * 100 + d.getDate(); };
  let W = null;

  function stats(Y) {
    const a = +new Date(Y, 0, 1), b = +new Date(Y + 1, 0, 1);
    const P = S.plays.filter(p => p.s >= a && p.s < b && S.tracks.has(p.t)).sort((x, y) => x.s - y.s);
    if (!P.length) return null;
    const T = id => S.tracks.get(id), add = (m, k, ms, n) => { const v = m.get(k) || { k, ms: 0, n: 0 }; v.ms += ms; v.n += n; m.set(k, v); return v; };
    const tr = new Map(), ar = new Map(), al = new Map(), dev = new Map(), skip = new Map(), loop = new Map(), days = new Set();
    const mon = Array(12).fill(0), heat = Array.from({ length: 7 }, () => Array(24).fill(0));
    let ms = 0, n = 0, first = null;
    for (const p of P) {
      const t = T(p.t), d = new Date(p.s), c = counted(p) ? 1 : 0;
      ms += p.ms; n += c;
      add(tr, p.t, p.ms, c); add(ar, t.artist, p.ms, c); if (t.album) add(al, t.album + '\u0000' + t.artist, p.ms, c);
      add(dev, p.d, p.ms, c);
      if (p.k) add(skip, p.t, 0, 1);
      if (c) { add(loop, dayKey(p.s) + ':' + p.t, 0, 1).s = p.s; first ||= p; }
      mon[d.getMonth()] += p.ms; heat[(d.getDay() + 6) % 7][d.getHours()] += p.ms;
      if (p.ms >= 60000) days.add(dayKey(p.s));
    }
    let streak = 0, run = 0, prev = null;
    for (const k of [...days].sort((x, y) => x - y)) {
      const d = new Date((k / 10000 | 0), (k / 100 | 0) % 100, k % 100);
      run = prev && (d - prev) < 36 * 3600e3 ? run + 1 : 1; streak = Math.max(streak, run); prev = d;
    }
    const top = (m, k = 5) => [...m.values()].sort((x, y) => y.ms - x.ms || y.n - x.n).slice(0, k);
    const hours = Array(24).fill(0); heat.forEach(r => r.forEach((v, h) => hours[h] += v));
    const lp = [...loop.values()].sort((x, y) => y.n - x.n)[0];
    const elapsed = Math.min(b, Date.now()) - a;
    return {
      Y, ms, n, tracks: tr.size, artists: ar.size, top: top(tr), art: top(ar), alb: top(al), mon, heat, streak,
      peak: hours.indexOf(Math.max(...hours)), first: first && T(first.t), firstAt: first && first.s,
      skip: [...skip.values()].sort((x, y) => y.n - x.n)[0], loop: lp && lp.n > 2 ? lp : null, dev: top(dev, 9),
      share: ms / elapsed, plays: P.length,
    };
  }

  const L = (s, cls = '') => `<div class="ln ${cls}">${s}</div>`;
  const name = id => { const t = S.tracks.get(id); return `${esc(t.artist)} — <b>${esc(t.title)}</b>`; };
  const blocks = (f, w) => { const e = Math.max(0, f * w), full = e | 0, r = '▏▎▍▌▋▊▉'[Math.round((e - full) * 7) - 1] || ''; return '█'.repeat(full) + r; };
  function table(rows, label) {
    const max = rows[0].ms;
    return L(`<span class="dim">  PID     TIME+  PLAYS  ${label}</span>`) + rows.map((r, i) =>
      L(`${pad(i + 1, 5)} ${pad(hm(r.ms), 9)} ${pad(r.n, 6)}  ${r.lbl}`) + L(`<span class="acc">${' '.repeat(6)}${blocks(r.ms / max, 24)}</span>`, 'bar')).join('');
  }
  function card(s) {
    const top = s.art[0], song = s.top[0] && S.tracks.get(s.top[0].k), alb = s.alb[0];
    const devs = s.dev.map(d => `${S.devs[d.k]?.name || d.k} ${Math.round(d.ms / s.ms * 100)}%`).join(', ');
    const info = [
      `<b class="acc">${esc(cfg.user)}</b>@<b class="acc">${esc(cfg.host)}</b>`,
      '-'.repeat(cfg.user.length + cfg.host.length + 1),
      ['OS', `${NAME} wrapped ${s.Y}`], ['Uptime', `${hm(s.ms)} (${num(s.ms / 60000)} min)`],
      ['Packages', `${num(s.tracks)} tracks, ${num(s.artists)} artists`],
      ['Shell', top ? esc(top.k) : '-'], ['Kernel', song ? `${esc(song.title)} (${esc(song.artist)})` : '-'],
      ['DE', alb ? esc(alb.k.split('\u0000')[0]) : '-'], ['WM', `${MON[s.mon.indexOf(Math.max(...s.mon))]}, around ${s.peak}:00`],
      ['Memory', `${s.streak}-day streak`], ['Terminal', esc(devs)],
    ].map(x => typeof x === 'string' ? x : `<b class="acc">${x[0]}</b>: ${x[1]}`);
    const lines = [];
    for (let i = 0; i < Math.max(TUX.length, info.length); i++) lines.push(`<span class="acc">${esc(TUX[i] || ' '.repeat(17))}</span>${info[i] || ''}`);
    lines.push('', ' '.repeat(17) + ['--c0', '--c1', '--c2', '--c3', '--c4', '--c5'].map(c => `<span style="color:var(${c})">███</span>`).join(''));
    return lines;
  }

  function slides(s) {
    const Y = s.Y, ps = cmd => L(`${prompt()} ${cmd}`, 'cmd');
    const lbl = (rows, f) => rows.map(r => ({ ...r, lbl: f(r) }));
    const devs = Object.keys(S.devs).length;
    const max = Math.max(...s.heat.flat()) || 1, sh = ' ░▒▓█';
    return [
      [ps('dmesg | tail'),
        L(`[    0.000000] Linux version ${Y % 100}.12-wrapped (${esc(cfg.user)}@${esc(cfg.host)}) #1 SMP ${Y}`),
        L(`[    0.004211] Command line: BOOT_IMAGE=/vmlinuz-wrapped year=${Y} quiet splash`),
        L(`[    0.120873] Mounting ~/music: ${num(s.tracks)} tracks by ${num(s.artists)} artists`),
        L(`[    0.244019] Reading /var/log/plays: ${num(s.plays)} entries from ${devs} device${devs > 1 ? 's' : ''}`),
        L(`[    1.000000] systemd[1]: Reached target <b class="acc">Wrapped ${Y}</b>.`),
        L(''), L('<span class="dim">tap or press space to continue ▸</span>', 'blink')],
      [ps('uptime'), L(''), L(`<span class="huge acc">${num(s.ms / 60000)}</span>`), L('minutes of music'), L(''),
        L(` up ${Math.floor(s.ms / 864e5)} days, ${hm(s.ms % 864e5)} of pure audio`),
        L(` load average: ${(s.share * 24).toFixed(2)} h/day · ${(s.share * 100).toFixed(1)}% of ${Y} so far`),
        L(` ${num(s.n)} full plays`)],
      [ps('ps aux --sort=-time | head -5'), L('<span class="dim"># top artists</span>'), table(lbl(s.art, r => `<b>${esc(r.k)}</b>`), 'ARTIST')],
      [ps('ps aux --sort=-time | head -5'), L('<span class="dim"># top songs</span>'), table(lbl(s.top, r => name(r.k)), 'SONG')],
      [ps('ps aux --sort=-time | head -5'), L('<span class="dim"># top albums</span>'), s.alb.length ? table(lbl(s.alb, r => { const [a, b] = r.k.split('\u0000'); return `<b>${esc(a)}</b> <span class="dim">${esc(b)}</span>`; }), 'ALBUM') : L('no album tags found')],
      [ps('cal -y | sar'), ...s.mon.map((v, i) => L(`${MON[i]} <span class="acc">${blocks(v / Math.max(...s.mon), 28).padEnd(28)}</span> ${hm(v)}`)),
        L(''), L(`<span class="dim">    ${'0     6     12    18    '.slice(0, 24)}</span>`),
        ...s.heat.map((r, i) => L(`${DAY[i]} <span class="acc">${r.map(v => sh[v ? Math.max(1, Math.ceil(v / max * 4)) : 0]).join('')}</span>`)),
        L(''), L(`peak hour: <b class="acc">${s.peak}:00</b>`)],
      [ps(`journalctl --since ${Y}-01-01 -p info`),
        L(`<span class="dim">${new Date(s.firstAt).toDateString()}</span> first song: ${s.first ? `${esc(s.first.artist)} — <b>${esc(s.first.title)}</b>` : '-'}`),
        L(`<span class="dim">longest streak</span> ${s.streak} day${s.streak === 1 ? '' : 's'} in a row`),
        s.skip ? L(`<span class="err">segfault</span> most skipped: ${name(s.skip.k)} <span class="dim">(core dumped ×${s.skip.n})</span>`) : '',
        s.loop ? L(`<span class="dim">${new Date(s.loop.s).toDateString()}</span> stuck in a loop: ${name(s.loop.k.split(':')[1])} ×${s.loop.n}`) : '',
        L(''), L('<span class="dim">listening per device</span>'),
        ...s.dev.map(d => L(`  ${esc((S.devs[d.k]?.name || d.k).padEnd(12))} <span class="acc">${blocks(d.ms / s.ms, 20).padEnd(20)}</span> ${hm(d.ms)}`))],
      [ps('neofetch'), ...card(s).map(l => L(l, 'nw')), L(''), L('<a class="btn" data-a="scrot">[ scrot wrapped.png ]</a> <a class="btn" data-a="wq">[ q ]</a>', 'nos')],
    ];
  }

  function open(Y, force, last) {
    const now = new Date();
    if (!force && Y === now.getFullYear() && now.getMonth() < 11) return msg(`wrapped: ${Y} is still running. Back on Dec 1 (or: wrapped -f)`);
    const s = stats(Y);
    if (!s) return msg(`wrapped: /var/log/plays/${Y}: No such file or directory`);
    W = { s, sl: slides(s), i: 0 }; W.i = last ? W.sl.length - 1 : 0;
    go('wrapped');
  }
  function html() {
    if (!W) return `<div class="dim">usage: wrapped [year] [-f]</div>`;
    return `<div class="wr">${W.sl[W.i].join('')}</div><div class="wpos dim">[${W.i + 1}/${W.sl.length}] ${W.s.Y}</div>`;
  }
  function step(d) {
    if (!W) return;
    const i = W.i + d;
    if (i < 0 || i >= W.sl.length) return;
    W.i = i; render();
  }

  function png() {
    const lines = card(W.s), cs = getComputedStyle(document.body), sc = 2, fs = 15, lh = 22, padx = 36;
    const tmp = document.createElement('div');
    const rows = lines.map(l => { tmp.innerHTML = l; return [...tmp.childNodes].map(n => [n.textContent, n.nodeType === 1 && (n.classList.contains('acc') || n.querySelector?.('.acc')) ? 'acc' : n.style?.color || '']); });
    const c = document.createElement('canvas'), x = c.getContext('2d'), font = `${fs}px ${cs.fontFamily}`;
    x.font = font;
    const cw = x.measureText('M').width, w = Math.max(...lines.map((_, i) => rows[i].reduce((a, p) => a + p[0].length, 0))) * cw + padx * 2;
    c.width = w * sc; c.height = (lines.length * lh + 80) * sc; x.scale(sc, sc);
    x.fillStyle = cs.getPropertyValue('--bg'); x.fillRect(0, 0, w, c.height);
    x.font = font; x.textBaseline = 'top';
    rows.forEach((r, i) => {
      let px = padx;
      for (const [t, k] of r) {
        x.fillStyle = k === 'acc' ? cs.getPropertyValue('--acc') : k.startsWith('var') ? cs.getPropertyValue(k.slice(4, -1)) : cs.getPropertyValue('--fg');
        x.fillText(t, px, 32 + i * lh); px += t.length * cw;
      }
    });
    x.fillStyle = cs.getPropertyValue('--dim'); x.fillText(`${NAME} · wrapped ${W.s.Y}`, padx, 40 + lines.length * lh);
    c.toBlob(async b => {
      const f = new File([b], `wrapped-${W.s.Y}.png`, { type: 'image/png' });
      if (navigator.canShare?.({ files: [f] })) { try { await navigator.share({ files: [f] }); return; } catch {} }
      const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = f.name; a.click();
      msg(`scrot: saved ${f.name}`);
    });
  }
  return { open, html, step, png, stats, TUX };
})();
