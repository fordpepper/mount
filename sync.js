'use strict';
// GitHub sync. Repo layout:
//   audio/<sha256>.<ext>          content-addressed audio, never conflicts
//   covers/<album>-320.jpg|-800   album covers
//   covers/t<hash>-320.jpg|-800   songs' own covers (embedded art), shared by every song with the same picture,
//                                 and pictures picked or uploaded as album covers (albums[].pic)
//   meta.json                     tracks, albums, devices; merged per record, newest mtime wins
//   plays/<device>/<year>.jsonl   each device only writes its own files
const Sync = (() => {
  const MAX = 100e6, upl = new Map(), enc = new TextEncoder();
  async function gh(path, opt = {}, raw) {
    const r = await fetch('https://api.github.com/repos/' + cfg.repo + path, {
      ...opt, cache: 'no-store',
      headers: { Authorization: 'Bearer ' + cfg.token, Accept: raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json', ...(opt.body ? { 'Content-Type': 'application/json' } : {}) },
    });
    if (!r.ok) {
      const m = (await r.json().catch(() => ({}))).message || r.statusText;
      const e = new Error(r.status === 401 ? 'GitHub refused the token. Check it in Settings.' : r.status === 404 ? `Repository ${cfg.repo} not found, or the token can't see it.` : `GitHub: ${r.status} ${m}`);
      e.status = r.status; throw e;
    }
    return raw ? r : r.json();
  }
  const post = (p, body, method = 'POST') => gh(p, { method, body: JSON.stringify(body) });
  async function gitsha(bytes) {
    const h = enc.encode(`blob ${bytes.length}\0`), a = new Uint8Array(h.length + bytes.length);
    a.set(h); a.set(bytes, h.length);
    return hex(await crypto.subtle.digest('SHA-1', a));
  }
  const b64 = f => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result.split(',')[1]); r.onerror = () => no(r.error); r.readAsDataURL(f); });
  function merge(local, remote = {}) {
    const ch = [];
    for (const [id, r] of Object.entries(remote)) { const l = local.get(id); if (!l || r.mtime > l.mtime) { local.set(id, r); ch.push(id); } }
    return ch;
  }
  const sorted = m => Object.fromEntries([...m].sort((a, b) => a[0] < b[0] ? -1 : 1));
  const metaJSON = () => JSON.stringify({ v: 1, tracks: sorted(S.tracks), albums: sorted(S.albums), devs: sorted(new Map(Object.entries(S.devs))) });
  const coverNames = a => a.cover ? [a.id + '-320.jpg', a.id + '-800.jpg'] : [];

  async function once(say, hooks) {
    say('Connecting to GitHub');
    const br = (await gh('')).default_branch;
    let head;
    try { head = (await gh(`/git/ref/heads/${br}`)).object.sha; }
    catch (e) {
      if (e.status !== 409 && e.status !== 404) throw e;
      await post('/contents/README.md', { message: 'init', content: btoa('mount sync data\n'), branch: br }, 'PUT');
      head = (await gh(`/git/ref/heads/${br}`)).object.sha;
    }
    const base = (await gh(`/git/commits/${head}`)).tree.sha;
    const remote = new Map((await gh(`/git/trees/${base}?recursive=1`)).tree.filter(e => e.type === 'blob').map(e => [e.path, e]));
    const seen = (await DB.kvget('seen')) || {}, entries = [], text = async sha => (await gh(`/git/blobs/${sha}`, {}, 1)).text();
    let changed = false;

    // 1. meta
    const m = remote.get('meta.json');
    if (m && seen['meta.json'] !== m.sha) {
      say('Reading library');
      const r = JSON.parse(await text(m.sha));
      const ct = merge(S.tracks, r.tracks), ca = merge(S.albums, r.albums);
      await DB.put('tracks', ct.map(id => S.tracks.get(id)));
      await DB.put('albums', ca.map(id => S.albums.get(id)));
      const devs = new Map(Object.entries(S.devs));
      if (merge(devs, r.devs).length) { S.devs = Object.fromEntries(devs); await DB.kvset('devs', S.devs); }
      for (const id of ct) { const t = S.tracks.get(id); if (t.deleted) DB.remove(t.id + '.' + t.ext); }
      for (const id of ca) { const a = S.albums.get(id); if (a.deleted) for (const n of [a.id + '-320.jpg', a.id + '-800.jpg']) DB.remove(n, 'covers'); }
      changed ||= ct.length + ca.length > 0;
    }

    // 2. plays
    for (const [p, e] of remote) {
      if (!p.startsWith('plays/') || seen[p] === e.sha) continue;
      const add = [];
      for (const l of (await text(e.sha)).split('\n')) {
        if (!l) continue;
        const r = JSON.parse(l), have = S.pids.get(r.id);
        if (!have) { S.plays.push(r); S.pids.set(r.id, r); add.push(r); }
        else if (r.ms > have.ms) { Object.assign(have, r); add.push(have); }
      }
      if (add.length) { await DB.put('plays', add); changed = true; }
      seen[p] = e.sha;
    }
    const years = {}, mine = {};
    for (const p of S.plays) if (p.d === cfg.dev) (years[new Date(p.s).getFullYear()] ||= []).push(p);
    for (const [y, ps] of Object.entries(years)) {
      const path = `plays/${cfg.dev}/${y}.jsonl`;
      const body = ps.sort((a, b) => a.s - b.s).map(p => JSON.stringify({ id: p.id, t: p.t, d: p.d, s: p.s, ms: Math.round(p.ms), c: p.c, k: p.k })).join('\n') + '\n';
      const sha = await gitsha(enc.encode(body));
      if (remote.get(path)?.sha !== sha) entries.push({ path, mode: '100644', type: 'blob', content: body });
      mine[path] = sha;
    }

    // 3. files down / up
    const liveT = [...S.tracks.values()].filter(t => !t.deleted), liveA = [...S.albums.values()].filter(a => !a.deleted);
    const arts = new Map(); for (const t of liveT) if (t.art) arts.set(t.art, t.title);
    for (const a of liveA) if (a.pic) arts.set(a.pic, a.name); // pictures chosen or uploaded as album covers
    const want = [...liveA.flatMap(a => coverNames(a).map(n => ['covers', n, a.name])), ...[...arts].flatMap(([h, l]) => [320, 800].map(z => ['covers', `t${h}-${z}.jpg`, l])),
      ...liveT.map(t => ['audio', t.id + '.' + t.ext, t.title])];
    const have = { audio: await DB.names('audio'), covers: await DB.names('covers') };
    const down = want.filter(([d, n]) => !have[d].has(n) && remote.has(d + '/' + n));
    let bad = 0, songs = 0, pics = 0;
    for (const [k, [d, n, label]] of down.entries()) {
      if (d === 'audio' && pics) { pics = 0; await hooks?.covers?.(); } // covers come first, and show before the songs arrive
      const e = remote.get(d + '/' + n), r = await gh(`/git/blobs/${e.sha}`, {}, 1);
      let got = 0;
      const tag = `Downloading ${k + 1} of ${down.length}: ${label}`;
      say(tag, k / down.length);
      await DB.write(n, r.body.pipeThrough(new TransformStream({ transform(c, ctl) { got += c.length; ctl.enqueue(c); say(tag, (k + got / e.size) / down.length); } })), d);
      if ((await DB.file(n, d)).size !== e.size) { bad++; await DB.remove(n, d); continue; }
      if (d === 'covers') { S.cov.add(n); pics++; }
      if (d === 'audio') songs++;
      changed = true;
    }
    const up = want.filter(([d, n]) => have[d].has(n) && !remote.has(d + '/' + n));
    let sent = 0;
    for (const [k, [d, n, label]] of up.entries()) {
      const f = await DB.file(n, d);
      if (f.size > MAX) continue;
      say(`Uploading ${k + 1} of ${up.length}: ${label}`, k / up.length);
      if (!upl.has(n)) upl.set(n, (await post('/git/blobs', { content: await b64(f), encoding: 'base64' })).sha);
      entries.push({ path: d + '/' + n, mode: '100644', type: 'blob', sha: upl.get(n) });
      if (d === 'audio') sent++;
    }
    for (const t of S.tracks.values()) if (t.deleted && remote.has('audio/' + t.id + '.' + t.ext)) entries.push({ path: 'audio/' + t.id + '.' + t.ext, mode: '100644', type: 'blob', sha: null });
    for (const a of S.albums.values()) if (a.deleted) for (const n of [a.id + '-320.jpg', a.id + '-800.jpg']) if (remote.has('covers/' + n)) entries.push({ path: 'covers/' + n, mode: '100644', type: 'blob', sha: null });
    for (const p of remote.keys()) { const h = p.match(/^covers\/t([0-9a-f]+)-\d+\.jpg$/)?.[1]; if (h && !arts.has(h)) entries.push({ path: p, mode: '100644', type: 'blob', sha: null }); }

    // 4. meta + commit
    const meta = metaJSON(), msha = await gitsha(enc.encode(meta));
    if (m?.sha !== msha) entries.push({ path: 'meta.json', mode: '100644', type: 'blob', content: meta });
    if (entries.length) {
      say('Saving to GitHub');
      const tree = (await post('/git/trees', { base_tree: base, tree: entries })).sha;
      const c = (await post('/git/commits', { message: `sync from ${cfg.host}`, tree, parents: [head] })).sha;
      await post(`/git/refs/heads/${br}`, { sha: c }, 'PATCH');
    }
    Object.assign(seen, mine, { 'meta.json': msha });
    await DB.kvset('seen', seen);
    let size = 0;
    for (const [p, e] of remote) if (!p.startsWith('plays/')) size += e.size || 0;
    cfg.rsize = size; cfg.synced = Date.now(); save();
    return { down: songs, up: sent, bad, changed };
  }

  async function run(say, hooks) {
    for (let i = 0; ; i++) {
      try { return await once(say, hooks); }
      catch (e) { if (e.status !== 422 || i > 2) throw e; say('Library changed on another device, merging again'); }
    }
  }
  return { run };
})();
