'use strict';
// Yearly stats from the merged play log of every device.
const counted = p => p.c || p.ms >= 30000;
function yearStats(Y) {
  const a = +new Date(Y, 0, 1), b = +new Date(Y + 1, 0, 1);
  const P = S.plays.filter(p => p.s >= a && p.s < b && S.tracks.has(p.t)).sort((x, y) => x.s - y.s);
  if (!P.length) return null;
  const add = (m, k, ms, n) => { const v = m.get(k) || { k, ms: 0, n: 0 }; v.ms += ms; v.n += n; m.set(k, v); return v; };
  const tr = new Map(), ar = new Map(), al = new Map(), dev = new Map(), skip = new Map(), days = new Set();
  const mon = Array(12).fill(0), hours = Array(24).fill(0);
  let ms = 0, n = 0;
  for (const p of P) {
    const t = S.tracks.get(p.t), d = new Date(p.s), c = counted(p) ? 1 : 0, alb = albumOf(p.t);
    ms += p.ms; n += c;
    add(tr, p.t, p.ms, c); add(ar, t.artist, p.ms, c); if (alb) add(al, alb.id, p.ms, c); add(dev, p.d, p.ms, c);
    if (p.k) add(skip, p.t, 0, 1);
    mon[d.getMonth()] += p.ms; hours[d.getHours()] += p.ms;
    if (p.ms >= 60000) days.add(new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime());
  }
  let streak = 0, run = 0, prev = 0;
  for (const k of [...days].sort((x, y) => x - y)) { run = prev && k - prev < 36 * 3600e3 ? run + 1 : 1; streak = Math.max(streak, run); prev = k; }
  const top = (m, k = 5) => [...m.values()].sort((x, y) => y.ms - x.ms || y.n - x.n).slice(0, k);
  return {
    Y, ms, n, plays: P.length, tracks: tr.size, artists: ar.size, albums: al.size,
    top: top(tr), art: top(ar), alb: top(al), dev: top(dev, 6), mon, hours, streak,
    peak: hours.indexOf(Math.max(...hours)), month: mon.indexOf(Math.max(...mon)),
    skip: [...skip.values()].sort((x, y) => y.n - x.n)[0] || null,
    first: S.tracks.get(P.find(counted)?.t || P[0].t),
    // the song you played most by an artist, for their card
    artSong: k => [...tr.values()].filter(v => S.tracks.get(v.k).artist === k).sort((x, y) => y.ms - x.ms)[0]?.k,
  };
}
