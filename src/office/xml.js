import { TooBig, spend } from './inflate.js';

// A small lossless XML tree. Attributes stay as raw text, so an untouched node serialises back byte for byte.
// Every lookup goes by local name, because producers pick their own prefixes (c:chart, chart, ns0:chart).

const ENT = new Map([['lt', '<'], ['gt', '>'], ['amp', '&'], ['quot', '"'], ['apos', "'"]]);
export const unescapeXml = (s) => !s.includes('&') ? s : s.replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, e) => {
  if (e[0] !== '#') return ENT.get(e) ?? m;
  const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
  return n > 0 && n < 0x110000 && !(n >= 0xd800 && n < 0xe000) ? String.fromCodePoint(n) : '';
});

// Everything below reads its input once, from left to right. A pattern that starts over at every "<" takes a
// minute for a file of a few kilobytes that was made for the purpose, so broken markup ends the search instead.
const MAX_NODES = 4e6;

/** Where a tag ends: the index of ">", -1 when it never does, or -2 - i when another "<" comes first at i. */
const tagEnd = (src, i) => {
  for (; i < src.length; i++) {
    const c = src.charCodeAt(i);
    if (c === 62) return i;
    if (c === 60) return -2 - i;
    if (c === 34 || c === 39) { i = src.indexOf(c === 34 ? '"' : "'", i + 1); if (i < 0) return -1; }
  }
  return -1;
};

/** The attributes of every <name ...>, whatever its prefix. */
export function* tags(src, name) {
  for (const t of opens(src, name)) yield t.attrs;
}
function* opens(src, name) {
  const open = new RegExp(`<((?:[\\w.-]+:)?)${name}(?=[\\s/>])`, 'g');
  for (let m; (m = open.exec(src));) {
    const end = tagEnd(src, open.lastIndex);
    if (end === -1) return;
    if (end < 0) { open.lastIndex = -2 - end; continue; }
    const short = src[end - 1] === '/', t = { attrs: src.slice(open.lastIndex, short ? end - 1 : end), short, prefix: m[1], end: end + 1, next: end + 1 };
    yield t;
    open.lastIndex = t.next;
  }
}
/** Every <name ...>body</name> as [attributes, body]. Blocks of one name do not nest in the parts this is used for. */
export function* blocks(src, name) {
  for (const t of opens(src, name)) {
    if (t.short) { yield [t.attrs, '']; continue; }
    const close = src.indexOf(`</${t.prefix}${name}>`, t.end);
    if (close < 0) return;
    yield [t.attrs, src.slice(t.end, close)];
    t.next = close;
  }
}
export const firstBlock = (src, name) => blocks(src, name).next().value ?? null;

export const parseXml = (src) => {
  const root = { name: '#root', local: '#root', attrs: '', children: [], parent: null }, open = new Map(), n = src.length, NAME = /[^\s/><"']+/y;
  let cur = root, count = 0, i = 0;
  const raw = (a, b) => { if (b > a) { cur.children.push({ text: src.slice(a, b), parent: cur }); count++; } };
  while (i < n) {
    if (count > MAX_NODES) throw new TooBig('This file has too many parts');
    const at = src.indexOf('<', i);
    raw(i, at < 0 ? n : at);
    if (at < 0) break;
    const c = src.charCodeAt(at + 1);
    if (c === 33 || c === 63) { // comments, CDATA, declarations and instructions are kept as they are
      const close = c === 63 ? '?>' : src.startsWith('<!--', at) ? '-->' : src.startsWith('<![CDATA[', at) ? ']]>' : '>', e = src.indexOf(close, at + (close === '-->' ? 4 : 2));
      i = e < 0 ? n : e + close.length;
      raw(at, i);
    } else if (c === 47) {
      const e = src.indexOf('>', at);
      if (e < 0) { raw(at, n); break; }
      i = e + 1; count++;
      const name = src.slice(at + 2, e).trim();
      if (!open.get(name)) continue; // nothing with this name is open
      for (let done = false; !done; cur = cur.parent) { open.set(cur.name, open.get(cur.name) - 1); done = cur.name === name; }
    } else {
      NAME.lastIndex = at + 1;
      const name = NAME.exec(src)?.[0];
      if (!name) { raw(at, at + 1); i = at + 1; continue; }
      const e = tagEnd(src, NAME.lastIndex);
      if (e < 0) { i = e === -1 ? n : -2 - e; raw(at, i); continue; }
      const short = src[e - 1] === '/', el = { name, local: name.slice(name.indexOf(':') + 1), attrs: src.slice(NAME.lastIndex, short ? e - 1 : e), children: [], parent: cur, short };
      cur.children.push(el); count++;
      if (!short) { cur = el; open.set(name, (open.get(name) ?? 0) + 1); }
      i = e + 1;
    }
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
export const textOf = (n) => {
  const out = [], todo = n ? [n] : [];
  while (todo.length) {
    const x = todo.pop();
    if (x.text === undefined) for (let i = x.children.length - 1; i >= 0; i--) todo.push(x.children[i]);
    else if (x.text.startsWith('<![CDATA[')) out.push(x.text.slice(9, -3));
    else if (x.text[0] !== '<') out.push(unescapeXml(x.text));
  }
  return out.join('');
};
/** Drawing text keeps its line breaks as separate paragraphs. */
export const paragraphs = (n) => find(n, 'p').map((p) => find(p, 't').map(textOf).join('')).join(' ').replace(/\s+/g, ' ').trim();

export const detach = (n) => {
  const i = n?.parent?.children.indexOf(n) ?? -1;
  if (i >= 0) n.parent.children.splice(i, 1);
};
