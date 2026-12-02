'use strict';
// Tiny tag reader: ID3v2.2-2.4 / ID3v1, FLAC, Ogg Vorbis/Opus, MP4/M4A.
const Tags = (() => {
  const L1 = new TextDecoder('latin1'), U8 = new TextDecoder(), U16 = new TextDecoder('utf-16le'), U16B = new TextDecoder('utf-16be');
  const be = (b, i, n) => { let v = 0; for (let k = 0; k < n; k++) v = v * 256 + b[i + k]; return v; };
  const ss = (b, i) => (b[i] & 127) << 21 | (b[i + 1] & 127) << 14 | (b[i + 2] & 127) << 7 | (b[i + 3] & 127);
  const asc = (b, i, n) => L1.decode(b.subarray(i, i + n));
  const F = { TIT2: 'title', TT2: 'title', TPE1: 'artist', TP1: 'artist', TALB: 'album', TAL: 'album', TPE2: 'aa', TP2: 'aa',
    TYER: 'year', TYE: 'year', TDRC: 'year', TRCK: 'track', TRK: 'track',
    TITLE: 'title', ARTIST: 'artist', ALBUM: 'album', ALBUMARTIST: 'aa', DATE: 'year', YEAR: 'year', TRACKNUMBER: 'track',
    '©nam': 'title', '©ART': 'artist', '©alb': 'album', aART: 'aa', '©day': 'year', trkn: 'track', covr: 'pic' };
  const set = (t, k, v) => { if (k && v && !t[k]) t[k] = v; };

  function str(b, enc) {
    let s;
    if (enc === 1) s = b[0] === 0xFE && b[1] === 0xFF ? U16B.decode(b.subarray(2)) : U16.decode(b[0] === 0xFF && b[1] === 0xFE ? b.subarray(2) : b);
    else s = (enc === 2 ? U16B : enc === 3 ? U8 : L1).decode(b);
    return s.split('\0')[0].trim();
  }
  function term(b, i, enc) {
    if (enc === 1 || enc === 2) { for (; i + 1 < b.length; i += 2) if (!b[i] && !b[i + 1]) return i + 2; return b.length; }
    const j = b.indexOf(0, i); return j < 0 ? b.length : j + 1;
  }
  function id3(b, t) {
    const ver = b[3], end = 10 + ss(b, 6), n = ver === 2 ? 3 : 4, h = ver === 2 ? 6 : 10;
    let i = 10;
    if (b[5] & 0x40) i += ver === 4 ? ss(b, 10) : be(b, 10, 4) + 4;
    while (i + h < end && b[i]) {
      const id = asc(b, i, n), sz = ver === 2 ? be(b, i + 3, 3) : ver === 4 ? ss(b, i + 4) : be(b, i + 4, 4);
      const d = b.subarray(i + h, i + h + sz);
      i += h + sz;
      if (id === 'APIC' || id === 'PIC') {
        if (t.pic) continue;
        const enc = d[0]; let j, mime;
        if (id === 'PIC') { mime = 'image/' + asc(d, 1, 3).toLowerCase().replace('jpg', 'jpeg'); j = 4; }
        else { j = d.indexOf(0, 1); mime = asc(d, 1, j - 1); j++; }
        t.pic = { mime: mime || 'image/jpeg', data: d.subarray(term(d, j + 1, enc)) };
      } else if (F[id] && sz > 1) set(t, F[id], str(d.subarray(1), d[0]));
    }
    return end;
  }
  function flacPic(d, t) {
    if (t.pic) return;
    const dv = new DataView(d.buffer, d.byteOffset, d.length); let j = 4;
    const ml = dv.getUint32(j); j += 4; const mime = asc(d, j, ml); j += ml;
    j += 4 + dv.getUint32(j) + 16; const dl = dv.getUint32(j); j += 4;
    t.pic = { mime, data: d.subarray(j, j + dl) };
  }
  function vorbis(d, t) {
    const dv = new DataView(d.buffer, d.byteOffset, d.length);
    let j = 4 + dv.getUint32(0, true); const n = dv.getUint32(j, true); j += 4;
    for (let k = 0; k < n && j + 4 <= d.length; k++) {
      const l = dv.getUint32(j, true); j += 4;
      const s = U8.decode(d.subarray(j, j + l)); j += l;
      const e = s.indexOf('='), key = s.slice(0, e).toUpperCase(), v = s.slice(e + 1);
      if (key === 'METADATA_BLOCK_PICTURE') { try { flacPic(Uint8Array.from(atob(v), c => c.charCodeAt(0)), t); } catch {} }
      else set(t, F[key], v.trim());
    }
  }
  function flac(b, t, i) {
    for (let last = 0; !last && i + 4 <= b.length;) {
      last = b[i] & 128; const type = b[i] & 127, len = be(b, i + 1, 3), d = b.subarray(i + 4, i + 4 + len);
      i += 4 + len;
      if (type === 4) vorbis(d, t); else if (type === 6) flacPic(d, t);
    }
  }
  function ogg(b, t, i) {
    const packets = []; let cur = [];
    while (packets.length < 2 && i + 27 <= b.length && asc(b, i, 4) === 'OggS') {
      const segs = b[i + 26]; let j = i + 27 + segs;
      for (let s = 0; s < segs; s++) {
        const l = b[i + 27 + s]; cur.push(b.subarray(j, j + l)); j += l;
        if (l < 255) { packets.push(cur); cur = []; }
      }
      i = j;
    }
    if (packets.length < 2) return;
    const parts = packets[1], d = new Uint8Array(parts.reduce((a, p) => a + p.length, 0));
    parts.reduce((o, p) => (d.set(p, o), o + p.length), 0);
    if (asc(d, 1, 6) === 'vorbis') vorbis(d.subarray(7), t);
    else if (asc(d, 0, 8) === 'OpusTags') vorbis(d.subarray(8), t);
  }
  function mp4(b, t) {
    const dv = new DataView(b.buffer, b.byteOffset, b.length);
    const walk = (s, e) => {
      while (s + 8 <= e) {
        let sz = dv.getUint32(s), h = 8; const ty = asc(b, s + 4, 4);
        if (sz === 1) { sz = Number(dv.getBigUint64(s + 8)); h = 16; } else if (sz === 0) sz = e - s;
        if (sz < h) return;
        const ce = Math.min(s + sz, e);
        if (ty === 'moov' || ty === 'udta' || ty === 'ilst') walk(s + h, ce);
        else if (ty === 'meta') walk(s + h + (asc(b, s + h + 4, 4) === 'hdlr' ? 0 : 4), ce);
        else if (F[ty] && asc(b, s + h + 4, 4) === 'data') {
          const v = b.subarray(s + h + 16, Math.min(s + h + dv.getUint32(s + h), ce)), dt = dv.getUint32(s + h + 8) & 0xffffff;
          if (ty === 'covr') { if (!t.pic) t.pic = { mime: dt === 14 ? 'image/png' : 'image/jpeg', data: v }; }
          else if (ty === 'trkn') set(t, 'track', String(v[2] << 8 | v[3]));
          else set(t, F[ty], U8.decode(v).trim());
        }
        s += sz;
      }
    };
    walk(0, b.length);
  }

  function read(buf, name = '') {
    const b = new Uint8Array(buf), t = {};
    try {
      let i = 0;
      if (asc(b, 0, 3) === 'ID3') i = id3(b, t);
      const m = asc(b, i, 4);
      if (m === 'fLaC') flac(b, t, i + 4);
      else if (m === 'OggS') ogg(b, t, i);
      else if (asc(b, 4, 4) === 'ftyp') mp4(b, t);
      const v1 = b.length - 128;
      if (!t.title && v1 > 0 && asc(b, v1, 3) === 'TAG') {
        const f = (o, n) => L1.decode(b.subarray(v1 + o, v1 + o + n)).split('\0')[0].trim();
        set(t, 'title', f(3, 30)); set(t, 'artist', f(33, 30)); set(t, 'album', f(63, 30)); set(t, 'year', f(93, 4));
      }
    } catch {}
    let base = name.replace(/\.[^.]+$/, '').replace(/_/g, ' ').replace(/^\d{1,3}[\s.\-]+/, '').trim();
    if (!t.title) {
      const p = base.split(' - ');
      if (p.length > 1) { set(t, 'artist', p[0].trim()); t.title = p.slice(1).join(' - ').trim(); } else t.title = base || 'untitled';
    }
    t.artist = t.artist || t.aa || 'unknown';
    t.year = (t.year || '').slice(0, 4);
    t.track = parseInt(t.track) || 0;
    return t;
  }
  return { read };
})();
