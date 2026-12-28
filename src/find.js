// Finds every chart in an Office file, says where it is, and compares it with the numbers behind it.
import { attr, find, kid, parseXml, textOf } from './office/xml.js';
import { TooBig } from './office/inflate.js';
import { Package } from './office/package.js';
import { Workbook, colName } from './office/workbook.js';
import { parseChart } from './chart.js';
import { dateText, isDateFormat, readTime } from './time.js';
import { clip, quote } from './words.js';

const isChart = (r) => r.type === 'chart' && !r.external && r.path;
const slideTitle = (root) => {
  for (const sp of find(root, 'sp')) if (/^(title|ctrTitle)$/.test(attr(find(kid(sp, 'nvSpPr'), 'ph')[0], 'type') ?? '')) return find(kid(sp, 'txBody'), 'p').map(textOf).join(' ').replace(/\s+/g, ' ').trim();
  return '';
};
const relId = (n) => /(?:^|\s)\w+:id\s*=\s*"([^"]*)"/.exec(n.attrs)?.[1];

/** [{part, where, page, heading}] in reading order, plus how many charts are of a kind nobody but Office can read. */
export function locate(pkg) {
  const main = pkg.main(), out = [], seen = new Set();
  const modern = new Set();
  const add = (from, root, info) => {
    const rels = pkg.rels(from), byId = new Map(rels.map((r) => [r.id, r]));
    for (const r of rels) if (r.type === 'chartEx') modern.add(r.path);
    const order = find(root, 'chart').map((c) => byId.get(relId(c))).filter(Boolean), frames = new Map();
    for (const f of [...find(root, 'graphicFrame'), ...find(root, 'inline'), ...find(root, 'anchor')]) { const c = find(f, 'chart')[0], r = c && byId.get(relId(c)); if (r) frames.set(r.path, f); }
    for (const r of [...order, ...rels].filter(isChart)) if (!seen.has(r.path) && pkg.has(r.path)) { seen.add(r.path); out.push({ part: r.path, ...info(frames.get(r.path), out.length) }); }
  };
  if (/^ppt\//i.test(main ?? '')) {
    const rels = new Map(pkg.rels(main).map((r) => [r.id, r]));
    find(parseXml(pkg.text(main)), 'sldId').forEach((s, i) => {
      const r = rels.get(relId(s));
      if (!r?.path || !pkg.rels(r.path).some((x) => x.type === 'chart' || x.type === 'chartEx')) return;
      const root = parseXml(pkg.text(r.path)), heading = slideTitle(root);
      add(r.path, root, () => ({ where: `slide ${i + 1}`, page: `s${i + 1}`, heading }));
    });
  } else if (/^xl\//i.test(main ?? '')) {
    const book = new Workbook(pkg);
    for (const sheet of book.sheets) if (sheet.part) for (const d of pkg.rels(sheet.part)) if (d.type === 'drawing' && pkg.has(d.path)) {
      const root = parseXml(pkg.text(d.path));
      const cell = (f) => { let n = f; while (n && !/Anchor$/.test(n.local)) n = n.parent; const from = kid(n, 'from'); return from ? `${colName(+textOf(kid(from, 'col')) + 1)}${+textOf(kid(from, 'row')) + 1}` : ''; };
      add(d.path, root, (f) => ({ where: `sheet ${quote(sheet.name, 31)}${f && cell(f) && sheet.path ? `, at ${cell(f)}` : ''}`, page: null, heading: '' }));
    }
    out.book = book;
  } else if (/^word\//i.test(main ?? '')) {
    const root = parseXml(pkg.text(main)), headings = new Map();
    let last = '';
    for (const p of find(root, 'p')) {
      const style = attr(kid(p, 'pPr', 'pStyle'), 'val') ?? '';
      if (/^(heading|title|berschrift|titre|titolo|kop)/i.test(style.replace(/^Ü/i, ''))) last = textOf(p).replace(/\s+/g, ' ').trim() || last;
      for (const c of find(p, 'chart')) headings.set(relId(c), last);
    }
    const ids = new Map(pkg.rels(main).map((r) => [r.path, r.id]));
    add(main, root, (f, n) => ({ where: `chart ${n + 1}`, page: null, heading: '' }));
    for (const c of out) c.heading = headings.get(ids.get(c.part)) ?? '';
  }
  // Charts reached some other way, for example from a header or a slide layout, or through links that are broken.
  for (const p of pkg.names(/^(ppt|xl|word)\/charts\/chart(?!ex)[^/]*\.xml$/)) if (!seen.has(p) && !modern.has(p)) { seen.add(p); out.push({ part: p, where: /^ppt/i.test(p) ? `chart ${out.length + 1}, not on a slide` : `chart ${out.length + 1}`, page: null, heading: '' }); }
  return Object.assign(out, { modern });
}

