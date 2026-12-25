// Dates in chart labels: turning "Q3 2024", "Mar-21", "FY19" or a serial number into a position in time.

export const isDateFormat = (f) => {
  const s = (f ?? '').split(';')[0].replace(/"[^"]*"|\\.|\[(?!h|m|s)[^\]]*\]/gi, '');
  return /[dy]|mmm|m[/.\- ]|[/.\- ]m/i.test(s) && !/general|0|#/i.test(s);
};
const DAY = 864e5, SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const serialDate = (n, date1904) => new Date(Date.UTC(1899, 11, date1904 ? 30 + 1462 : n < 60 ? 31 : 30) + Math.round(n * DAY));

export const dateText = (n, fmt, date1904) => {
  if (!(n > 0 && n < 2958466)) return String(n);
  const d = serialDate(n, date1904), f = fmt.toLowerCase(), day = /d/.test(f), month = /m/.test(f), y = d.getUTCFullYear();
  if (/^\s*yy(yy)?\s*$/.test(f)) return String(y);
  if (!day && !month) return String(y);
  return `${day ? `${d.getUTCDate()} ` : ''}${SHORT[d.getUTCMonth()]}${/y/.test(f) || !day ? ` ${y}` : ''}`;
};

const MONTHS = [
  'jan feb mar apr may jun jul aug sep oct nov dec', 'janv févr mars avr mai juin juil août sept oct nov déc', 'ene feb mar abr may jun jul ago sep oct nov dic',
  'jan feb mär apr mai jun jul aug sep okt nov dez', 'gen feb mar apr mag giu lug ago set ott nov dic', 'jan fev mar abr mai jun jul ago set out nov dez', 'jan feb mrt apr mei jun jul aug sep okt nov dec',
].map((s) => s.split(' '));
const month = (w) => {
  const s = w.toLowerCase().replace(/\.$/, '');
  if (s.length < 3) return -1;
  for (const set of MONTHS) { const i = set.findIndex((m) => s.startsWith(m) || (m.length > 3 && m.startsWith(s))); if (i >= 0 && s.length <= 10) return i; }
  return -1;
};
const year = (s) => { const n = +s.replace(/^['’]/, ''); return s.replace(/^['’]/, '').length === 4 ? (n >= 1700 && n <= 2200 ? n : NaN) : n < 70 ? 2000 + n : 1900 + n; };

/** One label as {t: years, unit}. Null when it is not a point in time. */
export function readTime(text, fmt, n, date1904) {
  if (n !== null && n !== undefined && isDateFormat(fmt)) {
    const d = serialDate(n, date1904);
    return { t: d.getTime() / (365.2425 * DAY) + 1970, unit: /d/i.test(fmt) ? 'day' : /m/i.test(fmt) ? 'month' : 'year' };
  }
  const s = String(text ?? '').trim();
  let m;
  if ((m = /^(?:(?:FY|CY|AY|H1|H2)\s?)?(\d{4})(?:\s?(?:[EFPA]|est\.?|actual|forecast|budget|YTD))?\*?$/i.exec(s)) && year(m[1])) return { t: year(m[1]) + (/^H2/i.test(s) ? 0.5 : 0), unit: /^H/i.test(s) ? 'half' : 'year' };
  if ((m = /^FY\s?['’]?(\d{2})$/i.exec(s))) return { t: year(m[1]), unit: 'year' };
  if ((m = /^(\d{4})\s?[-–/]\s?(\d{2}|\d{4})$/.exec(s)) && year(m[1]) && (+m[2] % 100) === (+m[1] + 1) % 100) return { t: year(m[1]), unit: 'year' };
  if ((m = /^Q([1-4])[\s,./'’-]*((?:FY)?\d{2,4})$/i.exec(s) ?? /^((?:FY)?\d{4})[\s,./-]*Q([1-4])$/i.exec(s))) {
    const first = /^Q/i.test(s), q = +(first ? m[1] : m[2]), y = year((first ? m[2] : m[1]).replace(/FY/i, ''));
    return Number.isFinite(y) ? { t: y + (q - 1) / 4, unit: 'quarter' } : null;
  }
  if ((m = /^([\p{L}.]{3,10})[\s,./'’-]*(\d{4}|\d{2})$/u.exec(s)) && month(m[1]) >= 0 && Number.isFinite(year(m[2]))) return { t: year(m[2]) + month(m[1]) / 12, unit: 'month' };
  if ((m = /^(\d{4})-(\d{2})(?:-(\d{2}))?$/.exec(s)) && year(m[1]) && +m[2] >= 1 && +m[2] <= 12) return { t: +m[1] + (+m[2] - 1) / 12 + (m[3] ? (+m[3] - 1) / 365.25 : 0), unit: m[3] ? 'day' : 'month' };
  if ((m = /^[\p{L}.]{3,10}$/u.exec(s)) && month(s) >= 0) return { t: month(s) / 12, unit: 'month', loose: true };
  return null;
}

/** Read a whole axis. Returns null unless every label is a point in time on the same footing. */
export function readTimes(cats, date1904) {
  if (!cats || cats.length < 3) return null;
  const list = cats.map((c) => (c ? readTime(c.text, c.fmt, c.num, date1904) : null));
  if (list.some((x) => !x) || new Set(list.map((x) => !!x.loose)).size > 1) return null;
  if (list[0].loose) return null; // bare month names say nothing about the year, and fiscal years start anywhere
  return list;
}
