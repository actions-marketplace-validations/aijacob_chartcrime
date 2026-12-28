// The checks. Each one measures the difference between what the data says and what the drawing shows.
import { attr } from './office/xml.js';
import { baseline, byDate, falseZero, scale, spans } from './axis.js';
import { isDateFormat, readTimes } from './time.js';
import { clip, list, more, percent, plural, quote, show, times } from './words.js';

export const LEVELS = ['crime', 'suspicious', 'tip'];
export const CHECKS = {
  'cut-axis': 'Bars or areas on an axis that does not start at zero',
  clipped: 'Values that run off the end of the axis',
  flipped: 'A value axis that runs upside down',
  'blank-as-zero': 'Missing values that a line draws as zero',
  'backwards-time': 'Time that runs from right to left',
  'uneven-time': 'Uneven time gaps drawn at even spacing',
  'stacked-lines': 'Lines stacked on top of each other',
  'log-scale': 'Bars or areas on a logarithmic axis, or lines on one that is not labelled',
  'three-d': '3-D effects that change how big things look',
  'bubble-width': 'Bubbles sized by width, so areas grow with the square',
  'pie-total': 'Pie slices that do not add up to 100%',
  'total-slice': 'A pie that includes its own total as a slice',
  'negative-slice': 'Negative numbers in a pie',
  'crowded-pie': 'A pie with too many slices to compare',
  'two-scales': 'Two value axes with different scales',
  'uneven-neighbours': 'Charts on one slide that look alike but use different scales',
  'fake-label': 'A typed label that disagrees with the value it sits on',
  'old-numbers': 'A chart that shows other numbers than its own data sheet',
  'left-out': 'Rows next to the charted range that the chart leaves out',
  'hidden-rows': 'Hidden rows or columns that the chart skips',
  'no-scale': 'No axis numbers and no labels',
  'zoomed-line': 'A line chart zoomed in on a small change',
};
/** Checks whose repair cannot change what the data says. */
export const FIXABLE = new Set(['cut-axis', 'clipped', 'flipped', 'blank-as-zero', 'backwards-time', 'stacked-lines', 'three-d', 'bubble-width', 'two-scales']);

