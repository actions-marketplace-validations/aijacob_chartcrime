// Turning measurements into sentences.
const EN = (n, d) => n.toLocaleString('en-US', { maximumFractionDigits: d });
/** The number in a cell or an attribute, or null. Held at 1e200, because past that the arithmetic overflows. */
export const number = (s) => { const n = s === undefined || s === null || String(s).trim() === '' ? NaN : +s; return Number.isFinite(n) ? Math.min(1e200, Math.max(-1e200, n)) : null; };
export const show = (n, fmt = '') => {
  const f = (fmt || '').replace(/"[^"]*"|\\./g, '');
  if (/%/.test(f) && Math.abs(n) < 1e13) return `${EN(n * 100, Math.abs(n) < 0.1 ? 2 : 1)}%`;
  const a = Math.abs(n);
  if (a >= 1e15) return n.toExponential(1).replace('.0e', 'e').replace('+', '');
  return EN(n, a >= 1000 ? 0 : a >= 10 ? 1 : a >= 1 ? 2 : 4);
};
export const times = (r) => (!Number.isFinite(r) || r > 1000 ? 'over 1,000 times' : `${EN(r, r < 9.95 ? 1 : 0)} times`);
export const percent = (r) => { const p = r * 100; if (p >= 1e9) return 'over 1,000,000,000%'; return `${EN(p, p < 0.995 ? 2 : p < 9.95 ? 1 : 0)}%`; };
/** "4% more", or "3.2 times" once percentages stop being readable. */
export const more = (r) => (r >= 2 ? `${times(r)} as much` : `${percent(r - 1)} more`);
/** Control codes and text direction tricks have no place in a chart label. */
export const calm = (s) => String(s ?? '').replace(/[\u0000-\u001f\u007f-\u009f\u061c\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff\ufff9-\ufffb]+/g, ' ');
export const escapeHtml = (s) => calm(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export const clip = (s, n = 40) => { const t = calm(s).replace(/\s+/g, ' ').trim(), c = [...t]; return c.length > n ? `${c.slice(0, n - 1).join('').trimEnd()}\u2026` : t; };
export const quote = (s, n) => `"${clip(s, n)}"`;
export const list = (a) => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a.at(-1)}`);
export const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
