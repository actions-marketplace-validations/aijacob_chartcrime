// Where a value axis really starts and ends. When the file leaves it to Office, this follows the rule Excel and
// PowerPoint use: if the smallest value is at least five sixths of the largest, the axis does not start at zero.
// Described by Microsoft (KB 214075) and corrected by Jon Peltier: peltiertech.com/how-excel-calculates-automatic-chart-axis-limits
import { isDateFormat } from './time.js';

const NICE = [1, 2, 5, 10];
export const step = (range) => {
  if (!(range > 0) || !Number.isFinite(range)) return 1;
  const mag = 10 ** Math.floor(Math.log10(range / 7));
  return (NICE.find((k) => range / (k * mag) <= 7) ?? 10) * mag;
};
const tidy = (n) => +n.toPrecision(12);

/** Office spaces real dates by the calendar, so on such an axis the labels say where a point goes. */
export const byDate = (g) => g.category?.type === 'dateAx' || !!(g.category?.auto && isDateFormat(g.series[0]?.catFmt));
/** Is this missing value drawn as a zero? Errors never are, and a point without a date has no place on a date axis. */
export const falseZero = (g, s, i) => g.zeros && s.vals[i] === null && !s.errors.has(i) && !(byDate(g) && !s.cats?.[i]?.text);

/** Running totals for stacked groups, plain values otherwise: [series][point] -> [from, to]. */
export function spans(group) {
  const n = Math.max(0, ...group.series.map((s) => s.vals?.length ?? 0)), stacked = /stacked/i.test(group.grouping) && ['bar', 'line', 'area'].includes(group.kind);
  const up = new Float64Array(n), down = new Float64Array(n), sum = new Float64Array(n);
  const share = group.grouping === 'percentStacked' && stacked;
  if (share) for (const s of group.series) s.vals?.forEach((v, i) => { sum[i] += Math.abs(v ?? 0); });
  return group.series.map((s) => (s.vals ?? []).map((v, i) => {
    if (v === null) return !stacked && falseZero(group, s, i) ? [0, 0] : null;
    if (!stacked) return [0, v];
    const x = share ? (sum[i] ? v / sum[i] : 0) : v, at = x < 0 && group.kind === 'bar' ? down : up, from = at[i];
    at[i] += x;
    return [from, at[i]];
  }));
}

/** The visible range of a value axis: {min, max, step, autoMin, autoMax}. */
export function scale(chart, axis) {
  const groups = chart.groups.filter((g) => g.value === axis);
  let lo = Infinity, hi = -Infinity, share = groups.length > 0;
  for (const g of groups) {
    if (g.grouping !== 'percentStacked') share = false;
    for (const s of spans(g)) for (const p of s) if (p) { lo = Math.min(lo, p[1]); hi = Math.max(hi, p[1]); }
  }
  if (lo > hi) return null;
  const data = { lo, hi }, fixedMin = axis?.min ?? null, fixedMax = axis?.max ?? null;
  if (axis?.log > 1) {
    const b = axis.log, floor = lo > 0 ? lo : 1;
    let min = fixedMin > 0 ? fixedMin : b ** Math.min(0, Math.floor(Math.log(floor) / Math.log(b))), max = fixedMax > 0 ? fixedMax : b ** Math.ceil(Math.log(Math.max(hi, floor * b)) / Math.log(b));
    if (max <= min) { if (fixedMax > 0) min = max / b; else max = min * b; }
    return { min, max, step: b, log: b, autoMin: fixedMin === null, autoMax: fixedMax === null, data };
  }
  if (share) {
    let min = fixedMin ?? (lo < 0 ? -1 : 0), max = fixedMax ?? (hi > 0 ? 1 : 0);
    if (max <= min) { if (fixedMax === null) max = min + 1; else min = max - 1; }
    return { min, max, step: axis?.major ?? 0.2, autoMin: fixedMin === null, autoMax: fixedMax === null, share, data };
  }
  // An end that somebody set further out counts as the largest value, so the others are no longer close to it.
  const top = Math.max(hi, fixedMax ?? hi), low = Math.min(lo, fixedMin ?? lo), a = fixedMin ?? lo, b = fixedMax ?? hi, pad = Math.abs(b - a) / 20;
  // The rule is documented for flat charts only, so a 3-D chart is given the benefit of the doubt.
  const away = !groups.some((g) => g.three || g.kind === 'radar' || g.kind === 'surface');
  let min = fixedMin ?? (lo >= 0 ? (away && lo > 0 && lo >= (5 / 6) * top ? lo - pad : 0) : lo - pad);
  let max = fixedMax ?? (hi <= 0 ? (away && hi < 0 && hi <= (5 / 6) * low ? hi + pad : 0) : hi + pad);
  if (max <= min) { if (fixedMax === null) max = min + (Math.abs(min) || 1); else min = max - (Math.abs(max) || 1); }
  const by = axis?.major > 0 ? axis.major : step(max - min);
  if (fixedMin === null) min = tidy(Math.floor(min / by + 1e-9) * by);
  if (fixedMax === null) max = tidy(Math.ceil(max / by - 1e-9) * by);
  if (!(max > min)) { if (fixedMin === null && min > 0) min = 0; else max = min + (Math.abs(min) || 1); } // too close together to tell apart
  return { min, max, step: by, autoMin: fixedMin === null, autoMax: fixedMax === null, data };
}

/** The value a bar or area is drawn from: where the other axis crosses this one. */
export function baseline(group, sc) {
  const c = group.category, end = group.kind === 'bar' && c?.crossesAt == null ? { max: sc.max, min: sc.min }[c?.crosses] : undefined;
  return Math.min(sc.max, Math.max(sc.min, end ?? c?.crossesAt ?? 0));
}
