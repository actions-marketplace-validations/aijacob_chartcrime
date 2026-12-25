import { limited, TooBig } from './office/inflate.js';
import { startsWith } from './office/bytes.js';
import { Package } from './office/package.js';
import { accents, readCharts } from './find.js';
import { judge, neighbours, CHECKS, LEVELS } from './rules.js';
import { clip } from './words.js';
import { pictures } from './draw.js';
import { repair } from './fix.js';
export { reportHtml } from './report.js';

export { CHECKS, LEVELS };
export const EXTENSIONS = ['pptx', 'pptm', 'ppsx', 'ppsm', 'potx', 'potm', 'xlsx', 'xlsm', 'xltx', 'xltm', 'docx', 'docm', 'dotx', 'dotm'];
const MAX_FILE = 1 << 30;

class Refused extends Error {}
function open(bytes, name = '') {
  if (!(bytes instanceof Uint8Array)) throw new TypeError('Pass the file as a Uint8Array');
  if (bytes.length > MAX_FILE) throw new Refused('This file is larger than 1 GB');
  if (startsWith(bytes, '\xd0\xcf\x11\xe0')) throw new Refused(/x$|m$/i.test(name) ? 'This file is locked with a password' : 'This is an old Office file (.ppt, .xls or .doc). Save it as .pptx, .xlsx or .docx first');
  if (startsWith(bytes, '%PDF')) throw new Refused('A PDF only holds a picture of its charts. Check the PowerPoint, Excel or Word file it was made from');
  if (!startsWith(bytes, 'PK')) throw new Refused('Only PowerPoint, Excel and Word files can be checked');
  const pkg = new Package(bytes), main = pkg.main() ?? '';
  const type = /^ppt\//i.test(main) ? 'powerpoint' : /^xl\//i.test(main) ? 'excel' : /^word\//i.test(main) ? 'word' : null;
  if (!type) throw new Refused(pkg.has('mimetype') ? 'OpenDocument files cannot be checked yet. Save it as .pptx, .xlsx or .docx first' : 'Only PowerPoint, Excel and Word files can be checked');
  if (/\.xlsb$/i.test(name) || /\.bin$/i.test(main)) throw new Refused('Binary Excel files (.xlsb) cannot be checked. Save it as .xlsx first');
  return { pkg, type };
}

const kindName = (m) => { const g = m.groups[0], k = { bar: g.horizontal ? 'bar chart' : 'column chart', line: 'line chart', area: 'area chart', pie: 'pie chart', doughnut: 'doughnut chart', scatter: 'scatter chart', bubble: 'bubble chart', radar: 'radar chart', stock: 'stock chart', surface: 'surface chart' }[g.kind]; return `${g.three && g.kind !== 'surface' ? '3-D ' : ''}${m.groups.some((x) => x.kind !== g.kind) ? 'combo chart' : k}`; };
const worstOf = (f) => (f.some((x) => x.level === 'crime') ? 'crime' : f.some((x) => x.level === 'suspicious') ? 'suspicious' : 'clean');

function inspect(pkg, { ignore = [], draw = false } = {}) {
  const { charts, notes, blind, modern } = readCharts(pkg);
  for (const c of charts) c.findings = judge(c.model, ignore);
  neighbours(charts, ignore);
  const palette = draw ? accents(pkg) : null;
  for (const c of charts) { c.findings.sort((a, b) => LEVELS.indexOf(a.level) - LEVELS.indexOf(b.level)); if (draw) c.pictures = pictures(c, palette); }
  return { charts, notes, blind, modern };
}
const round = (n) => +n.toPrecision(4);
const plainFinding = ({ id, level, title, text, fix, factor, fixable, real, drawn }) => ({
  id, level, title, text, fix, fixable: !!fixable,
  ...(factor > 0 && Number.isFinite(factor) ? { factor: round(factor) } : {}),
  ...(real > 0 && drawn > 0 ? { real: round(real), drawn: round(drawn) } : {}), // largest value against smallest: in the data, and on the page
});

/**
 * Look for misleading charts. Never throws on a bad file: status is then 'blocked' and message says why.
 * status 'incomplete' means nothing was found, but some charts could not be checked; notes says which.
 * options: name (file name), ignore (ids to skip), draw (add an SVG of every chart, as it is and as it should be)
 */
export function check(bytes, { name = '', ignore = [], draw = false } = {}) {
  const none = { type: null, charts: [], notes: [], stats: { charts: 0, unreadable: 0, unsupported: 0, crimes: 0, suspicious: 0, tips: 0 } };
  try {
    return limited(() => {
      const { pkg, type } = open(bytes, name), { charts, notes, blind, modern } = inspect(pkg, { ignore, draw });
      const all = charts.flatMap((c) => c.findings), count = (l) => all.filter((f) => f.level === l).length, worst = worstOf(all);
      return {
        // A chart nobody could look at must never pass as a clean one.
        status: worst !== 'clean' ? worst : blind || modern ? 'incomplete' : charts.length ? 'clean' : 'no-charts', type,
        charts: charts.map((c) => ({ where: c.where, title: c.title, kind: kindName(c.model), status: worstOf(c.findings), findings: c.findings.map(plainFinding), ...(c.pictures ?? {}) })),
        notes, stats: { charts: charts.length, unreadable: blind, unsupported: modern, crimes: count('crime'), suspicious: count('suspicious'), tips: count('tip') },
      };
    });
  } catch (e) {
    if (e instanceof TypeError && /Uint8Array/.test(e.message)) throw e;
    const known = e instanceof Refused || e instanceof TooBig || /^(This|A chart in this|Damaged|Unsupported|Zip64)/.test(e.message);
    return { ...none, status: 'blocked', message: known ? clip(e.message, 200) : 'This file is damaged and could not be read' };
  }
}

/**
 * Repair what can be repaired without touching a single number.
 * Returns {bytes, fixed: [...], left: [...], signed}. bytes is null when there was nothing to repair.
 */
export async function fix(bytes, { name = '', ignore = [] } = {}) {
  const work = limited(() => {
    const { pkg } = open(bytes, name), { charts } = inspect(pkg, { ignore }), fixed = [], left = [];
    for (const c of charts) {
      const todo = c.findings.filter((f) => f.fixable), done = todo.length ? repair(c.model, todo) : { xml: null, ids: [] };
      if (done.xml) pkg.set(c.part, done.xml);
      for (const f of c.findings) (done.ids.includes(f.id) ? fixed : left).push({ where: c.where, chart: c.title, ...plainFinding(f) });
    }
    return { pkg, fixed, left };
  });
  return { bytes: work.fixed.length ? await work.pkg.write() : null, fixed: work.fixed, left: work.left, signed: work.pkg.names(/^_xmlsignatures\//).length > 0 };
}
