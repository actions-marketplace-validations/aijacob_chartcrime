// Open Packaging: the zip layout shared by Word, Excel and PowerPoint files.
import { decodeXml } from './bytes.js';
import { Zip } from './zip.js';
import { attr } from './xml.js';

const norm = (base, target) => {
  if (target.startsWith('/')) return target.slice(1);
  const out = base.split('/').slice(0, -1);
  for (const p of target.split('/')) {
    if (p === '..') out.pop();
    else if (p !== '.' && p !== '') out.push(p);
  }
  return out.join('/');
};
const relsPath = (part) => {
  const i = part.lastIndexOf('/');
  return `${part.slice(0, i + 1)}_rels/${part.slice(i + 1)}.rels`;
};

export class Package {
  constructor(bytes) { this.zip = Zip.read(bytes); this.relCache = new Map(); }

  names(re) { const n = this.zip.names(), any = re && new RegExp(re.source, 'i'); return any ? n.filter((x) => any.test(x)) : n; }
  has(p) { return this.zip.has(p); }
  text(p) { const b = this.zip.get(p); return b ? decodeXml(b) : ''; }
  bytes(p) { return this.zip.get(p); }
  set(p, data) { this.zip.set(p, data); if (p.endsWith('.rels')) this.relCache.clear(); }

  /** Relationships of a part: [{id, type, target, path, external}] */
  rels(part) {
    const p = part === '' ? '_rels/.rels' : relsPath(part);
    if (!this.relCache.has(p)) {
      const list = [];
      for (const m of this.text(p).matchAll(/<(?:\w+:)?Relationship\s((?:[^>"']|"[^"]*"|'[^']*')*?)\/?>/g)) {
        const target = attr(m[1], 'Target') ?? '', external = attr(m[1], 'TargetMode') === 'External';
        list.push({ id: attr(m[1], 'Id'), type: (attr(m[1], 'Type') ?? '').split('/').pop(), target, external, path: external ? null : ((q) => this.zip.key(q) ?? q)(norm(part, target.split('#')[0])) });
      }
      this.relCache.set(p, list);
    }
    return this.relCache.get(p);
  }

  /** The main document part, found the proper way through the root relationships. */
  main() { return this.rels('').find((r) => r.type === 'officeDocument')?.path; }

  write() { return this.zip.write(); }
}
