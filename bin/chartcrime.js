#!/usr/bin/env node
import { randomBytes } from 'node:crypto';
import { closeSync, lstatSync, openSync, readFileSync, readdirSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { basename, dirname, extname, join, relative, resolve } from 'node:path';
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

Exit codes: 0 nothing misleading, 1 something was found, 2 a file or a chart could not be checked.
Everything runs on this computer. Nothing is uploaded, and your original is never changed.`;

const args = process.argv.slice(2), opt = { failOn: 'crime', ignore: [] }, paths = [];
/**
 * Labels and file names come from other people. Control codes could take over the terminal, and GitHub runs any log
 * line that starts with "::" or holds "##[" as a command, so neither may reach the output from a file.
 */
const plain = (s) => String(s).replace(/[\u0000-\u001f\u007f-\u009f\u061c\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]+/g, ' ');
const harmless = (s) => s.replace(/##(?=\[)/g, '# #').replace(/^([^\S\n]*(?:\u001b\[\d*m)*[^\S\n]*):(?=:)/gm, '$1: ');
const say = (s) => console.log(harmless(s)), warn = (s) => console.error(harmless(s)), die = (m) => { warn(plain(m)); process.exit(2); };
for (let i = 0, open = true; i < args.length; i++) {
  const a = args[i], value = () => args[++i] ?? die(`${a} needs a value`);
  if (!open) paths.push(a);
  else if (a === '--') open = false;
  else if (a === '--help' || a === '-h') { console.log(HELP); process.exit(0); }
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
for (const k of opt.ignore) if (!Object.hasOwn(CHECKS, k)) die(`There is no check called "${k}". Run chartcrime --list`);
if (opt.report && !/\.html?$/i.test(opt.report)) die('--report needs a file name that ends in .html');
/** Is anything there, even a shortcut that leads nowhere? */
const taken = (p) => !!lstatSync(p, { throwIfNoEntry: false });
if (opt.report && taken(opt.report) && !opt.force) die(`${opt.report} is already there. Add --force to replace it`);

/** Writes a new file, or swaps one with --force. Never writes through a shortcut somebody left in its place. */
function put(path, data, mode = 0o666) {
  if (!opt.force) { const f = openSync(path, 'wx', mode); try { writeFileSync(f, data); } finally { closeSync(f); } return; }
  const temp = join(dirname(path), `.chartcrime-${randomBytes(6).toString('hex')}.tmp`), f = openSync(temp, 'wx', mode);
  try { writeFileSync(f, data); closeSync(f); renameSync(temp, path); } catch (e) { try { closeSync(f); } catch {} try { unlinkSync(temp); } catch {} throw e; }
}

const SKIP = new Set(['node_modules', '.git']), files = [], listed = new Set(), MAX_FILE = 1 << 30;
let shortcuts = 0, unopened = 0;
const known = (p) => EXTENSIONS.includes(extname(p).slice(1).toLowerCase());
const walk = (p, top) => {
  let s;
  try { s = statSync(p); } catch { die(`No such file: ${p}`); }
  if (s.isDirectory()) {
    let names = [];
    try { names = readdirSync(p).sort(); } catch { warn(`Cannot open the folder ${plain(p)}`); unopened++; }
    // Shortcuts inside a folder are left alone: they can point in circles or out of the project.
    for (const n of names) {
      const q = join(p, n), here = lstatSync(q, { throwIfNoEntry: false });
      if (!here || SKIP.has(n) || n.startsWith('~$')) continue;
      if (here.isSymbolicLink()) { if (known(n)) shortcuts++; } else if (here.isDirectory() || here.isFile()) walk(q); // pipes and devices would block forever
    }
  } else if ((top || known(p)) && !listed.has(resolve(p)) && listed.add(resolve(p))) files.push({ path: p, size: s.size, mode: s.mode & 0o666, real: s.isFile() });
};
for (const p of paths) walk(p, true);

const colour = process.env.FORCE_COLOR ? process.env.FORCE_COLOR !== '0' : process.stdout.isTTY && !process.env.NO_COLOR, paint = (c) => (s) => (colour ? `\u001b[${c}m${s}\u001b[0m` : s);
const bold = paint(1), dim = paint(2), red = paint(31), green = paint(32), yellow = paint(33), tone = { crime: red, suspicious: yellow, tip: dim }, sign = { crime: '\u2717', suspicious: '?', tip: '\u00b7' };
const gh = process.env.GITHUB_ACTIONS === 'true' && !opt.json, many = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const command = (s) => console.log(s.replace(/##(?=\[)/g, '# #')), escape = (s) => String(s).replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A'), prop = (s) => escape(plain(s)).replace(/:/g, '%3A').replace(/,/g, '%2C');
const wrap = (s, pad) => { const w = Math.min(process.stdout.columns || 100, 110) - pad.length, out = ['']; for (const word of s.split(' ')) { if (out.at(-1).length + word.length + 1 > w && out.at(-1)) out.push(''); out[out.length - 1] += (out.at(-1) ? ' ' : '') + word; } return out.map((l) => pad + l).join('\n'); };
/** The smallest and the largest bar, as they are drawn and as they should be. */
const bars = ({ drawn, real }) => [['drawn', drawn], ['real', real]].map(([t, r]) => { const w = 32, a = '\u2588'.repeat(Math.max(1, Math.round(w / r))), b = '\u2588'.repeat(w); return `      ${t.padEnd(7)}${(t === 'drawn' ? red : green)(a)}\n             ${(t === 'drawn' ? red : green)(b)}`; }).join('\n');

const results = [];
let worst = 99, blocked = 0;
for (const { path: f, size, mode, real } of files) {
  let r, bytes = null;
  const blockedAs = (message) => ({ status: 'blocked', type: null, message, charts: [], notes: [], stats: { charts: 0, unreadable: 0, unsupported: 0, crimes: 0, suspicious: 0, tips: 0 } });
  if (!real) r = blockedAs('This is not a file');
  else if (size > MAX_FILE) r = blockedAs('This file is larger than 1 GB');
  else try { bytes = new Uint8Array(readFileSync(f)); r = check(bytes, { name: basename(f), ignore: opt.ignore, draw: !!opt.report }); } catch (e) { r = blockedAs(e.code === 'EACCES' || e.code === 'EPERM' ? 'No permission to open this file' : 'This file could not be opened'); }
  if (r.status === 'blocked' || r.stats.unreadable) blocked++;
  for (const c of r.charts) for (const x of c.findings) worst = Math.min(worst, LEVELS.indexOf(x.level));
  const row = { file: relative('.', f) || f, ...r };
  if (opt.fix && r.charts.some((c) => c.findings.some((x) => x.fixable))) {
    const out = join(dirname(f), `${basename(f, extname(f))}-honest${extname(f)}`), skipped = relative('.', out);
    try {
      const done = await fix(bytes, { name: basename(f), ignore: opt.ignore });
      if (done.bytes) { put(out, done.bytes, mode); row.fix = { saved: skipped, fixed: done.fixed.length, left: done.left.filter((x) => x.level !== 'tip').length, signed: done.signed }; }
    } catch (e) { row.fix = { skipped, reason: e.code === 'EEXIST' ? 'It is already there. Add --force to replace it' : e.code ? 'It could not be written' : e.message }; if (e.code !== 'EEXIST') blocked++; }
  }
  results.push(row);
  if (!opt.json) print(row);
}

function print(r) {
  if (r.status === 'blocked') { say(`\n${bold(plain(r.file))}  ${yellow('not checked')}\n  ${r.message}`); if (gh) command(`::warning file=${prop(r.file)}::${escape(r.message)}`); return; }
  const show = (c) => c.findings.filter((x) => x.level !== 'tip' || opt.tips), hit = r.charts.filter((c) => show(c).length);
  if (!hit.length && files.length > 8 && !r.notes.length) return; // a long folder only lists what needs attention
  const { crimes, suspicious, tips } = r.stats;
  say(`\n${bold(plain(r.file))}  ${!r.charts.length ? (r.status === 'incomplete' ? yellow('not checked') : dim('no charts')) : crimes ? red(`guilty: ${many(crimes, 'crime')} in ${many(r.charts.length, 'chart')}`) : suspicious ? yellow(`${suspicious} suspicious`) : r.status === 'incomplete' ? yellow(`nothing found in ${many(r.charts.length, 'chart')}, but not every chart could be checked`) : green(`not guilty: ${many(r.charts.length, 'chart')} checked`)}`);
  for (const c of hit) {
    say(`\n  ${bold(c.where)}  ${c.title ? `${c.title}, ` : ''}${dim(c.kind)}`);
    for (const x of show(c)) {
      say(`  ${tone[x.level](sign[x.level])} ${bold(x.title)}`);
      say(wrap(x.text, '    '));
      if (x.real && x.drawn) say(bars(x));
      say(dim(wrap(x.fix, '    ')));
      if (gh) command(`::${x.level === 'crime' ? 'error' : x.level === 'suspicious' ? 'warning' : 'notice'} file=${prop(r.file)},title=${prop(x.title)}::${escape(`${c.where}: ${x.text}`)}`);
    }
  }
  for (const n of r.notes) { say(`\n  ${yellow('!')} ${n}`); if (gh) command(`::warning file=${prop(r.file)}::${escape(n)}`); }
  if (r.fix?.saved) say(`\n  ${green('\u2713')} ${plain(r.fix.saved)} saved, ${many(r.fix.fixed, 'problem')} fixed${r.fix.left ? `, ${r.fix.left} left for you` : ''}${r.fix.signed ? '. The digital signature no longer matches the copy' : ''}`);
  if (r.fix?.skipped) say(`\n  ${yellow('!')} ${plain(r.fix.skipped)} was not saved. ${plain(r.fix.reason)}`);
  const all = hit.flatMap((c) => show(c)), can = opt.fix ? 0 : all.filter((x) => x.fixable).length;
  if (can) say(dim(`\n  --fix can repair ${all.length === 1 ? 'this' : can === 1 ? 'one of these' : `${can} of these`} in a copy of the file`));
  if (tips && !opt.tips) say(dim(`  ${many(tips, 'tip')} hidden, --tips shows ${tips === 1 ? 'it' : 'them'}`));
}

if (opt.report) try { put(opt.report, reportHtml(results)); } catch { die(`${opt.report} could not be written`); }
// Escaped, a # or a control code is still there for whoever reads the JSON, but does nothing in a log or a terminal.
if (opt.json) console.log(JSON.stringify(results.map(({ charts, ...r }) => ({ ...r, charts: charts.map(({ before, after, ...c }) => c) })), null, 2).replace(/##(?=\[)/g, '#\\u0023').replace(/[\u007f-\u009f\u061c\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`));
else {
  if (files.length > 1) {
    const guilty = results.filter((r) => r.status === 'crime').length, look = results.filter((r) => r.status === 'suspicious').length, n = results.reduce((a, r) => a + r.stats.charts, 0);
    say(`\n${many(files.length, 'file')} and ${many(n, 'chart')} checked${guilty ? `, ${red(`${many(guilty, 'file')} with misleading charts`)}` : ''}${look ? `, ${look} suspicious` : ''}${blocked ? `, ${blocked} could not be checked` : ''}${!guilty && !look && !blocked ? `, ${green('nothing misleading found')}` : ''}.`);
  } else if (!files.length) say('No PowerPoint, Excel or Word files here.');
  if (opt.report) say(`\n${plain(opt.report)} saved.`);
}
if (shortcuts) { warn(`${many(shortcuts, 'shortcut')} to Office files ${shortcuts === 1 ? 'was' : 'were'} not followed. Name ${shortcuts === 1 ? 'it' : 'them'} directly to check ${shortcuts === 1 ? 'it' : 'them'}.`); }
process.exitCode = opt.failOn !== 'never' && worst <= LEVELS.indexOf(opt.failOn) ? 1 : blocked || unopened ? 2 : 0;
