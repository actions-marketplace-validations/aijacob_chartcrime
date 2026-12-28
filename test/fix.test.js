import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { check, fix } from '../src/index.js';
import { Package } from '../src/office/package.js';
import { pptx } from './helpers.js';

const repair = async (chart) => { const bytes = await pptx([[chart]]), r = await fix(bytes); return { ...r, before: bytes, xml: r.bytes ? new Package(r.bytes).text('ppt/charts/chart1.xml') : null, after: r.bytes ? check(r.bytes) : null }; };
const min = (v) => `<c:orientation val="minMax"/><c:min val="${v}"/>`;

test('a cut axis starts at zero again, and a step that no longer fits goes', async () => {
  const r = await repair({ series: { Score: [91, 92, 96] }, axis: min(90) });
  assert.match(r.xml, /<c:min val="0"\/>/); assert.equal(r.after.status, 'clean');
});
test('an automatic axis gets its zero in the place the schema wants', async () => {
  const r = await repair({ series: { Score: [91, 92, 96] }, axis: '<c:orientation val="minMax"/><c:max val="100"/>' });
  assert.match(r.xml, /<c:orientation val="minMax"\/><c:max val="100"\/><c:min val="0"\/>/);
});
test('3-D becomes flat, and the flat version does not hide a cut axis', async () => {
  const r = await repair({ tag: 'bar3DChart', grouping: 'stacked', series: { A: [91, 92, 96], B: [1, 1, 1] }, tail: '<c:gapDepth val="1"/><c:shape val="box"/>', view: '<c:view3D><c:rotX val="15"/></c:view3D><c:floor/>' });
  assert.match(r.xml, /<c:barChart>.*<c:overlap val="100"\/><c:axId/s); assert.doesNotMatch(r.xml, /3D|gapDepth|c:shape|c:floor/); assert.equal(r.after.status, 'clean');
  assert.match((await repair({ tag: 'pie3DChart', series: { S: [1, 2, 3] }, view: '<c:view3D><c:rotY val="40"/></c:view3D>' })).xml, /<c:firstSliceAng val="40"\/><\/c:pieChart>/);
});
test('the other repairs', async () => {
  assert.match((await repair({ series: { S: [20, 40, 80] }, axis: '<c:orientation val="maxMin"/>' })).xml, /<c:axId val="2"\/><c:scaling><c:orientation val="minMax"\/>/);
  assert.match((await repair({ tag: 'lineChart', grouping: 'stacked', series: { A: [5, 6, 7], B: [2, 3, 4] } })).xml, /<c:grouping val="standard"\/>/);
  assert.doesNotMatch((await repair({ tag: 'bubbleChart', series: { S: [10, 20, 40] }, tail: '<c:sizeRepresents val="w"/>' })).xml, /sizeRepresents/);
  assert.doesNotMatch((await repair({ series: { S: [20, 40, 180] }, axis: '<c:orientation val="minMax"/><c:max val="100"/>' })).xml, /c:max/);
  const two = await repair({ tag: 'lineChart', fmt: '0%', series: { A: [0.2, 0.5, 0.9], B: [0.02, 0.05, 0.09] }, second: ['B'] });
  assert.equal(two.xml.match(/<c:max val="1"\/>/g).length, 2); assert.equal(two.after.status, 'clean');
});
test('missing values become a gap, and the axis stays where it was', async () => {
  const chart = { tag: 'lineChart', cats: ['A', 'B', 'C', 'D'], series: { S: [90, null, 96, 95] }, blanks: 'zero' }, r = await repair(chart);
  assert.match(r.xml, /<c:dispBlanksAs val="gap"\/>/); assert.match(r.xml, /<c:min val="0"\/>/); assert.equal(r.after.status, 'clean');
  const both = await repair({ ...chart, grouping: 'stacked', series: { S: [90, null, 96, 95], T: [50, 60, 70, 80] } }); // plain lines would show the zero that stacking hid
  assert.match(both.xml, /<c:grouping val="standard"\/>.*<c:dispBlanksAs val="gap"\/>/s); assert.equal(both.after.status, 'clean');
});
test('time is turned around, and the numbers stay on their side', async () => {
  const series = { Sales: [90, 60, 40] }, r = await repair({ cats: ['2024', '2023', '2022'], series });
  assert.match(r.xml, /<c:catAx><c:axId val="1"\/><c:scaling><c:orientation val="maxMin"\/>/); assert.match(r.xml, /<c:crossAx val="1"\/><c:crosses val="max"\/><\/c:valAx>/); assert.equal(r.after.status, 'clean');
  assert.match((await repair({ cats: ['2022', '2023', '2024'], series, cat: '<c:orientation val="maxMin"/>' })).xml, /<c:catAx><c:axId val="1"\/><c:scaling><c:orientation val="minMax"\/>/);
  const years = (s) => [...s.matchAll(/>(20\d\d)<\/text>/g)].map((m) => m[1]), c = check(await pptx([[{ cats: ['2024', '2023', '2022'], series }]]), { draw: true }).charts[0];
  assert.deepEqual([years(c.before), years(c.after)], [['2024', '2023', '2022'], ['2022', '2023', '2024']]);
});
test('hanging bars are put back on the floor', async () => {
  const r = await repair({ series: { S: [10, 25, 50] }, catAxis: '<c:crosses val="max"/>' });
  assert.doesNotMatch(r.xml, /crosses val="max"/); assert.equal(r.after.status, 'clean');
});
test('what needs a person is left alone and listed', async () => {
  const r = await repair({ tag: 'pieChart', fmt: '0%', series: { Share: [0.5, 0.4, 0.4] } });
  assert.equal(r.bytes, null); assert.deepEqual(r.left.map((x) => [x.id, x.fixable, x.where]), [['pie-total', false, 'slide 1']]);
});
test('nothing but the repaired charts changes, down to the byte', async () => {
  for (const name of ['quarterly-review.pptx', 'sales-dashboard.xlsx', 'service-report.docx']) {
    const bytes = new Uint8Array(readFileSync(new URL(`../samples/${name}`, import.meta.url))), r = await fix(bytes), a = new Package(bytes), b = new Package(r.bytes);
    assert.deepEqual(b.names(), a.names());
    const changed = a.names().filter((n) => Buffer.compare(a.bytes(n), b.bytes(n)));
    assert.ok(changed.length && changed.every((n) => /charts\/chart\d+\.xml$/.test(n)), changed.join());
    const values = (p) => a.names().filter((n) => /charts\/chart\d+\.xml$/.test(n)).map((n) => p.text(n).match(/<c:v>[^<]*/g).join());
    assert.deepEqual(values(b), values(a));
  }
});
