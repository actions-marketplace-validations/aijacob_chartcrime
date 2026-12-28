// Turns one DrawingML chart part into plain data: groups of series, axes with their real limits, labels and references.
import { TooBig, spend } from './office/inflate.js';
import { attr, find, kid, kids, paragraphs, textOf } from './office/xml.js';
import { dateText, isDateFormat } from './time.js';
import { number as num } from './words.js';

const KIND = new Map(Object.entries({
  barChart: 'bar', bar3DChart: 'bar', lineChart: 'line', line3DChart: 'line', areaChart: 'area', area3DChart: 'area',
  pieChart: 'pie', pie3DChart: 'pie', ofPieChart: 'pie', doughnutChart: 'doughnut', scatterChart: 'scatter', bubbleChart: 'bubble',
  radarChart: 'radar', stockChart: 'stock', surfaceChart: 'surface', surface3DChart: 'surface',
}));
const val = (n, ...path) => attr(kid(n, ...path), 'val');
/** Flags count as on when the element is there without a value. */
const flag = (n, name, missing = false) => { const k = kid(n, name); return k ? !/^(0|false)$/.test(attr(k, 'val') ?? '1') : missing; };
const MAX_POINTS = 20000, MAX_SERIES = 1000, MAX_GROUPS = 40; // Office stops at 255 series
const short = (s, n = 500) => (s.length > n ? s.slice(0, n) : s);

/** The cached points of a numRef, numLit, strRef, strLit or multiLvlStrRef. */
function points(node, date1904) {
  const src = kid(node, 'numRef') ?? kid(node, 'strRef') ?? kid(node, 'multiLvlStrRef') ?? node;
  const isNum = !!(kid(node, 'numRef') ?? kid(node, 'numLit'));
  const cache = kid(src, 'numCache') ?? kid(src, 'strCache') ?? kid(src, 'multiLvlStrCache') ?? kid(node, 'numLit') ?? kid(node, 'strLit');
  const out = { ref: kid(src, 'f') ? textOf(kid(src, 'f')).trim() : null, isNum, fmt: short(textOf(kid(cache, 'formatCode')), 255) || 'General', items: null, levels: 1 };
  if (!cache) return out;
  const levels = kids(cache, 'lvl');
  out.levels = Math.max(1, levels.length);
  const list = levels[0] ?? cache;
  const pts = kids(list, 'pt');
  let count = num(val(cache, 'ptCount')) ?? 0;
  for (const p of pts) count = Math.max(count, (num(attr(p, 'idx')) ?? 0) + 1); // the points may come in any order
  count = Math.min(MAX_POINTS, Math.max(0, Math.ceil(count)));
  spend('points', count);
  out.items = Array.from({ length: count }, () => null);
  for (const p of pts) {
    const i = num(attr(p, 'idx')), v = short(textOf(kid(p, 'v')).trim());
    if (i === null || i < 0 || i >= count || !Number.isInteger(i)) continue;
    const fmt = short(attr(p, 'formatCode') ?? out.fmt, 255), n = isNum ? num(v) : null;
    out.items[i] = { text: n !== null && isDateFormat(fmt) ? dateText(n, fmt, date1904) : v, num: n, fmt };
  }
  return out;
}

const HEX = /^[0-9a-f]{6}$/i;
/** The first solid colour of a shape: a hex string, or a theme slot name to look up later. */
function colour(sp) {
  const fill = kid(sp, 'solidFill') ?? kid(sp, 'ln', 'solidFill');
  const c = fill?.children.find((x) => x.local);
  if (!c) return null;
  if (c.local === 'srgbClr' && HEX.test(attr(c, 'val') ?? '')) return `#${attr(c, 'val')}`;
  return c.local === 'schemeClr' ? attr(c, 'val') ?? null : null;
}

/** Helper series that carry a label or lift a waterfall bar are there, but nobody sees them. */
function unseen(node, kind) {
  const sp = kid(node, 'spPr'), line = kid(sp, 'ln'), bare = !!kid(line, 'noFill');
  if (kind === 'line' || kind === 'scatter') return bare && val(node, 'marker', 'symbol') === 'none';
  return !!kid(sp, 'noFill') && (!line || bare);
}

