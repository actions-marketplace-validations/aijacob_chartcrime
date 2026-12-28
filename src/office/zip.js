import { view, latin1, utf8, toUtf8, concat, crc32, lastIndexOf } from './bytes.js';
import { inflateRaw, deflateRaw, TooBig } from './inflate.js';

const MAX_TOTAL = 2 ** 31; // 2 GB unpacked. Decks with video get large, but only the parts that are needed are opened.

/** Zip64 keeps sizes in eight bytes. No real one needs more than a JavaScript number can hold. */
const big = (v, at) => v.getUint32(at, true) + v.getUint32(at + 4, true) * 2 ** 32;

export class Zip {
  constructor() { this.entries = new Map(); this.index = null; }

  /** Part names inside Office files are not case sensitive. */
  key(name) {
    if (this.entries.has(name)) return name;
    if (!this.index) { this.index = new Map(); for (const n of this.entries.keys()) this.index.set(n.toLowerCase(), n); }
    return this.index.get(name.toLowerCase());
  }

  static read(bytes) {
    const v = view(bytes), zip = new Zip();
    const end = lastIndexOf(bytes, 'PK\x05\x06');
    if (end < 0) throw new Error('This zip file is damaged: its index is missing');
    if (end + 22 > bytes.length) throw new Error('This zip file is damaged: its index is cut off');
    let count = v.getUint16(end + 10, true), at = v.getUint32(end + 16, true);
    let size = v.getUint32(end + 12, true), last = end;
    // Zip64: some programs always write the long form, also for small files.
    if (end >= 20 && v.getUint32(end - 20, true) === 0x07064b50) {
      const far = big(v, end - 12);
      if (!(far + 56 <= end) || v.getUint32(far, true) !== 0x06064b50) throw new Error('This zip file is damaged: its index is missing');
      const long = [big(v, far + 32), big(v, far + 40), big(v, far + 48)];
      // Two indexes that disagree could show one chart to this and another to Office.
      if ([[count, 0xffff], [size, 0xffffffff], [at, 0xffffffff]].some(([x, full], i) => x !== full && x !== long[i])) throw new Error('This zip file is damaged: it has two different indexes');
      [count, size, at] = long; last = far;
    }
    if (at === 0xffffffff || count === 0xffff) throw new Error('This zip file is damaged: its index is missing');
    // Some files have junk in front of the archive, which shifts every offset.
    const shift = last - size - at;
    const base = shift > 0 && at + 4 <= bytes.length && v.getUint32(at, true) !== 0x02014b50 ? shift : 0;
    at += base;
    const seen = new Set();
    let total = 0;
    while (count-- > 0 && at + 46 <= bytes.length && v.getUint32(at, true) === 0x02014b50) {
      const flags = v.getUint16(at + 8, true), nlen = v.getUint16(at + 28, true);
      const raw = bytes.subarray(at + 46, at + 46 + nlen);
      const name = (flags & 0x800 ? utf8(raw) : /[^\x00-\x7f]/.test(latin1(raw)) ? utf8(raw) : latin1(raw)).replace(/\\/g, '/');
      const e = {
        name, method: v.getUint16(at + 10, true), locked: !!(flags & 1),
        time: v.getUint16(at + 12, true), date: v.getUint16(at + 14, true), crc: v.getUint32(at + 16, true),
        csize: v.getUint32(at + 20, true), size: v.getUint32(at + 24, true),
        offset: v.getUint32(at + 42, true), src: bytes, data: null,
      };
      // The long sizes sit in an extra field, only for the ones that did not fit.
      for (let x = at + 46 + nlen, stop = Math.min(x + v.getUint16(at + 30, true), bytes.length); x + 4 <= stop;) {
        const field = v.getUint16(x, true), to = Math.min(stop, x + 4 + v.getUint16(x + 2, true));
        if (field === 1) { let y = x + 4; for (const k of ['size', 'csize', 'offset']) if (e[k] === 0xffffffff && y + 8 <= to) { e[k] = big(v, y); y += 8; } }
        x += 4 + v.getUint16(x + 2, true);
      }
      e.offset += base;
      total += e.size;
      if (total > MAX_TOTAL) throw new TooBig('This archive unpacks to more than 2 GB');
      // Programs disagree about which of two parts with one name counts, so one of them could hide the other.
      const key = name.toLowerCase();
      if (seen.has(key) && !name.endsWith('/')) throw new Error('This file holds two parts with the same name');
      seen.add(key);
      zip.entries.set(name, e);
      at += 46 + nlen + v.getUint16(at + 30, true) + v.getUint16(at + 32, true);
    }
    return zip;
  }