const TIMEISH = /^(line|area|bar)$/;
const RTL = /[\u0590-\u08ff]/;
const TOTAL = /^(grand\s+|sub\s?)?(total|totals|sum|all|overall|gesamt|summe|total général|totale|totaal|итого|всего|合計|总计|總計|المجموع|الإجمالي)\b|\btotal$/iu;
const RANKING = /\b(rank|ranking|ranked|position|place|placing|standing|league|chart position|seed|grade|depth|below|golf|pace|error rate|priority)\b/i;
const UNITLESS = /general|^[#0,. ]+$/i;
const unitOf = (f) => { const s = (f ?? '').split(';')[0].replace(/\[\$([^\]-]*)[^\]]*\]/g, '$1'); return /%/.test(s) ? '%' : /[$€£¥₹₽₩]|AED|USD|EUR|GBP|INR/.exec(s.replace(/["\\]/g, ''))?.[0] ?? null; };

/** A format without its literal text: 0"%" writes a percent sign behind 45, while 0% turns 0.45 into 45%. */
const bare = (f) => (f ?? '').replace(/"[^"]*"|\\./g, '');

const label = (chart, s, i) => {
  const c = clip(s.cats?.[i]?.text || `point ${i + 1}`, 30), many = chart.all.length > 1 && s.name;
  return many ? `${quote(s.name, 30)} in ${quote(c)}` : quote(c);
};
const numbers = (s) => (s.vals ?? []).filter((v) => v !== null);
const words = (chart) => [chart.title, ...chart.axes.map((a) => a.title), ...chart.all.map((s) => s.name)].join(' ');

/** Smallest and largest drawn thing of a group, stacks counted as one. */
function extremes(group, base) {
  const out = [];
  const add = (v, s, i) => { if (v !== null && v !== 0) out.push({ v, s, i }); };
  if (/stacked/i.test(group.grouping)) {
    const sp = spans(group), n = Math.max(0, ...sp.map((s) => s.length));
    for (let i = 0; i < n; i++) { let top = null, at = 0; sp.forEach((s, k) => { if (s[i] && (top === null || Math.abs(s[i][1]) > Math.abs(top))) { top = s[i][1]; at = k; } }); add(top, group.series[at], i); }
  } else group.series.forEach((s) => s.vals?.forEach((v, i) => add(v, s, i)));
  const side = out.filter((p) => (base > 0 ? p.v > 0 : p.v < 0)).map((p) => ({ ...p, size: Math.abs(p.v) }));
  if (side.length < 2 || side.length < out.length) return null;
  side.sort((a, b) => a.size - b.size);
  return [side[0], side.at(-1)];
}

const RULES = {
  'cut-axis'(chart, add) {
    for (const g of chart.groups) {
      if (g.kind !== 'bar' && g.kind !== 'area' || g.value?.log) continue;
      const sc = scale(chart, g.value);
      if (!sc) continue;
      const base = baseline(g, sc);
      if (!base) continue;
      const pair = extremes(g, base);
      if (!pair) continue;
      const [a, b] = pair, real = b.size / a.size, from = Math.abs(base), said = (p) => `${name(p)} (${show(p.v, p.s.fmt)})`;
      if (/^(max|min)$/.test(g.category?.crosses) && from >= b.size && real >= 1.0005) {
        // On a reversed axis this puts the bars back on the floor, so there it is not a trick.
        if (!g.value.reversed && !/stacked/i.test(g.grouping)) add({ level: 'crime', title: 'Bars that grow from the wrong end', text: `The bars start at ${show(base, g.series[0].fmt)}, the far end of the axis, instead of at zero. ${label(chart, b.s, b.i)} (${show(b.v, b.s.fmt)}) is ${more(real)}${real >= 2 ? ' as' : ' than'} ${label(chart, a.s, a.i)} (${show(a.v, a.s.fmt)}), but it gets the shorter bar.`, fix: 'Let the other axis cross at zero: Format Axis, "Axis crosses", Automatic.', axis: g.value, base });
        continue;
      }
      const inside = g.kind === 'bar' ? g.series.flatMap(numbers).some((v) => Math.abs(v) < from && v !== 0) : false;
      if (real < 1.0005 || (inside && a.size < from && sc.min === 0)) continue;
      const drawn = a.size <= from ? Infinity : (b.size - from) / (a.size - from), thing = g.kind === 'area' ? 'area' : 'bar', way = g.horizontal ? 'long' : 'tall';
      if (drawn / real < 1.1) continue;
      const total = /stacked/i.test(g.grouping) && g.series.length > 1, name = (p) => (total ? `the ${quote(p.s.cats?.[p.i]?.text || `${p.i + 1}`)} stack` : label(chart, p.s, p.i));
      const start = sc.autoMin && !g.category?.crossesAt ? `Office starts this axis at about ${show(base, g.series[0].fmt)} by itself, because the values are close together.` : `The axis starts at ${show(base, g.value?.linked ? g.series[0].fmt : g.value?.fmt ?? g.series[0].fmt)}, not zero.`;
      const gap = Number.isFinite(drawn) ? `${said(b)} is ${more(real)}${real >= 2 ? ' as' : ' than'} ${said(a)}, but its ${thing} is drawn ${times(drawn)} as ${way}.` : `${name(a)} is ${show(a.v, a.s.fmt)}, but nothing of it is drawn.`;
      add({ level: 'crime', title: thing === 'bar' ? 'Bars that do not start at zero' : 'An area that does not start at zero', text: `${start} ${gap[0].toUpperCase()}${gap.slice(1)}${g.value?.hidden ? ' The axis is hidden, so nobody can see that.' : ''}`,
        fix: `Start the axis at zero, or use a line chart if the small differences are the point.`, factor: Number.isFinite(drawn) ? drawn / real : null, real, drawn: Number.isFinite(drawn) ? drawn : null, axis: g.value, base });
    }
  },
  clipped(chart, add) {
    for (const g of chart.groups) {
      if (!['bar', 'line', 'area'].includes(g.kind)) continue;
      const sc = scale(chart, g.value);
      if (!sc || (sc.autoMax && sc.autoMin)) continue;
      const over = [], out = (p) => (!sc.autoMax && sc.max > 0 && p[1] > sc.max * (1 + 1e-9)) || (!sc.autoMin && p[1] < sc.min && (sc.min < 0 || g.kind === 'line'));
      spans(g).forEach((s, k) => { const o = s.map((p, i) => (p && g.series[k].vals[i] !== null && out(p) ? { k, i, v: p[1] } : null)).filter(Boolean); if (!g.series[k].unseen && o.length < s.filter(Boolean).length) over.push(...o); });
      if (!over.length || over.length > g.series.reduce((a, s) => a + numbers(s).length, 0) / 3) continue; // mostly or fully outside means a helper series
      const worst = over.reduce((a, b) => (Math.abs(b.v) > Math.abs(a.v) ? b : a)), s = g.series[worst.k], limit = worst.v > sc.max ? sc.max : sc.min;
      if (Math.abs(worst.v - limit) < (sc.max - sc.min) * 0.02) continue;
      add({ level: g.kind === 'line' ? 'suspicious' : 'crime', title: 'Values that run off the chart', text: `The axis ends at ${show(limit, s.fmt)}, but ${label(chart, s, worst.i)} is ${show(worst.v, s.fmt)}${over.length > 1 ? `, and ${plural(over.length - 1, 'more value')} also ${over.length === 2 ? 'does' : 'do'} not fit` : ''}. The part outside is cut off without a mark.`,
        fix: 'Let the axis run past the largest value, or say on the chart that it is cut off.', factor: Math.abs(worst.v / limit), axis: g.value, side: worst.v > sc.max ? 'max' : 'min' });
    }
  },
  flipped(chart, add) {
    if (RANKING.test(words(chart))) return;
    for (const g of chart.groups) {
      const a = g.value;
      if (!a?.reversed || !['bar', 'line', 'area', 'scatter', 'stock'].includes(g.kind) || g.horizontal || chart.groups.indexOf(g) !== chart.groups.findIndex((x) => x.value === a)) continue;
      if (g.series.flatMap(numbers).every((v) => v <= 0)) continue; // depths and losses are often drawn downwards on purpose
      const second = chart.groups.some((x) => x.value && x.value !== a && !x.value.reversed);
      add({ level: second ? 'suspicious' : 'crime', title: 'The axis is upside down', text: `Bigger numbers are drawn lower${second ? ' on one of the two axes' : ''}, so a rise looks like a fall.`, fix: 'Turn off "Values in reverse order" for this axis.', axis: a });
    }
  },
  'blank-as-zero'(chart, add) {
    for (const g of chart.groups) {
      if (g.kind !== 'line' || /stacked/i.test(g.grouping) || g.value?.log) continue;
      for (const s of g.series) {
        const typed = s.texts ?? new Set(), at = [...(s.vals ?? []).keys()], real = at.filter((i) => s.vals[i] !== null && !typed.has(i)).map((i) => s.vals[i]);
        const empty = at.filter((i) => falseZero(g, s, i)), bad = empty.length ? empty : [...typed];
        if (s.unseen || real.length < 2 || !bad.length || !(real.every((v) => v > 0) || real.every((v) => v < 0))) continue; // a real zero makes a false one hard to call
        const names = bad.slice(0, bad.length > 3 ? 2 : 3).map((i) => (s.cats?.[i]?.text ? quote(s.cats[i].text, 24) : `point ${i + 1}`)), rest = bad.length - names.length, near = real.reduce((a, b) => (Math.abs(b) < Math.abs(a) ? b : a));
        const who = rest ? `${names.join(', ')} and ${rest} more` : list(names), line = chart.all.length > 1 && s.name ? `the line ${quote(s.name, 24)}` : 'the line';
        add({ level: 'crime', title: empty.length ? 'Missing values drawn as zero' : 'Text drawn as zero', text: `${who} ${bad.length > 1 ? 'have' : 'has'} ${empty.length ? 'no value' : 'text instead of a number'}, so ${line} drops to 0 there. The ${near > 0 ? 'lowest' : 'highest'} real value is ${show(near, s.fmt)}.`,
          fix: empty.length ? 'Under Select Data, "Hidden and Empty Cells", show empty cells as gaps.' : 'Clear those cells, or put =NA() in them, so the line leaves a gap.', fixable: empty.length > 0 && !typed.size, group: g });
        break;
      }
    }
  },
  'backwards-time'(chart, add) {
    if (RTL.test(words(chart) + (chart.all[0]?.cats ?? []).map((c) => c?.text ?? '').join(''))) return;
    /** Null when the group is not about time, otherwise whether its axis goes from new to old. */
    const back = (g) => {
      const t = TIMEISH.test(g.kind) && !g.horizontal && g.series.length ? readTimes(g.series[0].cats, chart.date1904) : null;
      if (!t) return null;
      const down = t.every((x, i) => !i || x.t < t[i - 1].t), up = t.every((x, i) => !i || x.t > t[i - 1].t), sorted = byDate(g);
      return { down: down && !sorted, is: (down && !sorted && !g.category?.reversed) || ((up || (down && sorted)) && !!g.category?.reversed) };
    };
    for (const g of chart.groups) {
      const b = back(g);
      if (!b?.is) continue;
      const c = g.series[0].cats, first = b.down ? c[0] : c.at(-1), last = b.down ? c.at(-1) : c[0];
      add({ level: 'crime', fixable: chart.groups.every((x) => x.category && !x.horizontal && !!x.category.reversed === !!g.category?.reversed && back(x)?.is !== false), title: 'Time runs backwards', text: `The chart goes from ${quote(first.text)} on the left to ${quote(last.text)} on the right, so growth looks like decline and the other way round.`, fix: 'Sort the data from oldest to newest, or turn the time axis around.' });
      return;
    }
  },
  'uneven-time'(chart, add) {
    for (const g of chart.groups) {
      if (!TIMEISH.test(g.kind) || g.horizontal || !g.series.length || g.category?.type === 'dateAx') continue;
      const s = g.series[0], t = readTimes(s.cats, chart.date1904);
      if (!t || (g.category?.auto && s.catNumeric && isDateFormat(s.catFmt))) continue; // Office spaces real dates by itself
      const dir = Math.sign(t[1].t - t[0].t), gaps = t.slice(1).map((x, i) => (x.t - t[i].t) * dir);
      if (!dir || gaps.some((x) => x <= 0)) continue;
      const lo = Math.min(...gaps), hi = Math.max(...gaps);
      if (t[0].unit === 'day' && hi * 365.25 < 6) continue; // weekends and holidays
      const ratio = hi / lo;
      if (ratio < (g.kind === 'bar' ? 2.9 : 1.8)) continue;
      const i = gaps.indexOf(hi), j = gaps.indexOf(lo), c = (k) => clip(s.cats[k].text, 20);
      add({ level: g.kind === 'bar' || ratio < 2.9 ? 'suspicious' : 'crime', title: 'Uneven time steps, drawn evenly', text: `${c(i)} to ${c(i + 1)} takes as much room as ${c(j)} to ${c(j + 1)}, but it is ${times(ratio)} as long.${g.kind === 'bar' ? '' : ' That makes slow changes look steep.'}`, fix: 'Use a date axis, or a scatter chart with lines, so the spacing follows the calendar.', factor: ratio, time: t.map((x) => x.t) });
      return;
    }
  },
  'stacked-lines'(chart, add) {
    for (const g of chart.groups) {
      if (g.kind !== 'line' || !/stacked/i.test(g.grouping) || g.series.length < 2) continue;
      if (g.grouping === 'percentStacked') { add({ level: 'suspicious', title: 'Lines stacked to 100%', text: 'Each line is drawn on top of the ones below it, so only the lowest line can be read from the axis.', fix: 'Use a stacked area or bar chart, or plain lines.', group: g }); continue; }
      const sp = spans(g);
      let hit = null;
      sp.forEach((s, k) => s.forEach((p, i) => { if (k && p && g.series[k].vals[i]) { const d = Math.abs(p[0]); if (!hit || d > hit.d) hit = { k, i, p, d }; } }));
      const sc = scale(chart, g.value);
      if (!hit || !sc || hit.d < (sc.max - sc.min) * 0.02) continue; // too little to see
      const s = g.series[hit.k];
      add({ level: 'crime', title: 'Lines stacked on top of each other', text: `${label(chart, s, hit.i)} is ${show(s.vals[hit.i], s.fmt)}, but its point is drawn at ${show(hit.p[1], s.fmt)}, because the lines below are added to it. Nothing on the chart says so.`, fix: 'Change the chart type from "Stacked line" to "Line".', group: g });
    }
  },
  'log-scale'(chart, add) {
    const said = /\blog(arithmic|\s?scale|10|2)?\b/i.test(words(chart));
    for (const g of chart.groups) {
      const a = g.value, sc = a?.log > 1 ? scale(chart, a) : null;
      if (!sc || !['bar', 'area', 'line'].includes(g.kind)) continue;
      const v = g.series.flatMap(numbers).filter((x) => x > 0), lo = Math.min(...v), hi = Math.max(...v), h = (x) => Math.log(x / sc.min);
      if (v.length < 2 || hi / lo < 1.5) continue;
      if (g.kind === 'line') { if (!said) add({ level: 'suspicious', title: 'A logarithmic axis nobody mentions', text: `Each step up multiplies the value by ${a.log}, so steep growth looks calm. Most readers will take it for a normal axis.`, fix: 'Write "log scale" on the axis, or use a normal one.' }); continue; }
      add({ level: 'crime', title: `${g.kind === 'bar' ? 'Bars' : 'Areas'} on a logarithmic axis`, text: `The largest value is ${times(hi / lo)} the smallest, but ${h(lo) > 0 ? `it is drawn only ${times(h(hi) / h(lo))} as ${g.horizontal ? 'long' : 'tall'}` : `the smallest has no ${g.kind === 'bar' ? 'bar' : 'height'} at all`}. A bar says "this much", and a logarithmic axis breaks that.`, fix: 'Use points or a line on a logarithmic axis, or a normal axis for bars.', factor: h(lo) > 0 ? hi / lo / (h(hi) / h(lo)) : null });
    }
  },
  'three-d'(chart, add) {
    const g = chart.groups.find((x) => x.three && x.kind !== 'surface');
    if (!g) return;
    const pie = g.kind === 'pie', cone = g.kind === 'bar' && /cone|pyramid/i.test(g.shape + g.series.map((s) => attr(s.node.children.find((c) => c.local === 'shape'), 'val') ?? '').join());
    add(pie ? { level: 'crime', title: 'A tilted 3-D pie', text: 'The tilt squashes the back slices, and the rim adds colour to the front ones. The same number looks bigger at the bottom than at the top.', fix: 'Use a flat pie, or bars.' }
      : cone ? { level: 'crime', title: 'Cones instead of bars', text: 'A cone narrows towards the top, so the tallest one shows far less colour than its number deserves.', fix: 'Use flat bars.' }
        // Areas standing behind each other would hide one another when flattened, so those are left to a person.
        : { level: 'suspicious', fixable: chart.groups.every((x) => x.kind !== 'surface' && !(x.kind === 'area' && x.grouping === 'standard' && x.series.length > 1)), title: 'A 3-D chart', text: 'Depth moves the bars away from the axis lines, so values read lower or higher than they are, and front ones can hide the ones behind.', fix: 'Use the flat version of the same chart.' });
  },
  'bubble-width'(chart, add) {
    for (const g of chart.groups) {
      if (g.kind !== 'bubble' || g.sizeBy !== 'w') continue;
      const v = g.series.flatMap((s) => s.sizes ?? []).filter((x) => x > 0), lo = Math.min(...v), hi = Math.max(...v);
      if (v.length < 2 || hi / lo < 1.1) continue;
      add({ level: 'crime', title: 'Bubbles sized by width', text: `The largest value is ${times(hi / lo)} the smallest, but its bubble covers ${times((hi / lo) ** 2)} the area.`, fix: 'Set "Size represents" to "Area of bubbles".', factor: hi / lo, group: g });
    }
  },
  'pie-total'(chart, add) {
    for (const g of chart.groups) {
      if (g.kind !== 'pie' && g.kind !== 'doughnut') continue;
      for (const s of g.kind === 'pie' ? g.series.slice(0, 1) : g.series) {
        const v = numbers(s), sum = v.reduce((a, b) => a + b, 0);
        if (v.length < 2 || v.some((x) => x < 0) || !sum || s.gauge) continue;
        const asShare = unitOf(bare(s.fmt)) === '%', named = unitOf(s.fmt) === '%' || /%|\bper ?cent|\bpercentage/i.test(`${s.name} ${chart.title}`) && !/change|growth|increase|decrease|margin|yield|discount/i.test(`${s.name} ${chart.title}`);
        const whole = asShare ? 1 : named && Math.max(...v) > 1 && Math.max(...v) <= 100 && sum > 20 ? 100 : 0;
        if (!whole) continue;
        const places = Math.max(...v.map((x) => (String(+x.toPrecision(10)).split('.')[1] ?? '').length)), slack = Math.max(whole * 0.011, (v.length * 10 ** -places) / 2);
        if (Math.abs(sum - whole) <= slack) continue;
        const i = s.vals.indexOf(Math.max(...v)), pc = (x) => percent(x / whole);
        add({ level: 'crime', title: `The slices add up to ${pc(sum)}`, text: `A pie always shows 100%, so ${label(chart, s, i)} says ${pc(s.vals[i])} and is drawn as ${percent(s.vals[i] / sum)} of the circle.`, fix: sum > whole ? 'If people could give more than one answer, use bars. Otherwise check the numbers.' : 'Add the missing part as its own slice, or use bars.', factor: Math.max(sum / whole, whole / sum) });
      }
    }
  },
  'total-slice'(chart, add) {
    for (const g of chart.groups) {
      if (g.kind !== 'pie' && g.kind !== 'doughnut') continue;
      for (const s of g.kind === 'pie' ? g.series.slice(0, 1) : g.series) {
        const v = numbers(s), sum = v.reduce((a, b) => a + b, 0);
        if (v.length < 4 || v.some((x) => x < 0) || s.gauge) continue;
        const i = (s.vals ?? []).findIndex((x, k) => x > 0 && TOTAL.test((s.cats?.[k]?.text ?? '').trim()) && Math.abs(x - (sum - x)) <= x * 0.02);
        if (i < 0) continue;
        add({ level: 'crime', title: 'The total is a slice', text: `${label(chart, s, i)} is the sum of the other slices, so it takes half of the pie and every real slice is drawn at half its size.`, fix: 'Leave the total row out of the chart range.', factor: 2, slice: i });
      }
    }
  },
  'negative-slice'(chart, add) {
    for (const g of chart.groups) {
      if (g.kind !== 'pie' && g.kind !== 'doughnut') continue;
      const s = (g.kind === 'pie' ? g.series.slice(0, 1) : g.series).find((x) => numbers(x).some((v) => v < 0));
      if (!s) continue;
      const i = s.vals.findIndex((v) => v < 0);
      add({ level: 'crime', title: 'A negative slice', text: `${label(chart, s, i)} is ${show(s.vals[i], s.fmt)}. A pie cannot show less than nothing, so Office draws it as if it were ${show(-s.vals[i], s.fmt)}.`, fix: 'Use bars, which can go below zero.' });
    }
  },
  'crowded-pie'(chart, add) {
    const g = chart.groups.find((x) => x.kind === 'pie' || x.kind === 'doughnut'), n = g ? numbers(g.series[0] ?? {}).filter((v) => v > 0).length : 0;
    if (n > 8) add({ level: 'tip', title: `${n} slices`, text: `Nobody can compare ${n} angles by eye.`, fix: 'Use sorted bars, or group the small ones as "Other".' });
  },
  'two-scales'(chart, add) {
    const used = [...new Set(chart.groups.filter((g) => ['bar', 'line', 'area'].includes(g.kind) && !g.horizontal).map((g) => g.value))].filter(Boolean);
    if (used.length !== 2) return;
    const [a, b] = used.map((axis) => ({ axis, sc: scale(chart, axis), groups: chart.groups.filter((g) => g.value === axis) }));
    if (!a.sc || !b.sc || a.sc.log || b.sc.log || (a.sc.min === b.sc.min && a.sc.max === b.sc.max)) return;
    const unit = (x) => { const u = x.groups.flatMap((g) => g.series.map((s) => unitOf(s.fmt))); return u.every((y) => y === u[0]) ? u[0] : null; };
    const same = unit(a) && unit(a) === unit(b), span = (x) => x.sc.max - x.sc.min, ratio = Math.max(span(a) / span(b), span(b) / span(a));
    const f = (x) => x.groups[0].series[0]?.fmt, range = (x) => `${show(x.sc.min, f(x))} to ${show(x.sc.max, f(x))}`, name = (x) => list(x.groups.flatMap((g) => g.series).slice(0, 2).map((s) => quote(s.name || `Series ${chart.all.indexOf(s) + 1}`, 24))), runs = (x) => (x.groups.flatMap((g) => g.series).length > 1 ? 'run' : 'runs');
    const alike = a.groups.every((g) => b.groups.some((h) => h.kind === g.kind));
    if (same && ratio > 1.15 && ratio < 25) {
      // Bars against a line are at least told apart by shape. Two lines are not.
      add({ level: alike ? 'crime' : 'suspicious', title: 'One unit, two different scales', text: `${name(a)} ${runs(a) === 'run' ? 'are' : 'is'} measured from ${range(a)} and ${name(b)} from ${range(b)}. Both are in ${unit(a) === '%' ? 'percent' : unit(a)}, but the same height stands for ${times(ratio)} as much on one side.`, fix: 'Put both on one axis, or give both axes the same range.', factor: ratio, axes: [a.axis, b.axis], union: [Math.min(a.sc.min, b.sc.min), Math.max(a.sc.max, b.sc.max)] });
    } else if (alike) {
      add({ level: 'suspicious', title: 'Two axes, one picture', text: `${name(a)} ${runs(a)} from ${range(a)} and ${name(b)} from ${range(b)}. Where they cross and how alike they look depends only on how the two axes were set.`, fix: 'Use two charts one above the other, or show both as change since the start.' });
    }
  },
  'fake-label'(chart, add) {
    for (const g of chart.groups) for (const s of g.series) {
      if (g.kind === 'scatter' || g.kind === 'bubble' || s.unseen) continue;
      const total = numbers(s).reduce((a, b) => a + Math.abs(b), 0), bad = [];
      for (const l of s.labels.typed) {
        const v = s.vals?.[l.index];
        if (v === null || v === undefined) continue;
        // Only a label that is nothing but a number claims to be the value.
        const m = /^[\s(~≈$€£¥₹]{0,3}([-+−]?\s?\d[\d,.\s\u00a0]*?)\s*(%|k|m|mn|bn|b|million|billion|thousand|tn)?[\s)*$€£¥₹]{0,3}$/iu.exec(l.text);
        if (!m) continue;
        const raw = m[1].replace(/[\s\u00a0]/g, '').replace('−', '-'), readings = [raw.replace(/,/g, ''), raw.replace(/\./g, '').replace(',', '.')].map(Number).filter(Number.isFinite);
        const places = Math.max(0, ...readings.map((r) => (String(r).split('.')[1] ?? '').length)), slack = 0.51 * 10 ** -places;
        const scales = [1, 100, 0.01, 1e-3, 1e-6, 1e-9, 1e3, 1e6, 1e-5, 1e-7], tries = scales.map((k) => Math.abs(v) * k);
        const across = g.series.reduce((a, x) => a + Math.abs(x.vals?.[l.index] ?? 0), 0);
        for (const t of [total, across]) if (t) tries.push((Math.abs(v) / t) * 100);
        if (/^[+-]/.test(raw) && s.vals[l.index - 1]) tries.push(Math.abs(v / s.vals[l.index - 1] - 1) * 100, Math.abs(v - s.vals[l.index - 1])); // a label with a change instead of a value
        if (!readings.length || readings.some((r) => tries.some((t) => Math.abs(Math.abs(r) - t) <= Math.max(slack, t * 0.006)))) continue;
        bad.push({ ...l, v });
      }
      if (!bad.length) continue;
      const other = chart.all.some((x) => x !== s && x.vals?.length === s.vals.length && bad.every((l) => { const n = +l.text.replace(/[^\d.-]/g, ''); return Math.abs(Math.abs(x.vals[l.index] ?? NaN) - Math.abs(n)) < 0.51; }));
      if (other) continue; // the label shows another series on purpose
      const l = bad[0];
      add({ level: bad.length > 1 && bad.length === s.labels.typed.length && bad.length > 3 ? 'suspicious' : 'crime', title: 'A label that disagrees with its own value', text: `The label on ${label(chart, s, l.index)} was typed by hand and says ${quote(l.text)}, but the value drawn is ${show(l.v, s.fmt)}.${bad.length > 1 ? ` ${plural(bad.length - 1, 'more label')} like this.` : ''}`, fix: 'Reset the label text so it shows the real value, or correct the data.' });
    }
  },
  'old-numbers'(chart, add) {
    const d = chart.differs;
    if (!d) return;
    add({ level: 'crime', title: 'The chart shows other numbers than its data sheet', text: `${label(chart, d.series, d.index)} is drawn as ${show(d.shown, d.series.fmt)}, but the sheet behind the chart says ${show(d.sheet, d.series.fmt)}.${d.count > 1 ? ` ${plural(d.count - 1, 'more value')} also ${d.count === 2 ? 'differs' : 'differ'}.` : ''}`, fix: 'Right-click the chart, choose Edit Data, and check which numbers are right. Opening the sheet redraws the chart from it.' });
  },
  'left-out'(chart, add) {
    const l = chart.leftOut;
    if (!l) return;
    const names = l.labels.slice(0, 3).map((x) => quote(x, 24)), rest = l.labels.length - names.length;
    add({ level: l.time ? 'suspicious' : 'tip', title: 'Data next door that is not in the chart', text: `The sheet also has ${rest > 0 ? `${names.join(', ')} and ${rest} more` : list(names)} right ${l.where} the charted rows. The chart leaves ${l.labels.length === 1 ? 'it' : 'them'} out.`.replace('charted rows', l.across ? 'charted columns' : 'charted rows'), fix: 'Extend the chart range, or say in the title which period it covers.' });
  },
  'hidden-rows'(chart, add) {
    const h = chart.hiddenData;
    if (!h) return;
    add({ level: h.filtered ? 'tip' : 'suspicious', title: 'Hidden data', text: `${h.hidden} of ${plural(h.total, 'value')} in the chart's range ${h.hidden === 1 ? 'is' : 'are'} ${h.filtered ? 'filtered out' : 'in hidden rows or columns'}, so the chart leaves ${h.hidden === 1 ? 'it' : 'them'} out.`, fix: 'Unhide the rows, or turn on "Show data in hidden rows and columns" under Select Data.' });
  },
  'no-scale'(chart, add) {
    const g = chart.groups.find((x) => ['bar', 'line', 'area'].includes(x.kind));
    if (!g || chart.table || !chart.groups.every((x) => x.value?.hidden) || chart.all.some((s) => s.labels.shown)) return;
    add({ level: 'tip', title: 'No numbers anywhere', text: 'There is no axis and there are no labels, so nobody can tell how big anything is.', fix: 'Add data labels or bring the axis back.' });
  },
  'zoomed-line'(chart, add) {
    for (const g of chart.groups) {
      if (g.kind !== 'line' || g.value?.log) continue;
      const sc = scale(chart, g.value);
      if (!sc || !(sc.min > 0) || sc.data.lo <= 0) continue;
      const change = sc.data.hi / sc.data.lo - 1, fill = (Math.min(sc.data.hi, sc.max) - Math.max(sc.data.lo, sc.min)) / (sc.max - sc.min);
      if (change < 0.1 && fill > 0.4) add({ level: 'tip', title: 'Zoomed in', text: `The whole chart covers a change of ${percent(change)}. That is fine for a line, as long as readers notice the axis starts at ${show(sc.min, g.series[0]?.fmt)}.`, fix: 'Say how big the change is in the title.' });
      return;
    }
  },
};

export function judge(chart, ignore = []) {
  const out = [];
  for (const [id, rule] of Object.entries(RULES)) {
    if (ignore.includes(id)) continue;
    rule(chart, (f) => out.push({ id, ...f, fixable: f.fixable ?? (FIXABLE.has(id) && !('axis' in f && !f.axis) && !(/^(stacked-lines|two-scales)$/.test(id) && f.level !== 'crime')) }));
  }
  return out;
}

/** Charts side by side that a reader will compare, although their axes differ. */
export function neighbours(charts, ignore = []) {
  if (ignore.includes('uneven-neighbours')) return;
  const seen = new Map();
  for (const c of charts) {
    const g = c.model.groups[0];
    if (!c.page || c.model.groups.length !== 1 || !['bar', 'line', 'area'].includes(g.kind) || !g.value) continue;
    const sc = scale(c.model, g.value), cats = (g.series[0]?.cats ?? []).map((x) => x?.text).join('|');
    if (!sc || sc.log || !cats) continue;
    const key = [c.page, g.kind, g.horizontal, g.grouping, g.series.length, cats, unitOf(g.series[0].fmt) ?? (UNITLESS.test(g.series[0].fmt) ? '' : g.series[0].fmt)].join('\u0001');
    if (!seen.has(key)) seen.set(key, []);
    seen.get(key).push({ c, sc, g });
  }
  for (const set of seen.values()) {
    if (set.length < 2) continue;
    const span = (x) => x.sc.max - x.sc.min, small = set.reduce((a, b) => (span(b) < span(a) ? b : a)), big = set.reduce((a, b) => (span(b) > span(a) ? b : a)), ratio = span(big) / span(small);
    // Ten times apart means different things are being measured, and nobody compares those by eye.
    if (ratio < 1.4 || ratio > 10) continue;
    const f = small.g.series[0].fmt, name = (x) => quote(x.c.title || 'Another chart', 30);
    small.c.findings.push({ id: 'uneven-neighbours', level: 'suspicious', title: 'Looks like its neighbour, but has another scale', text: `This axis covers ${show(small.sc.min, f)} to ${show(small.sc.max, f)}. ${name(big)} on the same slide covers ${show(big.sc.min, f)} to ${show(big.sc.max, f)}, so equal heights are not equal numbers.`, fix: 'Give charts that will be compared the same axis range.', factor: ratio, fixable: false });
  }
}
