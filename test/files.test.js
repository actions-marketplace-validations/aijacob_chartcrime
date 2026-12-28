import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { check, fix } from '../src/index.js';
import { chartXml, pptx, xlsx, zip64 } from './helpers.js';

const sample = (n) => new Uint8Array(readFileSync(new URL(`../samples/${n}`, import.meta.url)));
const found = (r) => r.charts.map((c) => [c.where, c.findings.filter((f) => f.level !== 'tip').map((f) => f.id)]);

test('the sample deck', () => {
  const r = check(sample('quarterly-review.pptx'));
  assert.equal(r.type, 'powerpoint'); assert.equal(r.status, 'crime');
  assert.deepEqual(found(r), [['slide 1', ['cut-axis']], ['slide 2', ['three-d', 'pie-total']], ['slide 3', ['uneven-time']], ['slide 4', ['fake-label']], ['slide 5', []]]);
  assert.equal(r.charts[0].title, 'Old Port has the happiest customers'); // taken from the slide
});
test('the sample dashboard', () => assert.deepEqual(found(check(sample('sales-dashboard.xlsx'))), [['sheet "Dashboard", at B2', ['total-slice']], ['sheet "Dashboard", at K2', ['stacked-lines']], ['sheet "Dashboard", at B19', ['cut-axis', 'backwards-time']], ['sheet "Dashboard", at K19', []]]));
test('the sample report', () => {
  const r = check(sample('service-report.docx'));
  assert.deepEqual(found(r), [['chart 1', ['flipped']], ['chart 2', ['bubble-width']]]);
  assert.deepEqual(r.charts.map((c) => c.title), ['Complaints', 'Office size']); // taken from the headings
});

test('a deck that shows older numbers than its own sheet', async () => {
  const chart = { series: { Sales: [42, 50, 60] } };
  const f = check(await pptx([[chart]], { book: [['', 'Sales'], ['A', 57], ['B', 50], ['C', 60]] })).charts[0].findings;
  assert.deepEqual(f.map((x) => x.id), ['old-numbers']); assert.match(f[0].text, /"A" is drawn as 42, but the sheet behind the chart says 57/);
  assert.equal(check(await pptx([[chart]])).status, 'clean');
  assert.equal(check(await pptx([[chart]], { book: [['', 'Sales'], ['A', { f: 'X!A1' }], ['B', 50], ['C', 60]] })).status, 'clean'); // not calculated yet
});
test('Excel charts are read from the cells, not from the stored copy', async () => {
  const r = check(await xlsx([['', 'Sales'], ['A', 91], ['B', 92], ['C', 96]], { series: { Sales: [10, 50, 90] } }));
  assert.deepEqual(found(r), [['sheet "Sheet1", at D5', ['cut-axis']]]);
  assert.deepEqual(found(check(await xlsx([['', 'Sales'], ['A', 91], ['B', 92], ['C', 96]], { series: { Sales: [1, 2, 3] }, bare: true })))[0][1], ['cut-axis']);
});
test('text in a cell is drawn as zero', async () => {
  const f = check(await xlsx([['', 'Sales'], ['A', 40], ['B', 'n/a'], ['C', 60]], { tag: 'lineChart', series: { Sales: [40, 0, 60] } })).charts[0].findings.filter((x) => x.level !== 'tip');
  assert.deepEqual(f.map((x) => [x.id, x.title, x.fixable]), [['blank-as-zero', 'Text drawn as zero', false]]); assert.match(f[0].fix, /=NA\(\)/);
});
test('rows next door that were forgotten', async () => {
  const head = ['', 'Sales'], rows = [['2020', 10], ['2021', 20], ['2022', 30], ['2023', 40], ['2024', 50]], chart = { cats: ['2020', '2021', '2022'], series: { Sales: [10, 20, 30] }, rows: [2, 4] };
  const f = check(await xlsx([head, ...rows], chart)).charts[0].findings;
  assert.deepEqual(f.map((x) => [x.id, x.level]), [['left-out', 'suspicious']]); assert.match(f[0].text, /also has "2023" and "2024" right below the charted rows/);
  assert.equal(check(await xlsx([head, ...rows.slice(0, 3), ['Total', { f: 'SUM(B2:B4)', v: 60 }]], chart)).status, 'clean');
  assert.match(check(await xlsx([head, ...rows], { ...chart, cats: ['2022', '2023', '2024'], rows: [4, 6] })).charts[0].findings[0].text, /"2020" and "2021" right above/);
});
test('hidden rows', async () => {
  const r = check(await xlsx([['', 'Sales'], ['A', 10], ['B', 200], ['C', 30], ['D', 40]], { cats: ['A', 'B', 'C', 'D'], series: { Sales: [10, 200, 30, 40] } }, { hidden: [3] }));
  assert.deepEqual(found(r)[0][1], ['hidden-rows']); assert.match(r.charts[0].findings[0].text, /1 of 4 values/);
});
test('pivot charts are taken as they were stored, without the totals', async () => {
  const chart = { tag: 'pieChart', cats: ['A', 'B', 'C'], series: { Sales: [10, 20, 30] }, rows: [2, 5] };
  const bytes = async (pivot) => { const x = chartXml(chart).replace('<c:chart>', `${pivot ? '<c:pivotSource><c:name>P</c:name></c:pivotSource>' : ''}<c:chart>`); return pptx([[x]], { book: [['', 'Sales'], ['A', 10], ['B', 20], ['C', 30], ['Total', 60]] }); };
  assert.equal(check(await bytes(true)).status, 'clean');
});
test('other prefixes and strict files are understood', async () => {
  const x = chartXml({ series: { Score: [91, 92, 96] } }).replace(/<(\/?)c:/g, '<$1ns0:').replace('xmlns:c=', 'xmlns:ns0=');
  assert.deepEqual(found(check(await pptx([[x]]))), [['slide 1', ['cut-axis']]]);
});
test('zip64 files are read and repaired, and two indexes that disagree are refused', async () => {
  const b = await pptx([[{ series: { Score: [91, 92, 96] } }]]), long = zip64(b);
  assert.equal(check(long).status, 'crime'); assert.equal(check((await fix(long)).bytes).status, 'clean');
  const end = b.length - 22, other = zip64(b); other.set(b.subarray(end + 8, end + 20), other.length - 14); // the short index now points somewhere else
  assert.match(check(other).message, /two different indexes/);
});
test('drawings come as plain SVG', () => {
  for (const c of check(sample('quarterly-review.pptx'), { draw: true }).charts) { assert.match(c.before, /^<svg [^>]*viewBox/); assert.equal(!!c.after, c.findings.some((f) => f.level === 'crime')); assert.doesNotMatch(c.before + (c.after ?? ''), /NaN|undefined|Infinity|<script/); }
});
