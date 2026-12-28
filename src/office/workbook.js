// A light model of an Excel workbook: cell values, formats, formulas and which rows and columns are hidden.
import { number } from '../words.js';
import { spend } from './inflate.js';
import { attr, blocks, firstBlock, tags, unescapeXml } from './xml.js';

export const colNum = (s) => { let n = 0; for (const c of s.toUpperCase()) n = n * 26 + c.charCodeAt(0) - 64; return n; };
export const colName = (n) => { let s = ''; while (n > 0) { s = String.fromCharCode(65 + ((n - 1) % 26)) + s; n = Math.floor((n - 1) / 26); } return s; };
const yes = (v) => v === '1' || v === 'true';
/** Text of a cell, without the reading aid some Japanese files put on top. */
const plain = (x) => { const at = x.search(/<(?:\w+:)?rPh[\s>]/); let out = ''; for (const [, t] of blocks(at < 0 ? x : x.slice(0, at), 't')) out += t; return unescapeXml(out); };
const LIMIT = 20000;

const BUILTIN = { 1: '0', 2: '0.00', 3: '#,##0', 4: '#,##0.00', 9: '0%', 10: '0.00%', 14: 'm/d/yyyy', 15: 'd-mmm-yy', 16: 'd-mmm', 17: 'mmm-yy', 18: 'h:mm AM/PM', 19: 'h:mm:ss AM/PM', 20: 'h:mm', 21: 'h:mm:ss', 22: 'm/d/yyyy h:mm' };

class Sheet {
  constructor(book, info) { this.book = book; Object.assign(this, info); }
  load() {
    if (this.rows) return this;
    const x = this.path ? this.book.pkg.text(this.path) : '';
    this.cells = new Map(); this.rows = new Map(); this.hiddenRows = new Set(); this.hiddenCols = [];
    for (const a of tags(x, 'col')) if (yes(attr(a, 'hidden')) && this.hiddenCols.length < 1000) this.hiddenCols.push([+attr(a, 'min'), +attr(a, 'max')]);
    this.filtered = /<(?:\w+:)?filterColumn/.test(x) || this.book.pkg.rels(this.path ?? '').some((r) => r.type === 'table' && /filterColumn/.test(this.book.pkg.text(r.path)));
    let row = 0;
    for (const [a, body] of blocks(x, 'row')) {
      row = +(attr(a, 'r') ?? row + 1);
      if (yes(attr(a, 'hidden'))) this.hiddenRows.add(row);
      if (body) this.rows.set(row, body);
    }
    return this;
  }
  /** Rows are only taken apart when a chart asks for them: sheets run to a million rows and charts to a dozen. */
  at(row, col) {
    const src = this.load().rows.get(row);
    if (src !== undefined && !this.cells.has(row)) {
      const cells = new Map();
      let n = 0;
      for (const [a, body] of blocks(src, 'c')) {
        const ref = attr(a, 'r');
        n = ref ? colNum(ref.replace(/\d+/g, '')) : n + 1;
        const type = attr(a, 't') ?? 'n', v = firstBlock(body, 'v')?.[1];
        const text = type === 's' ? this.book.strings[+v] ?? '' : type === 'inlineStr' ? plain(body) : unescapeXml(v ?? '');
        const num = type === 'n' ? number(v) : null;
        const formula = firstBlock(body, 'f')?.[1] ?? null;
        // A formula without a stored result has not been calculated yet, so its value is unknown.
        cells.set(n, { text: text.trim(), num, fmt: this.book.format(+(attr(a, 's') ?? 0)), formula, unknown: formula !== null && v === undefined, error: type === 'e' });
      }
      this.cells.set(row, cells);
    }
    return this.cells.get(row)?.get(col) ?? null;
  }
  rowHidden(row) { return this.load().hiddenRows.has(row); }
  colHidden(col) { return this.load().hiddenCols.some(([a, b]) => col >= a && col <= b); }
  hidden(row, col) { return this.rowHidden(row) || this.colHidden(col); }
}

