// A light model of an Excel workbook: cell values, formats, formulas and which rows and columns are hidden.
import { attr, unescapeXml } from './xml.js';

export const colNum = (s) => { let n = 0; for (const c of s.toUpperCase()) n = n * 26 + c.charCodeAt(0) - 64; return n; };
export const colName = (n) => { let s = ''; while (n > 0) { s = String.fromCharCode(65 + ((n - 1) % 26)) + s; n = Math.floor((n - 1) / 26); } return s; };
const yes = (v) => v === '1' || v === 'true';
const plain = (x) => unescapeXml([...x.replace(/<(\w+:)?rPh[\s>][\s\S]*?<\/(\w+:)?rPh>/g, '').matchAll(/<(?:\w+:)?t(?:\s[^>]*)?>([^<]*)</g)].map((m) => m[1]).join(''));

const ROW = /<((?:\w+:)?)row(\s[^>]*?)?(?:\/>|>([\s\S]*?)<\/\1row>)/g;
const CELL = /<((?:\w+:)?)c(\s[^>]*?)?(?:\/>|>([\s\S]*?)<\/\1c>)/g;
const BUILTIN = { 1: '0', 2: '0.00', 3: '#,##0', 4: '#,##0.00', 9: '0%', 10: '0.00%', 14: 'm/d/yyyy', 15: 'd-mmm-yy', 16: 'd-mmm', 17: 'mmm-yy', 18: 'h:mm AM/PM', 19: 'h:mm:ss AM/PM', 20: 'h:mm', 21: 'h:mm:ss', 22: 'm/d/yyyy h:mm' };

class Sheet {
  constructor(book, info) { this.book = book; Object.assign(this, info); }
  load() {
    if (this.rows) return this;
    const x = this.path ? this.book.pkg.text(this.path) : '';
    this.cells = new Map(); this.rows = new Map(); this.hiddenRows = new Set(); this.hiddenCols = [];
    for (const m of x.matchAll(/<(?:\w+:)?col\s([^>]*?)\/?>/g)) if (yes(attr(m[1], 'hidden'))) this.hiddenCols.push([+attr(m[1], 'min'), +attr(m[1], 'max')]);
    this.filtered = /<(?:\w+:)?filterColumn/.test(x) || this.book.pkg.rels(this.path ?? '').some((r) => r.type === 'table' && /filterColumn/.test(this.book.pkg.text(r.path)));
    let row = 0;
    for (const r of x.matchAll(ROW)) {
      row = +(attr(r[2] ?? '', 'r') ?? row + 1);
      if (yes(attr(r[2] ?? '', 'hidden'))) this.hiddenRows.add(row);
      if (r[3]) this.rows.set(row, r[3]);
    }
    return this;
  }
  /** Rows are only taken apart when a chart asks for them: sheets run to a million rows and charts to a dozen. */
  at(row, col) {
    const src = this.load().rows.get(row);
    if (src !== undefined && !this.cells.has(row)) {
      const cells = new Map();
      let n = 0;
      for (const c of src.matchAll(CELL)) {
        const a = c[2] ?? '', ref = attr(a, 'r');
        n = ref ? colNum(ref.replace(/\d+/g, '')) : n + 1;
        const type = attr(a, 't') ?? 'n', body = c[3] ?? '', v = /<(?:\w+:)?v(?:\s[^>]*)?>([^<]*)</.exec(body)?.[1];
        const text = type === 's' ? this.book.strings[+v] ?? '' : type === 'inlineStr' ? plain(body) : unescapeXml(v ?? '');
        const num = type === 'n' && v !== undefined && v.trim() !== '' && Number.isFinite(+v) ? +v : null;
        const formula = /<(?:\w+:)?f(?:\s[^>]*)?>([^<]*)</.exec(body)?.[1] ?? (/<(?:\w+:)?f[\s/]/.test(body) ? '' : null);
        // A formula without a stored result has not been calculated yet, so its value is unknown.
        cells.set(n, { text: text.trim(), num, fmt: this.book.format(+(attr(a, 's') ?? 0)), formula, unknown: formula !== null && v === undefined });
      }
      this.cells.set(row, cells);
    }
    return this.cells.get(row)?.get(col) ?? null;
  }
  hidden(row, col) { this.load(); return this.hiddenRows.has(row) || this.hiddenCols.some(([a, b]) => col >= a && col <= b); }
}

