import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { check } from '../src/index.js';
import { pptx } from './helpers.js';

const bin = fileURLToPath(new URL('../bin/chartcrime.js', import.meta.url)), samples = fileURLToPath(new URL('../samples/', import.meta.url));
const env = { ...process.env, NO_COLOR: '1' }; delete env.FORCE_COLOR; delete env.GITHUB_ACTIONS;
const run = (args, o = {}) => { const r = spawnSync(process.execPath, [bin, ...args], { encoding: 'utf8', cwd: samples, env: { ...env, ...o.env }, ...o.spawn }); return { code: r.status, out: r.stdout, err: r.stderr }; };
const dir = () => mkdtempSync(join(tmpdir(), 'chartcrime-'));

test('finds, explains and fails', () => {
  const r = run(['quarterly-review.pptx']);
  assert.equal(r.code, 1); assert.match(r.out, /guilty: 5 crimes in 5 charts/); assert.match(r.out, /slide 1/); assert.match(r.out, /--fix can repair 2 of these/); assert.doesNotMatch(r.out, /\u001b/);
});
test('--fix keeps the original and never replaces a file unasked', () => {
  const d = dir(), f = join(d, 'deck.pptx'); copyFileSync(join(samples, 'quarterly-review.pptx'), f);
  const before = readFileSync(f), r = run([f, '--fix']);
  assert.match(r.out, /2 problems fixed, 3 left for you/); assert.deepEqual(readFileSync(f), before);
  assert.equal(check(new Uint8Array(readFileSync(join(d, 'deck-honest.pptx')))).stats.crimes, 3);
  writeFileSync(join(d, 'deck-honest.pptx'), 'mine'); assert.match(run([f, '--fix']).out, /already there/); assert.equal(readFileSync(join(d, 'deck-honest.pptx'), 'utf8'), 'mine');
  run([f, '--fix', '--force']); assert.notEqual(readFileSync(join(d, 'deck-honest.pptx'), 'utf8'), 'mine');
});
test('--json', () => {
  const [r] = JSON.parse(run(['sales-dashboard.xlsx', '--json']).out);
  assert.equal(r.file, 'sales-dashboard.xlsx'); assert.equal(r.status, 'crime'); assert.equal(r.charts[0].findings[0].id, 'total-slice'); assert.equal(r.charts[0].before, undefined);
});
test('--report writes one page without scripts', () => {
  const out = join(dir(), 'r.html'), r = run(['quarterly-review.pptx', '--report', out]), html = readFileSync(out, 'utf8');
  assert.equal(r.code, 1); assert.match(html, /4 of 5 charts mislead/); assert.equal(html.match(/<svg/g).length, 8); assert.doesNotMatch(html, /<script|https?:\/\/(?!www\.w3\.org)/);
  assert.equal(run(['quarterly-review.pptx', '--report', out]).code, 2);
});
test('exit codes', async () => {
  const d = dir(), clean = join(d, 'clean.pptx'); writeFileSync(clean, await pptx([[{ series: { S: [10, 20, 30] } }]]));
  assert.equal(run([clean]).code, 0); assert.match(run([clean]).out, /not guilty: 1 chart checked/);
  assert.equal(run(['quarterly-review.pptx', '--fail-on', 'never']).code, 0);
  writeFileSync(join(d, 'old.ppt'), Buffer.from('d0cf11e0a1b11ae1', 'hex')); assert.equal(run([join(d, 'old.ppt')]).code, 2);
  assert.equal(run(['nope.pptx']).code, 2); assert.equal(run(['--wat']).code, 2); assert.equal(run([]).code, 2); assert.equal(run(['--ignore', 'nope', 'x']).code, 2);
  assert.equal(run(['service-report.docx', '--ignore', 'flipped,bubble-width']).code, 0);
});
test('folders', async () => {
  const d = dir(); mkdirSync(join(d, 'node_modules')); mkdirSync(join(d, 'a'));
  const b = await pptx([[{ series: { S: [91, 92, 96] } }]]); for (const p of ['node_modules/x.pptx', 'a/y.pptx', '~$z.pptx']) writeFileSync(join(d, p), b);
  writeFileSync(join(d, 'notes.txt'), 'hi'); const r = JSON.parse(run([d, '--json']).out); assert.equal(r.length, 1); assert.ok(existsSync(join(d, 'a/y.pptx')));
});
test('a file named twice is checked once', async () => {
  const d = dir(), f = join(d, 'a.pptx'); writeFileSync(f, await pptx([[{ series: { S: [91, 92, 96] } }]]));
  assert.equal(JSON.parse(run([f, d, join(d, '.', 'a.pptx'), '--json']).out).length, 1); assert.match(run([f]).out, /--fix can repair this in a copy/);
});
test('GitHub annotations cannot be forged by a file', async () => {
  const d = dir(), f = join(d, 'x.pptx'); writeFileSync(f, await pptx([[{ cats: ['A', 'B', '::error::pwned\n::stop-commands::x'], series: { S: [91, 92, 96] } }]]));
  const r = run([f], { env: { GITHUB_ACTIONS: 'true' } }), lines = r.out.split('\n').filter((l) => l.startsWith('::'));
  assert.equal(lines.length, 1); assert.match(lines[0], /^::error file=.*title=Bars that do not start at zero::slide 1: /);
});
