'use strict';
// IndexedDB for tracks / plays / lists / kv, OPFS for the audio files.
const DB = (() => {
  let db, dir;
  const req = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  const done = t => new Promise((ok, no) => { t.oncomplete = ok; t.onerror = t.onabort = () => no(t.error); });
  async function open() {
    const r = indexedDB.open('tuxtape', 1);
    r.onupgradeneeded = () => {
      for (const s of ['tracks', 'plays', 'lists']) r.result.createObjectStore(s, { keyPath: 'id' });
      r.result.createObjectStore('kv');
    };
    db = await req(r);
    dir = await (await navigator.storage.getDirectory()).getDirectoryHandle('audio', { create: true });
  }
  const store = (s, m) => db.transaction(s, m).objectStore(s);
  const all = s => req(store(s, 'readonly').getAll());
  function put(s, v) {
    const t = db.transaction(s, 'readwrite'), o = t.objectStore(s);
    for (const x of [].concat(v)) o.put(x);
    return done(t);
  }
  const kvget = k => req(store('kv', 'readonly').get(k));
  const kvset = (k, v) => req(store('kv', 'readwrite').put(v, k));

  const file = async n => (await dir.getFileHandle(n)).getFile();
  async function write(n, data) {
    const w = await (await dir.getFileHandle(n, { create: true })).createWritable();
    if (data instanceof ReadableStream) await data.pipeTo(w);
    else { await w.write(data); await w.close(); }
  }
  const remove = n => dir.removeEntry(n).catch(() => {});
  async function names() { const s = new Set(); for await (const k of dir.keys()) s.add(k); return s; }
  return { open, all, put, kvget, kvset, file, write, remove, names };
})();