  names() { return [...this.entries.keys()]; }
  has(name) { return this.key(name) !== undefined; }

  get(name) {
    const e = this.entries.get(this.key(name));
    if (!e) return null;
    if (!e.data) {
      if (e.locked) throw new Error('This archive is password protected');
      const raw = this.raw(e);
      if (e.method === 0) e.data = raw;
      else if (e.method === 8) e.data = inflateRaw(raw, e.size, Math.max(e.size, 1024));
      else throw new Error(`Unsupported zip compression in ${name}`);
    }
    return e.data;
  }

  set(name, data) {
    name = this.key(name) ?? name;
    this.index = null;
    const old = this.entries.get(name);
    this.entries.set(name, { name, data: typeof data === 'string' ? toUtf8(data) : data, method: old ? old.method : 8 });
  }

  /** Bytes of an untouched entry exactly as they sit in the original file. */
  raw(e) {
    const v = view(e.src);
    if (e.offset + 30 > e.src.length || v.getUint32(e.offset, true) !== 0x04034b50) throw new Error(`Damaged zip entry: ${e.name}`);
    const s = e.offset + 30 + v.getUint16(e.offset + 26, true) + v.getUint16(e.offset + 28, true);
    return e.src.subarray(s, s + e.csize);
  }

  /** Write the archive again. Parts nobody changed are copied over byte for byte. */
  async write() {
    for (const e of this.entries.values()) {
      if (e.locked) throw new Error('This file has a locked part, so it cannot be copied safely');
      if (/^[\\/]|^[a-z]:|(^|[\\/])\.\.([\\/]|$)/i.test(e.name)) throw new Error('This file has a part that points outside of itself, so it was not copied');
    }
    const parts = [], dir = [];
    let at = 0;
    for (const e of this.entries.values()) {
      const name = toUtf8(e.name);
      let body, method, crc, size, time = 0, date = 0x21;
      if (e.src) ({ method, size, crc, time, date } = e, body = this.raw(e));
      else {
        size = e.data.length; crc = crc32(e.data); body = e.data; method = 0;
        const packed = await deflateRaw(e.data);
        if (packed.length < size) { body = packed; method = 8; }
      }
      const head = new Uint8Array(30 + name.length), h = view(head);
      h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x800, true);
      h.setUint16(8, method, true); h.setUint16(10, time, true); h.setUint16(12, date, true);
      h.setUint32(14, crc, true); h.setUint32(18, body.length, true); h.setUint32(22, size, true);
      h.setUint16(26, name.length, true); head.set(name, 30);
      const c = new Uint8Array(46 + name.length), d = view(c);
      d.setUint32(0, 0x02014b50, true); d.setUint16(4, 20, true);
      c.set(head.subarray(4, 30), 6);
      d.setUint32(42, at, true); c.set(name, 46);
      parts.push(head, body); dir.push(c);
      at += head.length + body.length;
    }
    const cd = concat(dir), tail = new Uint8Array(22), t = view(tail);
    t.setUint32(0, 0x06054b50, true); t.setUint16(8, dir.length, true); t.setUint16(10, dir.length, true);
    t.setUint32(12, cd.length, true); t.setUint32(16, at, true);
    return concat([...parts, cd, tail]);
  }
}