const TOTALS = /\b(total|sum|average|avg|mean|median|min|max|goal|target|change|growth|gesamt|summe|итого|合計)\b/i;
const AGGREGATE = /\b(SUM|AVERAGE|SUBTOTAL|MIN|MAX|MEDIAN|COUNT\w*|AGGREGATE)\s*\(/i;

/** Rows right above or below the charted ones that carry on the same table. */
function leftOut(book, chart) {
  const s = chart.all.find((x) => x.refs.cat && x.refs.val);
  if (!s || chart.groups.some((g) => g.kind === 'scatter' || g.kind === 'bubble')) return null;
  const cat = book.resolve(s.refs.cat), v = book.resolve(s.refs.val), name = book.resolve(s.refs.name)?.[0];
  if (cat?.length !== 1 || v?.length !== 1 || cat[0].sheet !== v[0].sheet) return null;
  const [c, d] = [cat[0], v[0]], sheet = d.sheet, across = d.r1 === d.r2 && d.c2 > d.c1;
  if (across ? c.r1 !== c.r2 || c.c1 !== d.c1 || c.c2 !== d.c2 : c.c1 !== c.c2 || d.c1 !== d.c2 || c.r1 !== d.r1 || c.r2 !== d.r2) return null;
  const get = (i) => { const k = across ? sheet.at(c.r1, i) : sheet.at(i, c.c1), x = across ? sheet.at(d.r1, i) : sheet.at(i, d.c1); return k && x ? { k, x, hid: across ? sheet.hidden(d.r1, i) : sheet.hidden(i, d.c1) } : null; };
  const text = (k) => (k.num !== null && isDateFormat(k.fmt) ? dateText(k.num, k.fmt, book.date1904) : k.text), when = (k) => readTime(text(k), k.fmt, k.num, book.date1904);
  const [from, to] = across ? [d.c1, d.c2] : [d.r1, d.r2], edge = get(from), header = name ? (across ? name.c1 : name.r1) : -1;
  if (!edge) return null;
  const isTime = !!when(edge.k), take = (start, by) => {
    const got = [];
    for (let i = start; i > 0 && got.length < 500 && i !== header; i += by) {
      const p = get(i);
      if (!p || p.x.num === null || !text(p.k) || !!when(p.k) !== isTime || TOTALS.test(text(p.k)) || AGGREGATE.test(p.x.formula ?? '') || p.hid) break;
      if (/^(category|kategorie|catégorie|categoría|categoria)\s?\d$/i.test(text(p.k))) break; // PowerPoint's own filler rows
      got.push(text(p.k));
    }
    return got;
  };
  // Text right above a table is usually its header, so only dates count there.
  const before = isTime ? take(from - 1, -1).reverse() : [], after = take(to + 1, 1), labels = after.length ? after : before;
  // One to three forgotten rows look like a mistake. A long tail is usually a deliberate top ten.
  if (!isTime && labels.length > 3) return null;
  return labels.length ? { labels: labels.map((t) => clip(t, 30)), where: after.length ? (across ? 'after' : 'below') : across ? 'before' : 'above', time: isTime, across } : null;
}

function hiddenData(book, chart) {
  if (!chart.visibleOnly) return null;
  let hidden = 0, total = 0, filtered = false;
  for (const s of chart.all) {
    const all = book.read(s.refs.val);
    if (!all) continue;
    for (const c of all) { if (c.empty) continue; total++; if (c.sheet.hidden(c.row, c.col)) { hidden++; filtered ||= c.sheet.filtered; } }
  }
  return hidden && hidden < total ? { hidden, total, filtered } : null;
}

const asItem = (c, date1904) => ({ text: c.num !== null && isDateFormat(c.fmt) ? dateText(c.num, c.fmt, date1904) : c.text, num: c.num, fmt: c.fmt });

/** Excel draws text as zero, also the empty text a formula gives back. Blank cells and errors leave a gap. */
const plotted = (c) => c.num ?? (c.empty || c.error || (c.text === '' && c.formula === null) ? null : 0);

/** Excel redraws a chart from the cells when the file is opened, so the cells win over the stored copy. */
function fromCells(book, chart) {
  for (const s of chart.all) {
    const v = book.read(s.refs.val, { visible: chart.visibleOnly }), c = book.read(s.refs.cat, { visible: chart.visibleOnly }), n = book.read(s.refs.name);
    if (v && v.some((x) => x.num !== null) && !v.some((x) => x.unknown)) { s.vals = v.map(plotted); s.errors = new Set(v.flatMap((x, i) => (x.error ? [i] : []))); s.texts = new Set(v.flatMap((x, i) => (x.num === null && s.vals[i] === 0 ? [i] : []))); if (s.fmt === 'General') s.fmt = v.find((x) => x.num !== null).fmt; }
    if (c && c.some((x) => !x.empty) && !c.some((x) => x.unknown) && s.levels < 2 && (!s.vals || c.length === s.vals.length)) { s.cats = c.map((x) => asItem(x, book.date1904)); s.catFmt = c.find((x) => !x.empty).fmt; s.catNumeric = c.some((x) => x.num !== null); }
    if (n && !s.name) s.name = n.map((x) => x.text).join(' ').trim();
    if (s.refs.size && !s.sizes) s.sizes = book.read(s.refs.size)?.map((x) => x.num) ?? null;
  }
  if (!chart.title && chart.all.length === 1 && kid(chart.node, 'title')) chart.title = chart.all[0].name;
}

/** PowerPoint and Word draw the stored copy, so here a difference is what the audience sees. */
function compare(book, chart) {
  let first = null, count = 0;
  for (const s of chart.all) {
    const cells = book.read(s.refs.val, { visible: chart.visibleOnly });
    if (!cells || !s.vals || cells.length !== s.vals.length) continue;
    if (cells.some((c) => c.unknown)) continue;
    cells.forEach((c, i) => {
      const v = s.vals[i];
      if (v === null || c.num === null) return;
      if (Math.abs(v - c.num) <= Math.max(1e-9, Math.abs(c.num) * 1e-6)) return;
      count++;
      if (!first || Math.abs(v / (c.num || 1e-9) - 1) > Math.abs(first.shown / (first.sheet || 1e-9) - 1)) first = { series: s, index: i, shown: v, sheet: c.num };
    });
  }
  return first ? { ...first, count } : null;
}

export function readCharts(pkg) {
  const places = locate(pkg), charts = [], notes = [];
  let blind = 0;
  for (const p of places) {
    const xml = pkg.text(p.part), model = parseChart(parseXml(xml));
    if (!model && /drawing\/2014\/chartex/.test(xml)) { places.modern.add(p.part); continue; }
    if (!model) { blind++; notes.push(`The chart on ${p.where} is damaged, so it could not be checked.`); continue; }
    let book = places.book ?? null, inside = !!book;
    if (!book && model.external) {
      const r = pkg.rels(p.part).find((x) => x.id === model.external);
      if (r?.external) p.linked = true;
      else if (r?.path && pkg.has(r.path)) try { book = new Workbook(new Package(pkg.bytes(r.path))); } catch (e) { if (e instanceof TooBig) throw e; book = null; }
    }
    if (book) try {
      const bare = model.all.some((s) => !s.vals);
      // A pivot chart leaves out the totals and filters by itself, so there the stored copy is the truth.
      if (bare || (inside && !model.pivot)) fromCells(book, model);
      if (!inside) model.differs = compare(book, model);
      if (!model.pivot) { model.leftOut = leftOut(book, model); model.hiddenData = hiddenData(book, model); }
    } catch (e) { if (e instanceof TooBig || e.name === 'RangeError') throw e; }
    if (!model.all.some((s) => s.vals?.some((v) => v !== null))) { blind++; notes.push(`The chart on ${p.where} has no numbers stored in it, so it could not be checked.`); continue; }
    charts.push({ ...p, title: clip(model.title || p.heading, 80), model });
  }
  const newer = places.modern.size;
  if (newer) notes.push(`${newer === 1 ? 'One chart uses' : `${newer} charts use`} a newer type (waterfall, treemap, funnel, map and so on) that is not checked yet.`);
  return { charts, notes, blind, modern: newer };
}

/** The six accent colours, for series that do not set their own. */
export function accents(pkg) {
  const p = pkg.names(/^(ppt|xl|word)\/theme\/theme1\.xml$/)[0], x = p ? pkg.text(p) : '', out = {};
  for (const m of x.matchAll(/<(?:\w+:)?(dk1|lt1|dk2|lt2|accent[1-6])>\s*<(?:\w+:)?\w+\s([^>]*)>/g)) { const c = attr(m[2], 'lastClr') ?? attr(m[2], 'val'); if (/^[0-9a-f]{6}$/i.test(c ?? '')) out[m[1]] = `#${c}`; }
  return out;
}
