'use strict';
// IndexedDB for tracks / albums / plays / kv, OPFS for audio and cover files.
const DB = (() => {
  let db; const dirs = {};
  const req = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  async function open() {
    const r = indexedDB.open('mount', 1);
    r.onupgradeneeded = () => {
      for (const s of ['tracks', 'albums', 'plays']) r.result.createObjectStore(s, { keyPath: 'id' });
      r.result.createObjectStore('kv');
    };
    db = await req(r);
    const root = await navigator.storage.getDirectory();
    for (const d of ['audio', 'covers']) dirs[d] = await root.getDirectoryHandle(d, { create: true });
  }
  const store = (s, m) => db.transaction(s, m).objectStore(s);
  const all = s => req(store(s, 'readonly').getAll());
  function put(s, v) {
    const t = db.transaction(s, 'readwrite'), o = t.objectStore(s);
    for (const x of [].concat(v)) o.put(x);
    return new Promise((ok, no) => { t.oncomplete = ok; t.onerror = t.onabort = () => no(t.error); });
  }
  const kvget = k => req(store('kv', 'readonly').get(k));
  const kvset = (k, v) => req(store('kv', 'readwrite').put(v, k));

  const file = async (n, d = 'audio') => (await dirs[d].getFileHandle(n)).getFile();
  async function write(n, data, d = 'audio') {
    const w = await (await dirs[d].getFileHandle(n, { create: true })).createWritable();
    if (data instanceof ReadableStream) await data.pipeTo(w);
    else { await w.write(data); await w.close(); }
  }
  const remove = (n, d = 'audio') => dirs[d].removeEntry(n).catch(() => {});
  async function names(d = 'audio') { const s = new Set(); for await (const k of dirs[d].keys()) s.add(k); return s; }
  return { open, all, put, kvget, kvset, file, write, remove, names };
})();
