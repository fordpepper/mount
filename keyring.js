'use strict';
// mount.keyring: sync settings sealed with a password (PBKDF2-SHA256 600k -> AES-GCM-256).
const Keyring = (() => {
  const ITER = 600000, enc = new TextEncoder();
  const b64 = u => btoa(String.fromCharCode(...u)), unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  async function key(pw, salt, iter) {
    const base = await crypto.subtle.importKey('raw', enc.encode(pw), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iter }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }
  async function seal(obj, pw) {
    const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
    const data = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await key(pw, salt, ITER), enc.encode(JSON.stringify(obj))));
    return JSON.stringify({ mount: 'keyring', v: 1, iter: ITER, salt: b64(salt), iv: b64(iv), data: b64(data) });
  }
  async function open(text, pw) {
    let f;
    try { f = JSON.parse(text); } catch { throw new Error('This is not a keyring file.'); }
    if (f.mount !== 'keyring') throw new Error('This is not a keyring file.');
    try {
      const out = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(f.iv) }, await key(pw, unb64(f.salt), f.iter), unb64(f.data));
      return JSON.parse(new TextDecoder().decode(out));
    } catch { throw new Error('Wrong password. The keyring was not changed.'); }
  }
  return { seal, open };
})();