function labels(node) {
  const d = kid(node, 'dLbls');
  if (!d) return { shown: false, percent: false, typed: [] };
  const typed = [];
  let single = false;
  for (const l of kids(d, 'dLbl')) {
    if (flag(l, 'delete')) continue;
    single ||= flag(l, 'showVal') || flag(l, 'showPercent');
    const rich = kid(l, 'tx', 'rich');
    // Fields inside a label are filled in by Office, so only text somebody typed can be wrong.
    if (rich && !find(rich, 'fld').length) typed.push({ index: num(val(l, 'idx')) ?? 0, text: short(paragraphs(rich), 100) });
  }
  const on = !flag(d, 'delete');
  return { shown: on && (flag(d, 'showVal') || flag(d, 'showPercent') || single || typed.length > 0), percent: on && flag(d, 'showPercent'), value: on && flag(d, 'showVal'), typed };
}

function series(node, kind, date1904) {
  const xy = kind === 'scatter' || kind === 'bubble';
  const name = points(kid(node, 'tx'), date1904), cat = points(kid(node, xy ? 'xVal' : 'cat'), date1904), v = points(kid(node, xy ? 'yVal' : 'val'), date1904);
  const s = {
    node, name: name.items ? short(name.items.map((x) => x?.text ?? '').join(' ').trim()) : short(textOf(kid(node, 'tx', 'v')).trim()),
    cats: cat.items, catNumeric: cat.isNum, catFmt: cat.fmt, levels: cat.levels,
    vals: v.items?.map((x) => x?.num ?? null) ?? null, fmt: v.items?.find((x) => x)?.fmt ?? v.fmt,
    errors: new Set(v.items?.flatMap((x, i) => (x && x.num === null && x.text[0] === '#' ? [i] : []))), // #N/A and friends are skipped, not drawn as zero
    refs: { name: name.ref, cat: cat.ref, val: v.ref }, colour: colour(kid(node, 'spPr')), points: new Map(), labels: labels(node), unseen: unseen(node, kind),
  };
  if (kind === 'bubble') { const b = points(kid(node, 'bubbleSize'), date1904); s.sizes = b.items?.map((x) => x?.num ?? null) ?? null; s.refs.size = b.ref; }
  // Speedometer charts are pies with an invisible half.
  for (const p of kids(node, 'dPt')) { const sp = kid(p, 'spPr'), c = colour(sp); if (c) s.points.set(num(val(p, 'idx')) ?? 0, c); if (kid(sp, 'noFill')) s.gauge = true; }
  return s;
}

function axis(node) {
  const sc = kid(node, 'scaling'), title = kid(node, 'title');
  return {
    node, id: val(node, 'axId'), type: node.local, crossId: val(node, 'crossAx'), position: val(node, 'axPos'),
    min: num(val(sc, 'min')), max: num(val(sc, 'max')), log: num(val(sc, 'logBase')), reversed: val(sc, 'orientation') === 'maxMin',
    // Without <c:delete> the schema says "deleted", but Office draws the axis, so go by what people see.
    hidden: flag(node, 'delete') || val(node, 'tickLblPos') === 'none',
    crosses: val(node, 'crosses') ?? 'autoZero', crossesAt: num(val(node, 'crossesAt')),
    major: num(val(node, 'majorUnit')), fmt: attr(kid(node, 'numFmt'), 'formatCode')?.slice(0, 255) ?? null, linked: !/^(0|false)$/.test(attr(kid(node, 'numFmt'), 'sourceLinked') ?? '0'),
    title: title ? short(paragraphs(title) || find(title, 'v').map(textOf).join(' ')) : '', auto: flag(node, 'auto', true),
  };
}

