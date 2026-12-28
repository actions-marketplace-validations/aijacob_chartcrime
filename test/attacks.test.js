// Every attack that once worked, so it never works again.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdtempSync, readFileSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { check, fix } from '../src/index.js';
import { Zip } from '../src/office/zip.js';
import { parseXml, serialize } from '../src/office/xml.js';
import { chartXml, pptx, xlsx } from './helpers.js';

const guilty = { series: { S: [91, 92, 96] } }, innocent = { series: { S: [10, 20, 30] } }, make = (f) => pptx([[f(chartXml(guilty))]]), unix = process.platform !== 'win32';
const quick = async (name, bytes) => { const b = await bytes, t = performance.now(), r = check(b, { draw: true }); assert.ok(performance.now() - t < 5000, `${name} took ${Math.round(performance.now() - t)} ms`); return r; };
const change = async (bytes, part, f) => { const z = Zip.read(await bytes); z.set(part, f(new TextDecoder().decode(z.get(part)))); return z.write(); };
const table = [['', 'S'], ['A', 91], ['B', 92], ['C', 96]];

test('small files cannot keep it busy', async () => {
  const n = 2e5, more = (s) => (x) => x.replace('<c:chart>', `<c:chart>${s}`);
  for (const [name, f] of Object.entries({
    'open comments': more('<!--'.repeat(n)), 'open CDATA': more('<![CDATA['.repeat(n)), 'open instructions': more('<?'.repeat(n)), 'only <': more('<'.repeat(2e7)), 'open quotes': more(`<a ${'"'.repeat(n + 1)}`), 'half tags': more('<a '.repeat(n)),
    'close tags for nothing': more('<a>'.repeat(1e5) + '</z>'.repeat(1e5)), 'deep nesting': more('<a>'.repeat(5e5)), 'empty groups': (x) => x.replace('<c:plotArea>', '<c:plotArea>' + '<c:barChart/>'.repeat(n)),
    'many series': (x) => { const s = /<c:ser>.*?<\/c:ser>/s.exec(x)[0].replace(/ptCount val="3"/g, 'ptCount val="20000"'); return x.replace(s, s.repeat(3000)); }, 'a long number format': (x) => x.replace(/General/g, '['.repeat(5e6)),
  })) await quick(name, make(f));
  await quick('open relationships', change(make((x) => x), 'ppt/slides/_rels/slide1.xml.rels', () => '<Relationship "'.repeat(n)));
  const sheet = (f) => change(xlsx(table, guilty), 'xl/worksheets/sheet1.xml', f);
  for (const s of ['<row>', '<row r="2"', '<col ', '<c r="B2">']) await quick(s, sheet((x) => x.replace('<sheetData>', `<sheetData>${s.repeat(n)}`)));
  await quick('phonetic text', sheet((x) => x.replace('<is>', `<is>${'<rPh>'.repeat(n)}`)));
  const all = (x) => { const y = x.replace(/<c:f>[^<]*<\/c:f>/g, '<c:f>Sheet1!$A$1:$XFD$1048576</c:f>'), s = /<c:ser>.*?<\/c:ser>/s.exec(y)[0]; return y.replace(s, s.repeat(200)); };
  await quick('200 series over a whole sheet', change(xlsx(table, guilty), 'xl/charts/chart1.xml', all));
  await quick('the same with every column hidden', change(change(xlsx(table, guilty), 'xl/charts/chart1.xml', all), 'xl/worksheets/sheet1.xml', (x) => x.replace('<sheetData>', '<cols><col min="1" max="16384" hidden="1"/></cols><sheetData>')));
});