export class Workbook {
  constructor(pkg) {
    this.pkg = pkg;
    this.main = pkg.main() ?? 'xl/workbook.xml';
    const wb = pkg.text(this.main), rels = pkg.rels(this.main);
    const part = (type, fallback) => rels.find((r) => r.type === type)?.path ?? fallback;
    this.strings = [...pkg.text(part('sharedStrings', 'xl/sharedStrings.xml')).matchAll(/<((?:\w+:)?)si(?:\s[^>]*)?(?:\/>|>([\s\S]*?)<\/\1si>)/g)].map((m) => plain(m[2] ?? ''));
    const st = pkg.text(part('styles', 'xl/styles.xml'));
    const fmts = new Map([...st.matchAll(/<(?:\w+:)?numFmt\s([^>]*?)\/?>/g)].map((m) => [attr(m[1], 'numFmtId'), attr(m[1], 'formatCode')]));
    const xfs = [...(/<(?:\w+:)?cellXfs[\s\S]*?<\/(?:\w+:)?cellXfs>/.exec(st)?.[0] ?? '').matchAll(/<(?:\w+:)?xf\s([^>]*?)\/?>/g)].map((m) => attr(m[1], 'numFmtId'));
    this.format = (s) => fmts.get(xfs[s]) ?? BUILTIN[xfs[s]] ?? 'General';
    this.date1904 = yes(attr(/<(?:\w+:)?workbookPr\s([^>]*)>/.exec(wb)?.[1] ?? '', 'date1904'));
    this.sheets = [...wb.matchAll(/<(?:\w+:)?sheet\s([^>]*?)\/?>/g)].map((m) => {
      const rel = rels.find((r) => r.id === (attr(m[1], 'r:id') ?? /\w+:id\s*=\s*"([^"]*)"/.exec(m[1])?.[1]));
      return new Sheet(this, { name: attr(m[1], 'name') ?? '', state: attr(m[1], 'state') ?? 'visible', part: rel?.path ?? null, path: rel?.type === 'worksheet' ? rel.path : null });
    });
    this.names = new Map([...wb.matchAll(/<(?:\w+:)?definedName\s([^>]*)>([^<]*)</g)].map((m) => [(attr(m[1], 'name') ?? '').toLowerCase(), unescapeXml(m[2])]));
  }

  /** "Sheet1!$B$2:$B$6", "(Sheet1!$A$1,Sheet1!$A$3)" or a defined name, as a list of blocks. Null when it is anything cleverer. */
  resolve(ref, depth = 0) {
    if (!ref) return null;
    const src = ref.trim().replace(/^\(([\s\S]*)\)$/, '$1'), out = [];
    for (const m of src.match(/(?:'(?:[^']|'')*'|[^,'])+/g) ?? []) {
      const p = /^(?:'((?:[^']|'')*)'|([^!']+))!\$?([A-Z]{1,3})\$?(\d+)(?::\$?([A-Z]{1,3})\$?(\d+))?$/i.exec(m.trim());
      if (!p) {
        const name = m.trim().replace(/^.*!/, '').toLowerCase();
        return depth < 3 && this.names.has(name) ? this.resolve(this.names.get(name), depth + 1) : null;
      }
      const sheet = this.sheets.find((s) => s.name.toLowerCase() === (p[1]?.replace(/''/g, "'") ?? p[2]).trim().toLowerCase());
      if (!sheet?.path) return null;
      const c1 = colNum(p[3]), r1 = +p[4], c2 = p[5] ? colNum(p[5]) : c1, r2 = p[6] ? +p[6] : r1;
      out.push({ sheet, r1: Math.min(r1, r2), r2: Math.max(r1, r2), c1: Math.min(c1, c2), c2: Math.max(c1, c2) });
    }
    return out.length ? out : null;
  }

  /** The cells a reference points at, in reading order. `visible` leaves out hidden rows and columns, like Excel does. */
  read(ref, { visible = false, limit = 20000 } = {}) {
    const blocks = this.resolve(ref);
    if (!blocks) return null;
    const out = [];
    for (const b of blocks) for (let r = b.r1; r <= b.r2; r++) for (let c = b.c1; c <= b.c2; c++) {
      if (visible && b.sheet.hidden(r, c)) continue;
      if (out.length >= limit) return out;
      out.push({ row: r, col: c, sheet: b.sheet, ...(b.sheet.at(r, c) ?? { text: '', num: null, fmt: 'General', formula: null, unknown: false, empty: true }) });
    }
    return out;
  }
}