const DRAWING = /\/drawingml\/(2006\/)?(chart|main)$/;
/** Office skips elements from namespaces it does not know, so a decoy like <x:plotArea> must not be read as the real one. */
function hideForeign(root) {
  const spaces = new Map(), all = [], todo = root.children.slice();
  while (todo.length) { const n = todo.pop(); if (n.text !== undefined) continue; all.push(n); for (const c of n.children) todo.push(c); if (n.attrs.includes('xmlns')) for (const m of n.attrs.matchAll(/(?:^|\s)xmlns(?::([\w.-]+))?\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) spaces.set(m[1] ?? '', m[2] ?? m[3]); }
  for (const n of all) { const at = n.name.indexOf(':'), uri = spaces.get(at < 0 ? '' : n.name.slice(0, at)); if (uri && !DRAWING.test(uri) && n.local !== 'AlternateContent') n.local = '?'; }
}

export function parseChart(root) {
  hideForeign(root);
  const space = find(root, 'chartSpace')[0], chart = kid(space, 'chart'), plot = kid(chart, 'plotArea');
  // Which half of an alternative is shown depends on the version of Office, so a plot inside one cannot be judged.
  if (!plot || plot.children.some((c) => c.local === 'AlternateContent')) return null;
  const date1904 = flag(space, 'date1904'), view = kid(chart, 'view3D');
  const parts = plot.children.filter((g) => KIND.has(g.local)), axles = kids(plot, 'valAx', 'catAx', 'dateAx', 'serAx');
  if (parts.length > MAX_GROUPS || axles.length > MAX_GROUPS || parts.reduce((a, g) => a + kids(g, 'ser').length, 0) > MAX_SERIES) throw new TooBig('A chart in this file has more series than Office can show');
  const axes = axles.map(axis), groups = [], gaps = kid(chart, 'dispBlanksAs'), zeros = !!gaps && (attr(gaps, 'val') ?? 'zero') === 'zero';
  for (const g of parts) {
    const kind = KIND.get(g.local);
    const three = /3D/.test(g.local), list = kids(g, 'ser').map((s) => series(s, kind, date1904)), own = labels(g);
    if (own.shown) for (const s of list) if (!kid(s.node, 'dLbls')) s.labels = own;
    const ids = kids(g, 'axId').map((a) => attr(a, 'val')), mine = axes.filter((a) => ids.includes(a.id));
    const vals = mine.filter((a) => a.type === 'valAx');
    // A scatter chart has two value axes. The one across the bottom holds the x values.
    const xAxis = kind === 'scatter' || kind === 'bubble' ? vals.find((a) => a.position === 'b' || a.position === 't') ?? vals[0] : null;
    groups.push({
      node: g, tag: g.local, kind, three, series: list, horizontal: val(g, 'barDir') === 'bar',
      grouping: val(g, 'grouping') ?? (kind === 'bar' ? 'clustered' : 'standard'), shape: val(g, 'shape') ?? 'box', holeSize: num(val(g, 'holeSize')),
      zeros: zeros && (kind === 'line' || kind === 'area'), // missing values are drawn as zero
      sizeBy: val(g, 'sizeRepresents') ?? 'area', bubbleScale: num(val(g, 'bubbleScale')) ?? 100,
      value: vals.find((a) => a !== xAxis) ?? null, category: xAxis ?? mine.find((a) => a.type === 'catAx' || a.type === 'dateAx') ?? null,
    });
  }
  if (!groups.length) return null;
  const all = groups.flatMap((g) => g.series), t = kid(chart, 'title');
  let title = t ? short(paragraphs(t) || find(t, 'v').map(textOf).join(' ').trim()) : '';
  if (!title && !flag(chart, 'autoTitleDeleted') && (t || all.length === 1)) title = all.length === 1 ? all[0].name : '';
  return {
    root, node: chart, space, title, date1904, groups, axes, all, visibleOnly: flag(chart, 'plotVisOnly', true), legend: !!kid(chart, 'legend'), table: !!kid(plot, 'dTable'),
    view: view ? { x: num(val(view, 'rotX')) ?? 15, y: num(val(view, 'rotY')) ?? 0, perspective: num(val(view, 'perspective')) ?? 30 } : null,
    pivot: !!kid(space, 'pivotSource'), external: attr(kid(space, 'externalData'), 'id') ?? null,
  };
}