test('a misleading chart cannot hide', async () => {
  const seen = async (name, bytes) => assert.ok(['crime', 'blocked', 'incomplete'].includes(check(await bytes).status), name);
  await seen('points in another order', make((x) => x.replace(/<c:ptCount val="3"\/>/g, '').replace(/(<c:pt idx="0">.*?<\/c:pt>)(<c:pt idx="1">.*?<\/c:pt>)(<c:pt idx="2">.*?<\/c:pt>)/gs, '$3$2$1')));
  const decoy = /<c:plotArea>.*<\/c:plotArea>/s.exec(chartXml(innocent))[0].replace(/c:plotArea/g, 'x:plotArea');
  await seen('a decoy in a namespace Office skips', make((x) => x.replace('<c:chartSpace ', '<c:chartSpace xmlns:x="urn:decoy" ').replace('<c:plotArea>', `${decoy}<c:plotArea>`)));
  await seen('a plot inside an alternative', make((x) => x.replace(/(<c:barChart>.*<\/c:barChart>)/s, '<mc:AlternateContent xmlns:mc="m"><mc:Choice>$1</mc:Choice></mc:AlternateContent>')));
  await seen('broken links', change(make((x) => x), 'ppt/slides/_rels/slide1.xml.rels', () => '<Relationships><Relationship "'));
  await seen('no stored numbers', pptx([[innocent, chartXml(guilty).replace(/<c:v>\d+<\/c:v>/g, '')]], { book: null }));
  const r = check(await pptx([[innocent, chartXml(guilty).replace(/<c:v>\d+<\/c:v>/g, '')]], { book: null }));
  assert.equal(r.status, 'incomplete'); assert.equal(r.stats.unreadable, 1); assert.match(r.notes[0], /could not be checked/);
});
test('two parts with one name are refused', async () => {
  const z = Zip.read(await make((x) => x)); z.entries.set('PPT/charts/chart1.xml', { name: 'PPT/charts/chart1.xml', data: new Uint8Array(3), method: 0 });
  assert.match(check(await z.write()).message, /two parts with the same name/);
});
test('names that lead out of the file are not passed on', async () => {
  for (const name of ['../../evil.txt', '/etc/cron.d/x', 'C:/x', '..\\evil']) { const z = Zip.read(await make((x) => x)); z.entries.set(name, { name, data: new Uint8Array(1), method: 0 }); await assert.rejects(z.write(), /points outside/); }
});
test('names every JavaScript object has are only names', async () => {
  for (const w of ['constructor', '__proto__', 'toString']) {
    const r = check(await make((x) => x.replace('<c:plotArea>', `<c:plotArea><c:${w}/>`).replace('<c:cat>', `<c:spPr><a:solidFill><a:schemeClr val="${w}"/></a:solidFill></c:spPr><c:cat>`).replace('<c:v>A</c:v>', `<c:v>&${w};</c:v>`)), { draw: true });
    assert.equal(r.status, 'crime'); assert.match(r.charts[0].findings[0].text, new RegExp(`&${w};`)); assert.doesNotMatch(r.charts[0].before, /function|\[object/);
  }
});
test('a number format called constructor', async () => {
  const z = Zip.read(await xlsx([['', 'S'], ['A', 91], ['B', 92], ['C', 96]], { series: { S: [91, 92, 96] } }));
  z.set('xl/styles.xml', '<styleSheet><cellXfs><xf numFmtId="constructor"/></cellXfs></styleSheet>');
  assert.equal(check(await z.write()).status, 'crime');
});
test('nothing in a file is fetched or expanded', async () => {
  const r = check(await make((x) => x.replace('?>', '?><!DOCTYPE x [<!ENTITY a SYSTEM "file:///etc/passwd"><!ENTITY b "&a;&a;">]>').replace('<c:v>A</c:v>', '<c:v>&a;&b;</c:v>')));
  assert.match(r.charts[0].findings[0].text, /"&a;&b;"/);
});
test('markup survives a round trip', () => {
  for (const x of ['<a b="1" c=\'>\'><b/><c></c>t&amp;<!-- <x> --><![CDATA[<y>]]><?z ?></a>', '<a><b></a>x', '<a "', '<a><', 'x<a>y</a >z', '<a b="<"/>']) assert.equal(serialize(parseXml(serialize(parseXml(x)))), serialize(parseXml(x)));
  const x = '<c:a xmlns:c="n"  b = "1" ><c:b /><c:c></c:c>\n</c:a>'; assert.equal(serialize(parseXml(x)), x);
});

// The command line
const bin = fileURLToPath(new URL('../bin/chartcrime.js', import.meta.url)), dir = () => mkdtempSync(join(tmpdir(), 'chartcrime-')), base = { ...process.env, NO_COLOR: '1' }; delete base.FORCE_COLOR; delete base.GITHUB_ACTIONS;
const run = (args, env = {}, cwd) => { const r = spawnSync(process.execPath, [bin, ...args], { encoding: 'utf8', env: { ...base, ...env }, timeout: 20000, cwd }); assert.ok(!r.error, String(r.error)); return { code: r.status, out: r.stdout + r.stderr }; };
/** GitHub runs a line that starts with :: after spaces, and an older form anywhere in a line. */
const commands = (out) => out.split(/[\r\n]+/).filter((l) => (/^\s*::/.test(l) && !/^::(error|warning|notice) file=[^:]*::/.test(l)) || /##\[/.test(l));

test('a chart cannot give orders to a build log', async () => {
  const d = dir(), f = join(d, 'a.pptx');
  for (let i = 1; i < 30; i += 2) {
    const evil = `${'x'.repeat(i)} ::stop-commands::t`;
    writeFileSync(f, await pptx([[{ cats: ['A', 'B', evil], series: { [evil]: [91, 92, 96], T: [90, 91, 92] }, title: `##[add-mask]a ${evil}` }]]));
    for (const args of [[f], [f, '--json']]) assert.deepEqual(commands(run(args, { GITHUB_ACTIONS: 'true' }).out), []);
  }
  if (unix) for (const n of ['a\n::stop-commands::x.pptx', '##[add-mask]b.pptx', ' ::add-mask::c.pptx']) writeFileSync(join(d, n), readFileSync(f));
  assert.deepEqual(commands(run(['.'], { GITHUB_ACTIONS: 'true' }, d).out), []);
});
test('a chart cannot take over a terminal', async () => {
  const d = dir(), f = join(d, 'a.xlsx'), evil = 'x\u001b]0;pwn\u0007\u009b2J\u202e\u2028\u061c\u0085y';
  writeFileSync(f, await xlsx([['', evil], [evil, 91], ['B', 92], ['C', 96]], { cats: [evil, 'B', 'C'], series: { [evil]: [91, 92, 96] }, title: evil }));
  for (const args of [[f, '--tips'], [f, '--json']]) assert.doesNotMatch(run(args).out, /[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u061c\u200b-\u200f\u2028-\u202e\u2060-\u2069]/);
});
test('a pipe in a folder does not block it', { skip: !unix }, async () => {
  const d = dir(); execFileSync('mkfifo', [join(d, 'pipe.pptx')]); writeFileSync(join(d, 'ok.pptx'), await make((x) => x));
  assert.equal(run([d]).code, 1); assert.match(run([join(d, 'pipe.pptx')]).out, /not a file/);
});
test('copies and reports are never written through a planted shortcut', { skip: !unix }, async () => {
  for (const force of [[], ['--force']]) {
    const d = dir(), f = join(d, 'deck.pptx'), new1 = join(d, 'new.txt'), old = join(d, 'old.txt');
    writeFileSync(f, await make((x) => x)); writeFileSync(old, 'keep');
    symlinkSync(new1, join(d, 'deck-honest.pptx')); symlinkSync(old, join(d, 'r.html'));
    run([f, '--fix', ...force]); run([f, '--report', join(d, 'r.html'), ...force]);
    assert.equal(existsSync(new1), false); assert.equal(readFileSync(old, 'utf8'), 'keep');
    if (force.length) assert.equal(check(new Uint8Array(readFileSync(join(d, 'deck-honest.pptx')))).status, 'clean');
  }
});
test('the copy of a private file stays private, and skipped shortcuts are named', { skip: !unix }, async () => {
  const d = dir(), f = join(d, 'deck.pptx'); writeFileSync(f, await make((x) => x)); chmodSync(f, 0o600); run([f, '--fix']);
  assert.equal(statSync(join(d, 'deck-honest.pptx')).mode & 0o077, 0);
  const e = dir(); symlinkSync(f, join(e, 'link.pptx')); assert.match(run([e]).out, /1 shortcut to Office files was not followed/);
});
test('odd arguments', async () => {
  const d = dir(); writeFileSync(join(d, '--fix.pptx'), await make((x) => x));
  assert.equal(run(['--', '--fix.pptx'], {}, d).code, 1); assert.equal(run(['--ignore', 'constructor', '--', '--fix.pptx'], {}, d).code, 2);
});
test('a chart that could not be read fails the build', async () => {
  const f = join(dir(), 'a.pptx'); writeFileSync(f, await pptx([[innocent, chartXml(guilty).replace(/<c:v>\d+<\/c:v>/g, '')]], { book: null }));
  const r = run([f]); assert.equal(r.code, 2); assert.match(r.out, /not every chart could be checked/);
});
