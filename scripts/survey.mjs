// Counts how common each problem is in a folder of other people's files. Usage: node scripts/survey.mjs <folder> [--list]
// Copies are counted once: the same file anywhere, and the same chart twice in one top-level folder.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join, relative } from 'node:path';
import { EXTENSIONS } from '../src/index.js';
import { Package } from '../src/office/package.js';
import { readCharts } from '../src/find.js';
import { judge } from '../src/rules.js';

const root = process.argv[2], listing = process.argv.includes('--list'), files = [], seen = new Set(), folders = new Set(), by = {}, stretch = [];
const walk = (p) => { for (const n of readdirSync(p)) { const q = join(p, n); if (n === '.git') continue; if (statSync(q).isDirectory()) walk(q); else if (EXTENSIONS.includes(extname(n).slice(1).toLowerCase())) files.push(q); } };
walk(root);
const t = { files: 0, 'files with charts': 0, 'files with a crime': 0, charts: 0, 'charts with a crime': 0, 'bar charts': 0, 'cut bar charts': 0, 'cut by Office itself': 0 };
const once = (k) => { const h = createHash('sha256').update(k).digest('hex'); if (seen.has(h)) return false; seen.add(h); return true; };
for (const f of files) {
  const bytes = new Uint8Array(readFileSync(f)), top = relative(root, f).split(/[\\/]/)[0];
  if (!once(bytes)) continue;
  t.files++;
  let r; try { r = readCharts(new Package(bytes)); } catch { continue; }
  let some = false, bad = false;
  for (const c of r.charts) {
    if (!once(top + c.model.groups.map((g) => g.tag + g.grouping).join() + JSON.stringify(c.model.all.map((s) => s.vals)))) continue;
    const found = judge(c.model), crimes = found.filter((x) => x.level === 'crime');
    some = true; t.charts++; folders.add(top);
    if (crimes.length) { bad = true; t['charts with a crime']++; }
    for (const x of found) { by[`${x.level} ${x.id}`] = (by[`${x.level} ${x.id}`] ?? 0) + 1; if (listing && x.level !== 'tip') console.log([x.level, x.id, relative(root, f), c.where, x.text].join('\t')); }
    if (c.model.groups.some((g) => g.kind === 'bar')) { t['bar charts']++; const x = found.find((y) => y.id === 'cut-axis' && /^Bars/.test(y.title)); if (x) { t['cut bar charts']++; if (x.text.startsWith('Office')) t['cut by Office itself']++; if (x.factor) stretch.push(x.factor); } }
  }
  if (some) t['files with charts']++;
  if (bad) t['files with a crime']++;
}
stretch.sort((a, b) => a - b);
console.log({ 'top-level folders with charts': folders.size, ...t, 'how much longer the longest bar looks next to the shortest, in the middle case': stretch[stretch.length >> 1] && +stretch[stretch.length >> 1].toPrecision(3) });
console.log(Object.fromEntries(Object.entries(by).sort((a, b) => b[1] - a[1])));
