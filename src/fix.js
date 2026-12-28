// Repairs. They change how a chart is drawn and never what it says: every number, colour and label stays as it was.
import { detach, find, kid, kids, parseXml, serialize } from './office/xml.js';
import { scale } from './axis.js';
import { parseChart } from './chart.js';
import { judge } from './rules.js';

const SCALING = ['logBase', 'orientation', 'max', 'min'], AFTER = ['crosses', 'crossBetween', 'auto', 'lblAlgn', 'lblOffset', 'baseTimeUnit', 'majorUnit', 'minorUnit', 'dispUnits', 'noMultiLvlLbl'];
const sibling = (node, local) => `${node.name.slice(0, node.name.length - node.local.length)}${local}`;
function put(parent, local, value, order) {
  const old = kid(parent, local);
  if (old) { old.attrs = ` val="${value}"`; return; }
  const el = { name: sibling(parent, local), local, attrs: ` val="${value}"`, children: [], parent, short: true };
  const later = order ? order.slice(order.indexOf(local) + 1) : [], at = parent.children.findIndex((c) => later.includes(c.local) || (c.local === 'extLst'));
  parent.children.splice(at < 0 ? parent.children.length : at, 0, el);
}
const rename = (n, local) => { n.name = sibling(n, local); n.local = local; };
const scaling = (axis) => {
  let s = kid(axis.node, 'scaling');
  if (!s) { s = { name: sibling(axis.node, 'scaling'), local: 'scaling', attrs: '', children: [], parent: axis.node, short: true }; axis.node.children.splice(axis.node.children.findIndex((c) => c.local === 'axId') + 1, 0, s); }
  return s;
};
/** A step chosen for a zoomed axis would draw hundreds of lines on a full one. */
function loosen(axis, chart) {
  const major = kid(axis.node, 'majorUnit');
  if (!major) return;
  const again = chart.again(), mine = again.axes.find((a) => a.id === axis.id), sc = mine && scale(again, mine);
  if (sc && (sc.max - sc.min) / axis.major > 12) { detach(major); detach(kid(axis.node, 'minorUnit')); }
}