export class Workbook {
  constructor(pkg) {
    this.pkg = pkg;
    this.main = pkg.main() ?? 'xl/workbook.xml';
    const wb = pkg.text(this.main), rels = pkg.rels(this.main);
    const part = (type, fallback) => rels.find((r) => r.type === type)?.path ?? fallback;
    this.strings = [...blocks(pkg.text(part('sharedStrings', 'xl/sharedStrings.xml')), 'si')].map((b) => plain(b[1]));
    const st = pkg.text(part('styles', 'xl/styles.xml'));
    const fmts = new Map([...tags(st, 'numFmt')].map((a) => [attr(a, 'numFmtId'), (attr(a, 'formatCode') ?? '').slice(0, 255)]));
    const xfs = [...tags(firstBlock(st, 'cellXfs')?.[1] ?? '', 'xf')].map((a) => attr(a, 'numFmtId'));
    this.format = (s) => fmts.get(xfs[s]) ?? (Object.hasOwn(BUILTIN, xfs[s] ?? '') ? BUILTIN[xfs[s]] : 'General');
    const byId = new Map(rels.map((r) => [r.id, r]));
    this.date1904 = yes(attr(tags(wb, 'workbookPr').next().value ?? '', 'date1904'));
    this.sheets = [...tags(wb, 'sheet')].map((a) => {
      const id = attr(a, 'id'), rel = byId.get(id);
      return new Sheet(this, { name: attr(a, 'name') ?? '', state: attr(a, 'state') ?? 'visible', part: rel?.path ?? null, path: rel?.type === 'worksheet' ? rel.path : null });
    });
    this.names = new Map([...blocks(wb, 'definedName')].map(([a, b]) => [(attr(a, 'name') ?? '').toLowerCase(), unescapeXml(b)]));
    this.byName = new Map(this.sheets.map((s) => [s.name.toLowerCase(), s]).reverse());
    this.seen = new Map();
  }

  /** "Sheet1!$B$2:$B$6", "(Sheet1!$A$1,Sheet1!$A$3)" or a defined name, as a list of blocks. Null when it is anything cleverer. */
  resolve(ref, depth = 0) {
    if (!ref || ref.length > 8192) return null; // the longest formula Excel allows
    const src = ref.trim().replace(/^\(([\s\S]*)\)$/, '$1'), out = [];
    for (const m of src.match(/(?:'(?:[^']|'')*'|[^,'])+/g) ?? []) {
      const p = /^(?:'((?:[^']|'')*)'|([^!']+))!\$?([A-Z]{1,3})\$?(\d+)(?::\$?([A-Z]{1,3})\$?(\d+))?$/i.exec(m.trim());
      if (!p) {
        const name = m.trim().replace(/^.*!/, '').toLowerCase();
        return depth < 3 && this.names.has(name) ? this.resolve(this.names.get(name), depth + 1) : null;
      }
      const sheet = this.byName.get((p[1]?.replace(/''/g, "'") ?? p[2]).trim().toLowerCase());
      if (!sheet?.path) return null;
      const c1 = colNum(p[3]), r1 = +p[4], c2 = p[5] ? colNum(p[5]) : c1, r2 = p[6] ? +p[6] : r1;
      out.push({ sheet, r1: Math.min(r1, r2), r2: Math.max(r1, r2), c1: Math.min(c1, c2), c2: Math.max(c1, c2) });
    }
    return out.length ? out : null;
  }

  /** The cells a reference points at, in reading order. `visible` leaves out hidden rows and columns, like Excel does. */
  read(ref, { visible = false } = {}) {
    const key = `${visible}${ref}`;
    if (!this.seen.has(key)) this.seen.set(key, this.collect(ref, visible));
    return this.seen.get(key);
  }
  collect(ref, visible) {
    const found = this.resolve(ref), out = [];
    if (!found) return null;
    let rows = 0;
    for (const b of found) {
      const cols = [];
      for (let c = b.c1; c <= b.c2; c++) if (!visible || !b.sheet.colHidden(c)) cols.push(c);
      for (let r = b.r1; cols.length && r <= b.r2 && out.length < LIMIT; r++, rows++) {
        if (visible && b.sheet.rowHidden(r)) continue;
        for (const c of cols) {
          if (out.length >= LIMIT) break;
          const cell = b.sheet.at(r, c);
          out.push(cell ? { ...cell, row: r, col: c, sheet: b.sheet } : { row: r, col: c, sheet: b.sheet, text: '', num: null, fmt: 'General', formula: null, unknown: false, empty: true });
        }
      }
    }
    spend('points', out.length + rows / 8);
    return out;
  }
}
