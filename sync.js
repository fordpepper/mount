'use strict';
// GitHub sync. Repo layout:
//   audio/<sha256>.<ext>         content-addressed audio, never conflicts
//   meta.json                    tracks, lists, devices; merged per record, newest mtime wins
//   plays/<device>/<year>.jsonl  each device only writes its own files
const Sync = (() => {
  const MAX = 100e6, upl = new Map();
  async function gh(path, opt = {}, raw) {
    const r = await fetch('https://api.github.com/repos/' + cfg.repo + path, {
      ...opt, cache: 'no-store',
      headers: { Authorization: 'Bearer ' + cfg.token, Accept: raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json', ...(opt.body ? { 'Content-Type': 'application/json' } : {}) },
    });
    if (!r.ok) {
      const e = new Error(`${r.status} ${(await r.json().catch(() => ({}))).message || r.statusText}`);
      e.status = r.status; throw e;
    }
    return raw ? r : r.json();
  }
  const post = (p, body, method = 'POST') => gh(p, { method, body: JSON.stringify(body) });
  const enc = new TextEncoder();
  async function gitsha(bytes) {
    const h = enc.encode(`blob ${bytes.length}\0`), a = new Uint8Array(h.length + bytes.length);
    a.set(h); a.set(bytes, h.length);
    return hex(await crypto.subtle.digest('SHA-1', a));
  }
  const b64 = f => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result.split(',')[1]); r.onerror = () => no(r.error); r.readAsDataURL(f); });
  const mb = n => (n / 1e6).toFixed(1);

  // newest mtime wins; returns ids that changed locally
  function merge(local, remote = {}) {
    const ch = [];
    for (const [id, r] of Object.entries(remote)) {
      const l = local.get(id);
      if (!l || r.mtime > l.mtime) { local.set(id, l && l.cover && !r.deleted ? { ...r, cover: l.cover } : r); ch.push(id); }
    }
    return ch;
  }
  function metaJSON() {
    const o = m => Object.fromEntries([...m].sort((a, b) => a[0] < b[0] ? -1 : 1).map(([k, v]) => { const { cover, ...r } = v; return [k, r]; }));
    return JSON.stringify({ v: 1, tracks: o(S.tracks), lists: o(S.lists), devs: o(new Map(Object.entries(S.devs))) });
  }

  async function once(out) {
    out('connecting to github.com/' + cfg.repo + ' ...');
    const br = (await gh('')).default_branch;
    let head;
    try { head = (await gh(`/git/ref/heads/${br}`)).object.sha; }
    catch (e) {
      if (e.status !== 409 && e.status !== 404) throw e;
      out('empty repository, writing first commit');
      await post('/contents/README.md', { message: 'init', content: btoa('tuxtape sync data\n'), branch: br }, 'PUT');
      head = (await gh(`/git/ref/heads/${br}`)).object.sha;
    }
    const base = (await gh(`/git/commits/${head}`)).tree.sha;
    const remote = new Map((await gh(`/git/trees/${base}?recursive=1`)).tree.filter(e => e.type === 'blob').map(e => [e.path, e]));
    const seen = (await DB.kvget('seen')) || {}, entries = [], text = async sha => (await gh(`/git/blobs/${sha}`, {}, 1)).text();

    // 1. meta
    const m = remote.get('meta.json');
    if (m && seen['meta.json'] !== m.sha) {
      const r = JSON.parse(await text(m.sha));
      const ch = merge(S.tracks, r.tracks);
      await DB.put('tracks', ch.map(id => S.tracks.get(id)));
      await DB.put('lists', merge(S.lists, r.lists).map(id => S.lists.get(id)));
      const devs = new Map(Object.entries(S.devs));
      if (merge(devs, r.devs).length) { S.devs = Object.fromEntries(devs); await DB.kvset('devs', S.devs); }
      for (const id of ch) { const t = S.tracks.get(id); if (t.deleted) DB.remove(t.id + '.' + t.ext); }
      out(`meta: ${ch.length} track change(s) pulled`);
    }

    // 2. plays from every device
    let pulled = 0;
    for (const [p, e] of remote) {
      if (!p.startsWith('plays/') || seen[p] === e.sha) continue;
      const add = [];
      for (const l of (await text(e.sha)).split('\n')) {
        if (!l) continue;
        const r = JSON.parse(l), have = S.pids.get(r.id);
        if (!have) { S.plays.push(r); S.pids.set(r.id, r); add.push(r); }
        else if (r.ms > have.ms) { Object.assign(have, r); add.push(have); }
      }
      if (add.length) await DB.put('plays', add);
      pulled += add.length; seen[p] = e.sha;
    }
    if (pulled) { invalidate(); out(`plays: ${pulled} pulled`); }
    const years = {};
    for (const p of S.plays) if (p.d === cfg.dev) (years[new Date(p.s).getFullYear()] ||= []).push(p);
    const mine = {};
    for (const [y, ps] of Object.entries(years)) {
      const path = `plays/${cfg.dev}/${y}.jsonl`;
      const body = ps.sort((a, b) => a.s - b.s).map(p => JSON.stringify({ id: p.id, t: p.t, d: p.d, s: p.s, ms: Math.round(p.ms), c: p.c, k: p.k })).join('\n') + '\n';
      const sha = await gitsha(enc.encode(body));
      if (remote.get(path)?.sha !== sha) entries.push({ path, mode: '100644', type: 'blob', content: body });
      mine[path] = sha;
    }

    // 3. audio down
    const have = await DB.names(), live = [...S.tracks.values()].filter(t => !t.deleted);
    const down = live.filter(t => !have.has(t.id + '.' + t.ext) && remote.has('audio/' + t.id + '.' + t.ext));
    let bad = 0;
    for (const [k, t] of down.entries()) {
      const n = t.id + '.' + t.ext, e = remote.get('audio/' + n), r = await gh(`/git/blobs/${e.sha}`, {}, 1);
      let got = 0, last = 0;
      const tag = `down ${k + 1}/${down.length} ${t.artist} - ${t.title}`;
      await DB.write(n, r.body.pipeThrough(new TransformStream({ transform(c, ctl) {
        got += c.length; ctl.enqueue(c);
        if (got - last > 256e3) { last = got; out(`${tag} ${bar(got / e.size, 16)} ${mb(got)}/${mb(e.size)} MB`, 1); }
      } })));
      const f = await DB.file(n);
      if (f.size !== e.size) { bad++; await DB.remove(n); out(`${tag}: incomplete, will retry next sync`); continue; }
      out(`${tag} ${bar(1, 16)} ${mb(e.size)} MB`, 1);
      if (!t.cover) { t.cover = await cover(Tags.read(await f.arrayBuffer()).pic); await DB.put('tracks', t); }
    }

    // 4. audio up
    const up = live.filter(t => have.has(t.id + '.' + t.ext) && !remote.has('audio/' + t.id + '.' + t.ext));
    for (const [k, t] of up.entries()) {
      const n = t.id + '.' + t.ext, f = await DB.file(n), tag = `up ${k + 1}/${up.length} ${t.artist} - ${t.title} ${mb(f.size)} MB`;
      if (f.size > MAX) { out(`${tag}: over GitHub's 100 MB limit, stays on this device`); continue; }
      out(tag + ' ...');
      if (!upl.has(n)) upl.set(n, (await post('/git/blobs', { content: await b64(f), encoding: 'base64' })).sha);
      out(tag + ' ok', 1);
      entries.push({ path: 'audio/' + n, mode: '100644', type: 'blob', sha: upl.get(n) });
    }
    for (const t of S.tracks.values()) if (t.deleted && remote.has('audio/' + t.id + '.' + t.ext))
      entries.push({ path: 'audio/' + t.id + '.' + t.ext, mode: '100644', type: 'blob', sha: null });

    // 5. meta up + commit
    const meta = metaJSON(), msha = await gitsha(enc.encode(meta));
    if (m?.sha !== msha) entries.push({ path: 'meta.json', mode: '100644', type: 'blob', content: meta });
    if (entries.length) {
      out(`commit: ${entries.length} file(s)`);
      const tree = (await post('/git/trees', { base_tree: base, tree: entries })).sha;
      const c = (await post('/git/commits', { message: `sync from ${cfg.host}`, tree, parents: [head] })).sha;
      await post(`/git/refs/heads/${br}`, { sha: c }, 'PATCH');
    }
    Object.assign(seen, mine, { 'meta.json': msha });
    await DB.kvset('seen', seen);
    let size = 0;
    for (const [p, e] of remote) if (p.startsWith('audio/')) size += e.size || 0;
    cfg.rsize = size; cfg.synced = Date.now(); save();
    return { down: down.length - bad, up: up.length, bad };
  }

  async function run(out) {
    for (let i = 0; ; i++) {
      try { return await once(out); }
      catch (e) { if (e.status !== 422 || i > 2) throw e; out('remote moved while syncing, merging again'); }
    }
  }
  return { run };
})();
