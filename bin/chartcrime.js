#!/usr/bin/env node
import { existsSync, lstatSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, extname, join, relative } from 'node:path';
import { check, fix, reportHtml, CHECKS, EXTENSIONS, LEVELS } from '../src/index.js';

const HELP = `chartcrime: find misleading charts in PowerPoint, Excel and Word files

  chartcrime <files or folders>

  --fix               save an honest copy next to each file (deck-honest.pptx)
  --report <file>     save a page with every chart next to its honest version
  --tips              also show small things that make a chart hard to read
  --strict            fail on suspicious charts too, not only on crimes
  --fail-on <level>   crime (default), suspicious, tip or never
  --ignore <ids>      skip some checks, for example --ignore three-d,two-scales
  --force             let --fix and --report replace a file that is already there
  --json              machine-readable output
  --list              show every check and its id
  --version, --help

Exit codes: 0 nothing misleading, 1 something was found, 2 a file could not be checked.
Everything runs on this computer. Nothing is uploaded, and your original is never changed.`;

const args = process.argv.slice(2), opt = { failOn: 'crime', ignore: [] }, paths = [];
const die = (m) => { console.error(m); process.exit(2); };
for (let i = 0; i < args.length; i++) {
  const a = args[i], value = () => args[++i] ?? die(`${a} needs a value`);
  if (a === '--help' || a === '-h') { console.log(HELP); process.exit(0); }
  else if (a === '--version' || a === '-v') { console.log(JSON.parse(readFileSync(new URL('../package.json', import.meta.url))).version); process.exit(0); }
  else if (a === '--list') { for (const [id, t] of Object.entries(CHECKS)) console.log(`${id.padEnd(19)}${t}`); process.exit(0); }
  else if (a === '--strict') opt.failOn = 'suspicious';
  else if (a === '--fail-on') opt.failOn = value();
  else if (a === '--ignore') opt.ignore = value().split(',').map((x) => x.trim()).filter(Boolean);
  else if (a === '--report') opt.report = value();
  else if (['--fix', '--tips', '--json', '--force'].includes(a)) opt[a.slice(2)] = true;
  else if (a.startsWith('-')) die(`Unknown option ${a}. Try --help`);
  else paths.push(a);
}
if (!paths.length) { console.log(HELP); process.exit(2); }
if (![...LEVELS, 'never'].includes(opt.failOn)) die('--fail-on takes crime, suspicious, tip or never');
for (const k of opt.ignore) if (!CHECKS[k]) die(`There is no check called "${k}". Run chartcrime --list`);
if (opt.report && !/\.html?$/i.test(opt.report)) die('--report needs a file name that ends in .html');
if (opt.report && existsSync(opt.report) && !opt.force) die(`${opt.report} is already there. Add --force to replace it`);

/** File names can hold control codes and build commands too. */
const plain = (s) => { const t = String(s).replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]+/g, ' '); return t.trimStart().startsWith('::') ? `./${t.trimStart()}` : t; };
const SKIP = new Set(['node_modules', '.git']), files = [];
const walk = (p, top) => {
  let s;
  try { s = statSync(p); } catch { die(`No such file: ${plain(p)}`); }
  if (s.isDirectory()) {
    let names = [];
    try { names = readdirSync(p).sort(); } catch { console.error(`Cannot open the folder ${plain(p)}`); }
    // Shortcuts inside a folder are left alone: they can point in circles or out of the project.
    for (const n of names) { const q = join(p, n); if (!SKIP.has(n) && !n.startsWith('~$') && !lstatSync(q, { throwIfNoEntry: false })?.isSymbolicLink()) walk(q); }
  } else if (top || EXTENSIONS.includes(extname(p).slice(1).toLowerCase())) files.push(p);
};
for (const p of paths) walk(p, true);

const colour = process.env.FORCE_COLOR ? process.env.FORCE_COLOR !== '0' : process.stdout.isTTY && !process.env.NO_COLOR, paint = (c) => (s) => (colour ? `\u001b[${c}m${s}\u001b[0m` : s);
const bold = paint(1), dim = paint(2), red = paint(31), green = paint(32), yellow = paint(33), tone = { crime: red, suspicious: yellow, tip: dim }, sign = { crime: '\u2717', suspicious: '?', tip: '\u00b7' };
const gh = process.env.GITHUB_ACTIONS === 'true' && !opt.json, many = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const escape = (s) => String(s).replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A'), prop = (s) => escape(s).replace(/:/g, '%3A').replace(/,/g, '%2C');
const wrap = (s, pad) => { const w = Math.min(process.stdout.columns || 100, 110) - pad.length, out = ['']; for (const word of s.split(' ')) { if (out.at(-1).length + word.length + 1 > w && out.at(-1)) out.push(''); out[out.length - 1] += (out.at(-1) ? ' ' : '') + word; } return out.map((l) => pad + l).join('\n'); };
/** The smallest and the largest bar, as they are drawn and as they should be. */
const bars = ({ drawn, real }) => [['drawn', drawn], ['real', real]].map(([t, r]) => { const w = 32, a = '\u2588'.repeat(Math.max(1, Math.round(w / r))), b = '\u2588'.repeat(w); return `      ${t.padEnd(7)}${(t === 'drawn' ? red : green)(a)}\n             ${(t === 'drawn' ? red : green)(b)}`; }).join('\n');

