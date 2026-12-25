import { TooBig, spend } from './inflate.js';

// A small lossless XML tree. Attributes stay as raw text, so an untouched node serialises back byte for byte.
// Every lookup goes by local name, because producers pick their own prefixes (c:chart, chart, ns0:chart).

const ENT = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };
export const unescapeXml = (s) => !s.includes('&') ? s : s.replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, e) => {
  if (e[0] !== '#') return ENT[e] ?? m;
  const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
  return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : '';
});

const TOKEN = /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<\?[\s\S]*?\?>|<![^>]*>|<\/([^\s>]+)\s*>|<([^\s/>]+)((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)>|[^<]+/g;
const MAX_NODES = 5e6;

export const parseXml = (src) => {
  const root = { name: '#root', local: '#root', attrs: '', children: [], parent: null };
  let cur = root, count = 0;
  for (const m of src.matchAll(TOKEN)) {
    if (++count > MAX_NODES) throw new TooBig('This file has too many parts');
    if (m[2]) {
      const el = { name: m[2], local: m[2].slice(m[2].indexOf(':') + 1), attrs: m[3], children: [], parent: cur, short: !!m[4] };
      cur.children.push(el);
      if (!m[4]) cur = el;
    } else if (m[1]) {
      if (cur.name === m[1]) cur = cur.parent;
      else { // mismatched close tag: climb to the matching ancestor if there is one
        let p = cur;
        while (p && p.name !== m[1]) p = p.parent;
        if (p && p.parent) cur = p.parent;
      }
    } else cur.children.push({ text: m[0], parent: cur });
  }
  spend('nodes', count);
  return root;
};

export const serialize = (root) => {
  const out = [], todo = [root];
  while (todo.length) {
    const n = todo.pop();
    if (typeof n === 'string') out.push(n);
    else if (n.text !== undefined) out.push(n.text);
    else if (!n.children.length && n.short) out.push(`<${n.name}${n.attrs}/>`);
    else {
      if (n.name !== '#root') { out.push(`<${n.name}${n.attrs}>`); todo.push(`</${n.name}>`); }
      for (let i = n.children.length - 1; i >= 0; i--) todo.push(n.children[i]);
    }
  }
  return out.join('');
};

const ATTR = new Map();
export const attr = (n, name) => {
  const src = typeof n === 'string' ? n : n?.attrs ?? '';
  if (!src) return undefined;
  let re = ATTR.get(name);
  if (!re) ATTR.set(name, (re = new RegExp(`(?:^|\\s)(?:\\w+:)?${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`)));
  const m = re.exec(src), v = m?.[1] ?? m?.[2];
  return v?.includes('&') ? unescapeXml(v) : v;
};

export const kids = (n, ...names) => (n?.children ?? []).filter((c) => names.includes(c.local));
export const kid = (n, ...path) => {
  for (const name of path) n = n?.children?.find((c) => c.local === name);
  return n;
};
/** Every descendant with this local name, in document order. */
export const find = (n, name) => {
  const out = [], todo = [...(n?.children ?? [])].reverse();
  while (todo.length) {
    const x = todo.pop();
    if (x.text !== undefined) continue;
    if (x.local === name) out.push(x);
    for (let i = x.children.length - 1; i >= 0; i--) todo.push(x.children[i]);
  }
  return out;
};
export const textOf = (n) => (!n ? '' : n.text !== undefined ? (n.text.startsWith('<![CDATA[') ? n.text.slice(9, -3) : n.text[0] === '<' ? '' : unescapeXml(n.text)) : n.children.map(textOf).join(''));
/** Drawing text keeps its line breaks as separate paragraphs. */
export const paragraphs = (n) => find(n, 'p').map((p) => find(p, 't').map(textOf).join('')).join(' ').replace(/\s+/g, ' ').trim();

export const detach = (n) => {
  const i = n?.parent?.children.indexOf(n) ?? -1;
  if (i >= 0) n.parent.children.splice(i, 1);
};