const REPAIRS = {
  'cut-axis'(chart, f) {
    const s = scaling(f.axis), g = chart.groups.find((x) => x.value === f.axis);
    const c = g.category;
    if (c?.crossesAt) { const at = kid(c.node, 'crossesAt'); rename(at, 'crosses'); at.attrs = ' val="autoZero"'; } else if (/^(max|min)$/.test(c?.crosses)) put(c.node, 'crosses', 'autoZero');
    put(s, f.base > 0 ? 'min' : 'max', 0, SCALING);
    loosen(f.axis, chart);
  },
  clipped(chart, f) { detach(kid(scaling(f.axis), f.side)); loosen(f.axis, chart); },
  flipped(chart, f) {
    put(scaling(f.axis), 'orientation', 'minMax', SCALING);
    for (const g of chart.groups) if (g.value === f.axis && g.category?.crosses === 'max') put(g.category.node, 'crosses', 'autoZero');
  },
  'blank-as-zero'(chart, f) {
    put(chart.node, 'dispBlanksAs', 'gap');
    // The false zero held the axis at zero. Without it Office might zoom in, so keep the axis where it was.
    for (const a of new Set(chart.groups.filter((g) => g.zeros).map((g) => g.value))) {
      const v = a && !a.log ? chart.groups.filter((g) => g.value === a).flatMap((g) => g.series.flatMap((s) => (s.vals ?? []).filter((x) => x !== null))) : [];
      if (v.length && a.min === null && v.every((x) => x > 0)) put(scaling(a), 'min', 0, SCALING);
      else if (v.length && a.max === null && v.every((x) => x < 0)) put(scaling(a), 'max', 0, SCALING);
    }
  },
  'backwards-time'(chart) {
    for (const c of new Set(chart.groups.map((g) => g.category))) put(scaling(c), 'orientation', c.reversed ? 'minMax' : 'maxMin', SCALING);
    // Turning the time axis would carry the numbers to the other side of the chart, so send them back.
    for (const a of new Set(chart.groups.map((g) => g.value))) if (a && a.crossesAt === null && a.crosses !== 'min') put(a.node, 'crosses', a.crosses === 'max' ? 'autoZero' : 'max', AFTER);
  },
  'stacked-lines'(chart, f) { put(f.group.node, 'grouping', 'standard'); },
  'bubble-width'(chart, f) { detach(kid(f.group.node, 'sizeRepresents')); },
  'two-scales'(chart, f) {
    const min = f.union[0] > 0 && chart.groups.some((g) => g.kind !== 'line') ? 0 : f.union[0];
    for (const a of f.axes) { put(scaling(a), 'max', f.union[1], SCALING); put(scaling(a), 'min', min, SCALING); detach(kid(a.node, 'majorUnit')); detach(kid(a.node, 'minorUnit')); }
  },
  'three-d'(chart) {
    for (const g of chart.groups) {
      if (!g.three) continue;
      rename(g.node, g.tag.replace('3D', ''));
      for (const n of ['gapDepth', 'shape']) for (const x of [g.node, ...g.series.map((s) => s.node)]) detach(kid(x, n));
      for (const x of [...find(g.node, 'sp3d'), ...find(g.node, 'scene3d')]) detach(x);
      kids(g.node, 'axId').slice(2).forEach(detach);
      if (g.kind === 'bar') {
        if (g.grouping === 'standard') put(g.node, 'grouping', 'clustered');
        // Flat stacked bars sit side by side unless they are told to overlap fully.
        if (/stacked/i.test(g.grouping)) { const at = g.node.children.findIndex((c) => c.local === 'axId'); g.node.children.splice(at, 0, { name: sibling(g.node.children[at], 'overlap'), local: 'overlap', attrs: ' val="100"', children: [], parent: g.node, short: true }); }
      }
      if (g.kind === 'pie') put(g.node, 'firstSliceAng', Math.round((((chart.view?.y ?? 0) % 360) + 360) % 360));
    }
    for (const n of ['view3D', 'floor', 'sideWall', 'backWall']) detach(kid(chart.node, n));
    kids(kid(chart.node, 'plotArea'), 'serAx').forEach(detach);
  },
};
// Flattening comes first, because a flat chart may turn out to have a cut axis too.
const ORDER = ['three-d', 'stacked-lines', 'blank-as-zero', 'backwards-time', 'bubble-width', 'flipped', 'two-scales', 'cut-axis', 'clipped'];

/** Returns the new XML and the ids that are really gone when the result is checked again. */
export function repair(model, findings) {
  // A repair can bring up something it used to hide: flat bars may have a cut axis, plain lines a false zero. That goes too.
  const wanted = new Set(findings.map((f) => f.id)), known = new Set(judge(model).map((f) => f.id)), root = parseXml(serialize(model.root));
  // Numbers that came from the sheet are not in the chart's own XML, so carry them over.
  const again = () => {
    const c = parseChart(root);
    c.all.forEach((s, i) => { const { vals, cats, catFmt, catNumeric, fmt, name, sizes, errors, texts } = model.all[i]; Object.assign(s, { vals, cats, catFmt, catNumeric, fmt, name, sizes, errors, texts }); });
    return Object.assign(c, { title: model.title, again });
  };
  for (let round = 0; round < 3; round++) {
    let changed = false;
    for (const id of ORDER) {
      if (!wanted.has(id) && known.has(id)) continue;
      const c = again();
      for (const f of judge(c).filter((x) => x.id === id && x.fixable)) { REPAIRS[id](c, f); changed = true; }
    }
    if (!changed) break;
  }
  const result = again(), still = new Set(judge(result).map((f) => f.id)), ids = [...wanted].filter((id) => !still.has(id));
  return ids.length ? { xml: serialize(root), ids, model: result } : { xml: null, ids: [], model };
}