const results = [], saved = [];
let worst = 99, blocked = 0;
for (const f of files) {
  let r, bytes = null;
  try { bytes = new Uint8Array(readFileSync(f)); r = check(bytes, { name: basename(f), ignore: opt.ignore, draw: !!opt.report }); } catch (e) { r = { status: 'blocked', type: null, message: e.code === 'EACCES' || e.code === 'EPERM' ? 'No permission to open this file' : e.code === 'ERR_FS_FILE_TOO_LARGE' ? 'This file is too big to check' : 'This file could not be opened', charts: [], notes: [], stats: { charts: 0, crimes: 0, suspicious: 0, tips: 0 } }; }
  if (r.status === 'blocked') blocked++;
  for (const c of r.charts) for (const x of c.findings) worst = Math.min(worst, LEVELS.indexOf(x.level));
  const row = { file: relative('.', f) || f, ...r };
  if (opt.fix && r.charts.some((c) => c.findings.some((x) => x.fixable))) {
    const out = join(dirname(f), `${basename(f, extname(f))}-honest${extname(f)}`), done = await fix(bytes, { name: basename(f), ignore: opt.ignore });
    if (done.bytes) {
      if (existsSync(out) && !opt.force) row.fix = { skipped: relative('.', out), reason: 'already there' };
      else { writeFileSync(out, done.bytes); saved.push(out); row.fix = { saved: relative('.', out), fixed: done.fixed.length, left: done.left.filter((x) => x.level !== 'tip').length, signed: done.signed }; }
    }
  }
  results.push(row);
  if (!opt.json) print(row);
}

function print(r) {
  if (r.status === 'blocked') { console.log(`\n${bold(plain(r.file))}  ${yellow('not checked')}\n  ${r.message}`); if (gh) console.log(`::warning file=${prop(r.file)}::${escape(r.message)}`); return; }
  const show = (c) => c.findings.filter((x) => x.level !== 'tip' || opt.tips), hit = r.charts.filter((c) => show(c).length);
  if (!hit.length && files.length > 8 && !r.notes.length) return; // a long folder only lists what needs attention
  const { crimes, suspicious, tips } = r.stats;
  console.log(`\n${bold(plain(r.file))}  ${!r.charts.length ? dim('no charts') : crimes ? red(`guilty: ${many(crimes, 'crime')} in ${many(r.charts.length, 'chart')}`) : suspicious ? yellow(`${suspicious} suspicious`) : green(`not guilty: ${many(r.charts.length, 'chart')} checked`)}`);
  for (const c of hit) {
    console.log(`\n  ${bold(c.where)}  ${c.title ? `${c.title}, ` : ''}${dim(c.kind)}`);
    for (const x of show(c)) {
      console.log(`  ${tone[x.level](sign[x.level])} ${bold(x.title)}`);
      console.log(wrap(x.text, '    '));
      if (x.real && x.drawn) console.log(bars(x));
      console.log(dim(wrap(x.fix, '    ')));
      if (gh) console.log(`::${x.level === 'crime' ? 'error' : x.level === 'suspicious' ? 'warning' : 'notice'} file=${prop(r.file)},title=${prop(x.title)}::${escape(`${c.where}: ${x.text}`)}`);
    }
  }
  for (const n of r.notes) console.log(`\n  ${yellow('!')} ${n}`);
  if (r.fix?.saved) console.log(`\n  ${green('\u2713')} ${plain(r.fix.saved)} saved, ${many(r.fix.fixed, 'problem')} fixed${r.fix.left ? `, ${r.fix.left} left for you` : ''}${r.fix.signed ? '. The digital signature no longer matches the copy' : ''}`);
  if (r.fix?.skipped) console.log(`\n  ${yellow('!')} ${plain(r.fix.skipped)} is already there, so nothing was saved. Add --force to replace it`);
  const can = opt.fix ? 0 : hit.flatMap((c) => show(c)).filter((x) => x.fixable).length;
  if (can) console.log(dim(`\n  --fix can repair ${can === 1 ? 'one of these' : `${can} of these`} in a copy of the file`));
  if (tips && !opt.tips) console.log(dim(`  ${many(tips, 'tip')} hidden, --tips shows ${tips === 1 ? 'it' : 'them'}`));
}

if (opt.report) writeFileSync(opt.report, reportHtml(results));
if (opt.json) console.log(JSON.stringify(results.map(({ charts, ...r }) => ({ ...r, charts: charts.map(({ before, after, ...c }) => c) })), null, 2));
else {
  if (files.length > 1) {
    const guilty = results.filter((r) => r.status === 'crime').length, look = results.filter((r) => r.status === 'suspicious').length, n = results.reduce((a, r) => a + r.stats.charts, 0);
    console.log(`\n${many(files.length, 'file')} and ${many(n, 'chart')} checked${guilty ? `, ${red(`${many(guilty, 'file')} with misleading charts`)}` : ''}${look ? `, ${look} suspicious` : ''}${blocked ? `, ${blocked} could not be checked` : ''}${!guilty && !look && !blocked ? `, ${green('nothing misleading found')}` : ''}.`);
  } else if (!files.length) console.log('No PowerPoint, Excel or Word files here.');
  if (opt.report) console.log(`\n${plain(opt.report)} saved.`);
}
process.exitCode = opt.failOn !== 'never' && worst <= LEVELS.indexOf(opt.failOn) ? 1 : blocked ? 2 : 0;
