// Draws a chart from its data as a small SVG: once the way the file draws it, once the way it should be.
import { baseline, scale, spans } from './axis.js';
import { repair } from './fix.js';
import { clip, escapeHtml as esc, percent, show } from './words.js';

const W = 420, H = 270, FALLBACK = ['#4472c4', '#ed7d31', '#a5a5a5', '#ffc000', '#5b9bd5', '#70ad47'];
const r = (n) => +n.toFixed(1);
const wide = (s, size = 12) => [...String(s)].reduce((a, c) => a + (/[ilI.,:;|'! ]/.test(c) ? 0.3 : /[mwMW%@]/.test(c) ? 0.88 : c > '\u2e7f' ? 1 : 0.56), 0) * size;
const text = (x, y, s, { anchor = 'middle', size = 12, bold = false, fill = 'currentColor', soft = false } = {}) => `<text x="${r(x)}" y="${r(y)}" font-size="${size}" text-anchor="${anchor}" fill="${fill}"${bold ? ' font-weight="600"' : ''}${soft ? ' opacity=".75"' : ''}>${esc(s)}</text>`;
const fit = (s, w, size = 12) => { let t = clip(s, 60); while (t.length > 2 && wide(t, size) > w) t = `${t.replace(/\u2026$/, '').slice(0, -1).trimEnd()}\u2026`; return t; };
const shade = (hex, k) => `#${[1, 3, 5].map((i) => Math.max(0, Math.min(255, Math.round(parseInt(hex.slice(i, i + 2), 16) * k))).toString(16).padStart(2, '0')).join('')}`;

const painter = (theme) => {
  const slot = { tx1: 'dk1', bg1: 'lt1', tx2: 'dk2', bg2: 'lt2' };
  const get = (c) => { if (!c || c[0] === '#') return c || null; const k = Object.hasOwn(slot, c) ? slot[c] : c; return Object.hasOwn(theme, k) ? theme[k] : null; };
  const nth = (i) => { const n = i % 6, c = theme[`accent${n + 1}`] ?? FALLBACK[n], turn = Math.floor(i / 6); return turn ? shade(c, turn % 2 ? 0.65 : 1.25) : c; };
  return { series: (s, i) => get(s.colour) ?? nth(i), point: (s, i) => get(s.points.get(i)) ?? nth(i) };
};
const caption = (s, v, i, total) => { const l = s.labels, typed = l.typed.find((x) => x.index === i); return typed ? clip(typed.text, 18) : l.percent && total ? percent(Math.abs(v) / total) : show(v, s.fmt); };

function pie(chart, g, paint) {
  const s = g.series[0], v = (s.vals ?? []).map((x) => Math.abs(x ?? 0)), total = v.reduce((a, b) => a + b, 0);
  if (!total) return '';
  const tilt = g.three ? Math.sin((Math.max(10, Math.min(80, chart.view?.x || 30)) * Math.PI) / 180) : 1;
  const R = g.three ? 108 : 92, cx = W / 2, cy = H / 2 - (g.three ? 12 : 0), ry = R * tilt, deep = g.three ? 30 * Math.sqrt(1 - tilt * tilt) + 6 : 0, hole = g.kind === 'doughnut' ? R * ((g.holeSize ?? 50) / 100) : 0;
  const at = (a, q = 1, down = 0) => `${r(cx + Math.sin(a) * R * q)} ${r(cy - Math.cos(a) * ry * q + down)}`;
  let turn = ((g.three ? chart.view?.y ?? 0 : g.start ?? 0) * Math.PI) / 180, walls = '', tops = '', words = '';
  const many = v.filter(Boolean).length;
  v.forEach((x, i) => {
    if (!x) return;
    const a = turn, b = turn + (x / total) * Math.PI * 2 * 0.99999, mid = (a + b) / 2, big = b - a > Math.PI ? 1 : 0, c = paint.point(s, i);
    turn = turn + (x / total) * Math.PI * 2;
    if (deep) for (let k = Math.floor(a / Math.PI / 2) - 1; k <= Math.ceil(b / Math.PI / 2); k++) { // the rim only shows along the front half
      const from = Math.max(a, Math.PI * (2 * k + 0.5)), to = Math.min(b, Math.PI * (2 * k + 1.5));
      if (to > from) walls += `<path fill="${shade(c, 0.68)}" d="M${at(from)}A${R} ${r(ry)} 0 0 1 ${at(to)}L${at(to, 1, deep)}A${R} ${r(ry)} 0 0 0 ${at(from, 1, deep)}z"/>`;
    }
    const q = hole / R;
    tops += `<path fill="${c}" stroke="var(--paper,#fff)" stroke-width="1.5" d="M${hole ? at(a, q) : `${cx} ${cy}`}L${at(a)}A${R} ${r(ry)} 0 ${big} 1 ${at(b)}${hole ? `L${at(b, q)}A${hole} ${hole} 0 ${big} 0 ${at(a, q)}` : ''}z"/>`;
    if (many > 14 && x / total < 0.04) return;
    const px = cx + Math.sin(mid) * (R + 12), py = cy - Math.cos(mid) * (ry + 12) + (Math.cos(mid) < 0 ? deep : 0) + 4, side = Math.sin(mid), anchor = Math.abs(side) < 0.25 ? 'middle' : side > 0 ? 'start' : 'end', room = anchor === 'start' ? W - px - 4 : anchor === 'end' ? px - 4 : 170;
    const value = s.labels.shown || many <= 8 ? caption(s, s.vals[i], i, total) : '', name = fit(s.cats?.[i]?.text ?? '', Math.max(24, (room - wide(value)) * 1.1));
    words += text(px, py, `${name} ${value}`.trim(), { anchor });
  });
  return walls + tops + words;
}

function plot(chart, paint, { time, toLeft } = {}) {
  const groups = chart.groups.filter((g) => ['bar', 'line', 'area'].includes(g.kind)), side = groups[0]?.horizontal;
  const axes = [...new Set(groups.map((g) => g.value))], scales = new Map(axes.map((a) => [a, scale(chart, a)]));
  if (!groups.length || [...scales.values()].some((x) => !x)) return '';
  const n = time?.length ?? Math.max(1, ...groups.flatMap((g) => g.series.map((s) => s.vals?.length ?? 0))), cats = groups.flatMap((g) => g.series).find((s) => s.cats)?.cats ?? [], many = chart.all.length > 1;
  const ticks = (sc) => { if (sc.log) { const t = []; for (let x = sc.min; x <= sc.max * 1.0001 && t.length < 12; x *= sc.log) t.push(x); return t; } const by = (sc.max - sc.min) / sc.step > 12 ? (sc.max - sc.min) / 6 : sc.step, t = []; for (let i = 0; i < 14; i++) { const x = +(sc.min + i * by).toPrecision(12); if (x > sc.max * (1 + 1e-9) + 1e-12) break; t.push(x); } return t; };
  const fmtOf = (a) => (a && !a.linked && a.fmt && a.fmt !== 'General' ? a.fmt : groups.find((g) => g.value === a).series[0]?.fmt ?? ''), name = (a, x) => (a?.hidden ? '' : scales.get(a).share ? percent(x) : show(x, fmtOf(a)));
  const catText = (i) => cats[i]?.text ?? String(i + 1), top = many ? 34 : 14;
  const left = side ? Math.min(150, Math.max(...Array.from({ length: n }, (_, i) => wide(clip(catText(i), 22)))) + 12) : Math.max(10, ...ticks(scales.get(axes[0])).map((x) => wide(name(axes[0], x)))) + 12;
  const right = !side && axes[1] ? Math.max(8, ...ticks(scales.get(axes[1])).map((x) => wide(name(axes[1], x)))) + 12 : side ? Math.max(16, wide(name(axes[0], ticks(scales.get(axes[0])).at(-1))) / 2 + 3) : 16, x0 = left, x1 = W - right, y0 = top, y1 = H - 28;
  const pos = (a, v) => { const sc = scales.get(a), c = Math.min(sc.max, Math.max(sc.min, v)), t = sc.log ? Math.log(Math.max(c, sc.min) / sc.min) / Math.log(sc.max / sc.min) : (c - sc.min) / (sc.max - sc.min), u = a?.reversed ? 1 - t : t; return side ? x0 + u * (x1 - x0) : y1 - u * (y1 - y0); };
  let out = '';
  if (many) { let x = x0; chart.all.slice(0, 6).forEach((s, i) => { const t = fit(s.name || `Series ${i + 1}`, 100); if (x + wide(t) + 24 > W) return; out += `<rect x="${r(x)}" y="6" width="10" height="10" rx="2" fill="${paint.series(s, i)}"/>${text(x + 15, 15, t, { anchor: 'start' })}`; x += wide(t) + 32; }); }
  axes.forEach((a, k) => { for (const t of ticks(scales.get(a))) { const p = pos(a, t); if (!k) out += `<path stroke="currentColor" stroke-opacity=".18" d="${side ? `M${r(p)} ${y0}V${y1}` : `M${r(x0)} ${r(p)}H${r(x1)}`}"/>`; const s = name(a, t); if (s) out += side ? text(p, H - 10, s, { soft: true }) : text(k ? x1 + 6 : x0 - 6, p + 4, s, { anchor: k ? 'start' : 'end', soft: true }); } });
  const band = (side ? y1 - y0 : x1 - x0) / n, back = groups[0].category?.reversed;
  const t0 = time && Math.min(...time), t1 = time && Math.max(...time), centre = (i) => {
    if (time) { const u = (time[i] - t0) / (t1 - t0); return x0 + 14 + (toLeft ? 1 - u : u) * (x1 - x0 - 28); }
    const j = back ? n - 1 - i : i;
    return side ? y1 - (j + 0.5) * band : x0 + (j + 0.5) * band;
  };
  let lastEnd = -1e9;
  for (const i of [...Array(n).keys()].sort((a, b) => centre(a) - centre(b))) {
    if (chart.groups[0].category?.hidden) break;
    const c = centre(i);
    if (side) { if (c - lastEnd >= 13) { out += text(x0 - 6, c + 4, clip(fit(catText(i), left - 10), 22), { anchor: 'end' }); lastEnd = c; } continue; }
    const s = n > 14 ? clip(catText(i), 10) : fit(catText(i), Math.max(30, time ? 60 : band - 4)), w = wide(s);
    if (c - w / 2 > lastEnd + 3) { out += text(Math.max(w / 2 + 2, Math.min(W - w / 2 - 2, c)), H - 10, s); lastEnd = c + w / 2; }
  }
  const index = new Map(chart.all.map((s, i) => [s, i])), order = { area: 0, bar: 1, line: 2 };
  for (const g of [...groups].sort((a, b) => order[a.kind] - order[b.kind])) {
    const sc = scales.get(g.value), base = baseline(g, sc), sp = spans(g).map((s) => s.slice(0, n)), stacked = /stacked/i.test(g.grouping), k = stacked ? 1 : g.series.length, size = time ? Math.max(3, 0.6 * (x1 - x0) / n) : band * 0.7, one = size / k;
    if (g.kind === 'bar') g.series.forEach((s, j) => sp[j].forEach((p, i) => {
      if (!p) return;
      const a = pos(g.value, stacked ? Math.max(p[0], sc.min) : base), b = pos(g.value, p[1]), c = centre(i) - size / 2 + (stacked ? 0 : (side ? k - 1 - j : j) * one), fill = s.points.size ? paint.point(s, i) : paint.series(s, index.get(s)), t = one * 0.94, lo = Math.min(a, b), len = Math.abs(a - b), d = g.three ? Math.min(9, t * 0.35) : 0;
      if (g.three && /cone|pyramid/i.test(g.shape) && !side) out += `<path fill="${fill}" d="M${r(c)} ${r(a)}h${r(t)}L${r(c + t / 2)} ${r(b)}z"/><path fill="${shade(fill, 0.7)}" d="M${r(c + t)} ${r(a)}l${r(d)} ${r(-d)}L${r(c + t / 2)} ${r(b)}z"/>`;
      else out += (d ? (side ? `<path fill="${shade(fill, 1.2)}" d="M${r(lo)} ${r(c)}l${r(d)} ${r(-d)}h${r(len)}l${r(-d)} ${r(d)}z"/><path fill="${shade(fill, 0.7)}" d="M${r(lo + len)} ${r(c)}l${r(d)} ${r(-d)}v${r(t)}l${r(-d)} ${r(d)}z"/>` : `<path fill="${shade(fill, 1.2)}" d="M${r(c)} ${r(lo)}l${r(d)} ${r(-d)}h${r(t)}l${r(-d)} ${r(d)}z"/><path fill="${shade(fill, 0.7)}" d="M${r(c + t)} ${r(lo)}l${r(d)} ${r(-d)}v${r(len)}l${r(-d)} ${r(d)}z"/>`) : '')
        + `<rect fill="${fill}" ${side ? `x="${r(lo)}" y="${r(c)}" width="${r(len)}" height="${r(t)}"` : `x="${r(c)}" y="${r(lo)}" width="${r(t)}" height="${r(len)}"`}/>`;
      const l = caption(s, s.vals[i], i, 0), roomy = side ? t >= 11 : wide(l, 11) <= band * (k > 1 ? 0.5 : 1);
      if ((s.labels.shown || (chart.all.length === 1 && n <= 8)) && !stacked && roomy) out += side ? text(Math.min(b + 5 + d, W - wide(l, 11) - 2), c + t / 2 + 4, l, { anchor: 'start', size: 11, bold: true }) : text(c + t / 2, Math.max(11, Math.min(a, b) - 5 - d), l, { size: 11, bold: true });
    }));
    else g.series.forEach((s, j) => {
      const c = paint.series(s, index.get(s)), runs = [[]];
      sp[j].forEach((p, i) => { if (p) runs.at(-1).push([centre(i), pos(g.value, p[1]), pos(g.value, g.kind === 'area' && stacked ? Math.max(p[0], sc.min) : base)]); else if (runs.at(-1).length) runs.push([]); });
      for (const run of runs) {
        if (!run.length) continue;
        const line = run.map((q, i) => `${i ? 'L' : 'M'}${r(q[0])} ${r(q[1])}`).join('');
        out += g.kind === 'area' ? `<path fill="${c}" fill-opacity=".85" d="${line}${[...run].reverse().map((q) => `L${r(q[0])} ${r(q[2])}`).join('')}z"/>` : `<path fill="none" stroke="${c}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round" d="${line}"/>${n <= 24 ? run.map((q) => `<circle cx="${r(q[0])}" cy="${r(q[1])}" r="3.5" fill="${c}"/>`).join('') : ''}`;
      }
    });
    if (!side && base > sc.min && base < sc.max) out += `<path stroke="currentColor" stroke-opacity=".5" d="M${r(x0)} ${r(pos(g.value, base))}H${r(x1)}"/>`;
  }
  return out;
}

function bubbles(chart, g, paint) {
  const pts = g.series.flatMap((s, j) => (s.vals ?? []).map((y, i) => ({ x: s.cats?.[i]?.num ?? i + 1, y, z: s.sizes?.[i] ?? 0, c: paint.series(s, j), t: s.name }))).filter((p) => p.y !== null && p.z > 0);
  if (!pts.length) return '';
  const top = Math.max(...pts.map((p) => p.z)), span = (k) => { const v = pts.map((p) => p[k]), lo = Math.min(...v), hi = Math.max(...v), d = (hi - lo || Math.abs(hi) || 1) * 0.3; return [lo - d, hi + d]; }, [ax, bx] = span('x'), [ay, by] = span('y');
  return `<path fill="none" stroke="currentColor" stroke-opacity=".4" d="M30 12V246H410"/>${pts.map((p) => { const q = p.z / top, R = 46 * (g.sizeBy === 'w' ? q : Math.sqrt(q)), x = 30 + ((p.x - ax) / (bx - ax)) * 380, y = 246 - ((p.y - ay) / (by - ay)) * 234; return `<circle cx="${r(x)}" cy="${r(y)}" r="${r(R)}" fill="${p.c}" fill-opacity=".75"/>${text(x, y + 4, show(p.z), { size: 11, bold: true })}`; }).join('')}`;
}

function draw(chart, theme, options, alt) {
  const paint = painter(theme), g = chart.groups[0];
  const body = g.kind === 'pie' || g.kind === 'doughnut' ? pie(chart, g, paint) : g.kind === 'bubble' ? bubbles(chart, g, paint) : plot(chart, paint, options);
  return body ? `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(alt)}" font-family="inherit, sans-serif">${body}</svg>` : null;
}

const DRAWABLE = 400;
const asBars = (chart, keep) => {
  const g = chart.groups[0], s = g.series[0], pick = (a) => a?.filter((_, i) => keep.includes(i)) ?? null;
  const series = { ...s, vals: pick(s.vals), cats: pick(s.cats), points: new Map(keep.map((k, i) => [i, s.points.get(k)]).filter((x) => x[1])), labels: { shown: true, typed: [] } }, value = { reversed: false, linked: true };
  return { ...chart, all: [series], groups: [{ ...g, kind: 'bar', three: false, horizontal: true, grouping: 'clustered', series: [series], value, category: { reversed: true } }] };
};

/** {before, after}: SVG text, or nothing for chart types this cannot draw. */
export function pictures(c, theme) {
  const m = c.model, has = (id) => c.findings.find((f) => f.id === id), g = m.groups[0];
  if (m.all.some((s) => (s.vals?.length ?? 0) > DRAWABLE) || m.all.length > 40) return {};
  const before = draw(m, theme, {}, `${c.title || 'Chart'}, as it is drawn in the file`);
  if (!before) return {};
  const fixable = c.findings.filter((f) => f.fixable);
  let after = fixable.length ? repair(m, fixable).model : m, options = {}, changed = after !== m;
  const s = after.groups[0].series[0], all = (s?.vals ?? []).map((_, i) => i);
  if (has('total-slice') && g.kind === 'pie') { after = asBars(after, all.filter((i) => i !== has('total-slice').slice)); changed = true; }
  else if ((has('pie-total') || has('negative-slice')) && g.kind === 'pie') { after = asBars(after, all); changed = true; }
  const late = has('backwards-time');
  let turned = false;
  if (late && !late.fixable) { const f = (x) => (x ? [...x].reverse() : x), turn = !after.groups[0].category?.reversed; turned = turn; after = { ...after, groups: after.groups.map((q) => ({ ...q, category: { ...q.category, reversed: false }, series: turn ? q.series.map((x) => ({ ...x, vals: f(x.vals), cats: f(x.cats), points: new Map(), labels: { ...x.labels, typed: [] } })) : q.series })) }; after.all = after.groups.flatMap((q) => q.series); changed = true; }
  if (has('uneven-time')) { const t = has('uneven-time').time, time = turned ? [...t].reverse() : t; options = { time, toLeft: !late && (time[0] > time.at(-1)) !== !!after.groups[0].category?.reversed }; changed = true; }
  if (has('log-scale') && g.kind !== 'line') { const swap = new Map(after.axes.map((a) => [a, a.log ? { ...a, log: null, min: null, max: null, major: null } : a])); after = { ...after, groups: after.groups.map((q) => ({ ...q, value: swap.get(q.value) ?? q.value })) }; changed = true; }
  if (has('fake-label')) { after = { ...after, groups: after.groups.map((q) => ({ ...q, series: q.series.map((x) => ({ ...x, labels: { ...x.labels, typed: [] } })) })) }; after.all = after.groups.flatMap((q) => q.series); changed = true; }
  const redrawn = changed ? draw(after, theme, options, `${c.title || 'Chart'}, drawn to match its numbers`) : null;
  return redrawn && redrawn !== before ? { before, after: redrawn } : { before };
}
