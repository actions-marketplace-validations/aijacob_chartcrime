import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { check, CHECKS } from '../src/index.js';
import { pptx } from './helpers.js';

const ids = async (chart, options) => (await run(chart, options)).map((f) => f.id);
const run = async (chart, options) => { const r = check(await pptx([[chart]]), options); assert.notEqual(r.status, 'blocked', r.message); return r.charts[0].findings; };
const only = async (chart, id) => { const f = await run(chart); assert.deepEqual(f.filter((x) => x.level !== 'tip').map((x) => x.id), [id]); return f.find((x) => x.id === id); };
const min = (v) => `<c:orientation val="minMax"/><c:min val="${v}"/>`, max = (v) => `<c:orientation val="minMax"/><c:max val="${v}"/>`;

test('bars on an axis that starts at 90', async () => {
  const f = await only({ series: { Score: [91, 92, 96] }, axis: min(90) }, 'cut-axis');
  assert.equal(f.level, 'crime');
  assert.match(f.text, /starts at 90, not zero\. "C" \(96\) is 5\.5% more than "A" \(91\), but its bar is drawn 6 times as tall/);
  assert.equal(f.drawn, 6);
});
test('the axis Office cuts by itself, and the five sixths rule', async () => {
  assert.match((await only({ series: { Score: [91, 92, 96] } }, 'cut-axis')).text, /^Office starts this axis at about 90 by itself/);
  assert.deepEqual(await ids({ series: { Score: [50, 70, 96] } }), []);
  assert.deepEqual(await ids({ series: { Score: [83.3, 90, 100] } }), []); // just under five sixths
  assert.deepEqual(await ids({ series: { Score: [83.4, 90, 100] } }), ['cut-axis']);
});
test('axes that are fine', async () => {
  assert.deepEqual(await ids({ series: { Score: [91, 92, 96] }, axis: min(0) }), []);
  assert.deepEqual(await ids({ series: { Score: [-5, 8, 12] } }), []);
  assert.deepEqual(await ids({ series: { Score: [500, 700, 900] }, axis: min(1) }), []); // too small to see
  assert.deepEqual(await ids({ series: { Score: [95, 95, 95] } }), []);
  assert.deepEqual(await ids({ series: { Index: [96, 104, 110] }, axis: min(0), catAxis: '<c:crossesAt val="100"/>' }), []); // above and below 100 on purpose
});
test('a bar that disappears completely', async () => assert.match((await only({ series: { Score: [40, 92, 96] }, axis: min(50) }, 'cut-axis')).text, /"A" \(?40|"A" is 40, but nothing of it is drawn/));
test('negative values cut at the top', async () => assert.equal((await only({ series: { Loss: [-91, -92, -96] } }, 'cut-axis')).level, 'crime'));
test('bars that hang from the far end', async () => {
  const f = await only({ series: { Sales: [10, 25, 50] }, catAxis: '<c:crosses val="max"/>' }, 'cut-axis');
  assert.match(f.text, /start at 60, the far end of the axis.*"C" \(50\) is 5 times as much as "A" \(10\), but it gets the shorter bar/);
  await only({ series: { Loss: [-10, -25, -50] }, catAxis: '<c:crosses val="min"/>' }, 'cut-axis');
  assert.deepEqual(await ids({ series: { Loss: [-10, -25, -50] }, catAxis: '<c:crosses val="max"/>' }), []); // the far end of a loss is zero
  assert.deepEqual(await ids({ series: { Rank: [1, 5, 9] }, axis: '<c:orientation val="maxMin"/>', catAxis: '<c:crosses val="max"/>' }), []); // the best rank on top
});
test('an end set far above the values keeps Office from cutting the start', async () => {
  assert.deepEqual(await ids({ series: { Score: [88, 90, 94] }, axis: max(100) }), ['cut-axis']);
  assert.deepEqual(await ids({ series: { Score: [88, 90, 94] }, axis: max(150) }), []);
});
test('stacks are judged by their total', async () => {
  assert.match((await only({ series: { One: [40, 41, 42], Two: [50, 51, 54] }, grouping: 'stacked', axis: min(80) }, 'cut-axis')).text, /"C" stack \(96\) is 6\.7% more than the "A" stack \(90\)/);
  assert.deepEqual(await ids({ series: { One: [40, 41, 42], Two: [50, 51, 54] }, grouping: 'stacked' }), []);
});
test('areas count, lines only get a tip', async () => {
  assert.equal((await only({ tag: 'areaChart', series: { Score: [91, 92, 96] } }, 'cut-axis')).title, 'An area that does not start at zero');
  assert.deepEqual((await run({ tag: 'lineChart', series: { Score: [91, 92, 96] } })).map((f) => [f.id, f.level]), [['zoomed-line', 'tip']]);
});
test('horizontal bars are long, not tall', async () => assert.match((await only({ dir: 'bar', series: { Score: [91, 92, 96] } }, 'cut-axis')).text, /6 times as long/));

test('values beyond the end of the axis', async () => {
  assert.match((await only({ series: { Sales: [20, 40, 180] }, axis: max(100) }, 'clipped')).text, /ends at 100, but "C" is 180/);
  assert.deepEqual(await ids({ series: { Sales: [20, 40, 100.5] }, axis: max(100) }), []);
});
test('an upside-down axis, unless it is a ranking', async () => {
  const axis = '<c:orientation val="maxMin"/>';
  assert.equal((await only({ series: { Deaths: [20, 40, 80] }, axis }, 'flipped')).level, 'crime');
  assert.deepEqual(await ids({ series: { Rank: [4, 2, 1] }, axis }), []);
  assert.deepEqual(await ids({ series: { Sales: [20, 40, 80] }, dir: 'bar', cat: axis }), []); // first row on top is normal
});
test('missing values that fall to zero', async () => {
  const cats = ['Jan', 'Feb', 'Mar', 'Apr'], line = { tag: 'lineChart', cats, series: { Sales: [40, null, 60, 55] } };
  const f = await only({ ...line, blanks: 'zero' }, 'blank-as-zero');
  assert.equal(f.level, 'crime'); assert.match(f.text, /^"Feb" has no value, so the line drops to 0 there\. The lowest real value is 40\./);
  assert.match((await only({ ...line, series: { Sales: [40, 60, null, null], Costs: [30, 31, 32, 33] }, blanks: 'zero' }, 'blank-as-zero')).text, /^"Mar" and "Apr" have no value, so the line "Sales"/);
  for (const blanks of ['gap', 'span', undefined]) assert.deepEqual(await ids({ ...line, blanks }), []);
  assert.deepEqual(await ids({ ...line, series: { Sales: [40, null, 0, 55] }, blanks: 'zero' }), []); // zero is a normal value here
  assert.deepEqual(await ids({ ...line, series: { Sales: [40, '#N/A', 60, 55] }, blanks: 'zero' }), []); // Office skips errors
  assert.deepEqual(await ids({ ...line, tag: 'barChart', blanks: 'zero' }), []); // a missing bar looks the same either way
});
test('time that runs backwards', async () => {
  const series = { Sales: [90, 60, 40] };
  await only({ cats: ['2024', '2023', '2022'], series }, 'backwards-time');
  await only({ cats: ['Q3 2024', 'Q2 2024', 'Q1 2024'], series }, 'backwards-time');
  await only({ cats: ['2022', '2023', '2024'], series, cat: '<c:orientation val="maxMin"/>' }, 'backwards-time');
  assert.deepEqual(await ids({ cats: ['2024', '2023', '2022'], series, cat: '<c:orientation val="maxMin"/>' }), []);
  assert.deepEqual(await ids({ cats: ['2024', '2023', '2022'], series, dir: 'bar' }), []);
  assert.deepEqual(await ids({ cats: ['2024', '2023', '2022'], series, title: 'المبيعات' }), []); // read from right to left
  assert.deepEqual(await ids({ cats: ['March', 'February', 'January'], series }), []); // the year is unknown
  assert.deepEqual((await run({ tag: 'lineChart', cats: ['2025', '2020', '2019', '2018'], series: { S: [4, 3, 2, 1] } })).map((f) => f.id), ['backwards-time', 'uneven-time']);
});
test('uneven time steps', async () => {
  const f = await only({ tag: 'lineChart', cats: ['1990', '2000', '2010', '2011'], series: { People: [1, 5, 9, 12] } }, 'uneven-time');
  assert.match(f.text, /1990 to 2000 takes as much room as 2010 to 2011, but it is 10 times as long/);
  assert.deepEqual(await ids({ tag: 'lineChart', cats: ['Jan 2024', 'Feb 2024', 'Mar 2024', 'Apr 2024'], series: { People: [1, 5, 9, 12] } }), []);
  assert.deepEqual(await ids({ tag: 'lineChart', cats: [32874, 36526, 40179, 40544], catFmt: 'yyyy', catType: 'dateAx', series: { People: [1, 5, 9, 12] } }), []);
});
test('stacked lines', async () => {
  assert.match((await only({ tag: 'lineChart', grouping: 'stacked', series: { A: [50, 60, 70], B: [20, 30, 40] } }, 'stacked-lines')).text, /"B" in "C" is 40, but its point is drawn at 110/);
  assert.equal((await only({ tag: 'lineChart', grouping: 'percentStacked', series: { A: [50, 60, 70], B: [20, 30, 40] } }, 'stacked-lines')).fixable, false);
  assert.deepEqual(await ids({ tag: 'lineChart', grouping: 'stacked', series: { A: [50, 60, 70] } }), []);
});
test('logarithmic axes', async () => {
  const axis = '<c:logBase val="10"/><c:orientation val="minMax"/>', series = { Views: [20, 300, 9000] };
  assert.equal((await only({ series, axis }, 'log-scale')).level, 'crime');
  assert.equal((await only({ tag: 'lineChart', series, axis }, 'log-scale')).level, 'suspicious');
  assert.deepEqual(await ids({ tag: 'lineChart', series, axis, title: 'Views (log scale)' }), []);
});
test('3-D charts', async () => {
  assert.equal((await only({ tag: 'pie3DChart', series: { Share: [10, 20, 30] } }, 'three-d')).level, 'crime');
  assert.equal((await only({ tag: 'bar3DChart', series: { Sales: [10, 20, 30] } }, 'three-d')).level, 'suspicious');
  assert.match((await only({ tag: 'bar3DChart', series: { Sales: [10, 20, 30] }, tail: '<c:shape val="cone"/>' }, 'three-d')).title, /Cones/);
});
test('bubbles sized by width', async () => {
  assert.match((await only({ tag: 'bubbleChart', series: { Staff: [10, 20, 40] }, tail: '<c:sizeRepresents val="w"/>' }, 'bubble-width')).text, /4 times the smallest, but its bubble covers 16 times the area/);
  assert.deepEqual(await ids({ tag: 'bubbleChart', series: { Staff: [10, 20, 40] } }), []);
});
test('pies that do not make 100%', async () => {
  assert.equal((await only({ tag: 'pieChart', fmt: '0%', series: { Share: [0.52, 0.41, 0.35] } }, 'pie-total')).title, 'The slices add up to 128%');
  assert.equal((await only({ tag: 'pieChart', series: { 'Share (%)': [30, 20, 12] } }, 'pie-total')).title, 'The slices add up to 62%');
  assert.deepEqual(await ids({ tag: 'pieChart', fmt: '0%', series: { Share: [0.33, 0.33, 0.33] } }), []); // rounding
  assert.deepEqual(await ids({ tag: 'pieChart', series: { Visitors: [300, 200, 120] } }), []);
  const half = '<c:dPt><c:idx val="2"/><c:spPr><a:noFill/></c:spPr></c:dPt>';
  assert.deepEqual(await ids({ tag: 'doughnutChart', fmt: '0%', series: { Speed: [0.7, 0.3, 1] }, ser: { Speed: half } }), []); // a speedometer
});
test('a percent sign that is only text', async () => {
  assert.deepEqual(await ids({ tag: 'pieChart', fmt: '0"%"', series: { S: [45, 30, 25] } }), []);
  assert.match((await only({ tag: 'pieChart', fmt: '0"%"', series: { S: [50, 40, 40] } }, 'pie-total')).title, /130%/);
});
test('a total among the slices, and slices below zero', async () => {
  await only({ tag: 'pieChart', cats: ['North', 'South', 'West', 'Total'], series: { Sales: [10, 20, 30, 60] } }, 'total-slice');
  assert.deepEqual(await ids({ tag: 'pieChart', cats: ['North', 'South', 'West', 'East'], series: { Sales: [10, 20, 30, 60] } }), []);
  assert.match((await only({ tag: 'pieChart', series: { Profit: [10, -20, 30] } }, 'negative-slice')).text, /"B" is -20.*as if it were 20/);
});
test('two axes', async () => {
  const same = await only({ tag: 'lineChart', fmt: '0%', series: { A: [0.2, 0.5, 0.9], B: [0.02, 0.05, 0.09] }, second: ['B'] }, 'two-scales');
  assert.equal(same.level, 'crime'); assert.equal(same.fixable, true);
  assert.equal((await only({ tag: 'lineChart', series: { A: [2, 5, 9], B: [200, 500, 900] }, second: ['B'] }, 'two-scales')).level, 'suspicious');
  assert.deepEqual(await ids({ series: { Sales: [200, 500, 900], Growth: [0.1, 0.3, 0.2] }, fmts: { Growth: '0%' }, second: ['Growth'], secondTag: 'lineChart' }), []); // bars with a rate as a line
});
test('typed labels', async () => {
  const label = (t) => ({ Orders: `<c:dLbls><c:dLbl><c:idx val="2"/><c:tx><c:rich><a:p><a:r><a:t>${t}</a:t></a:r></a:p></c:rich></c:tx><c:showVal val="1"/></c:dLbl><c:showVal val="1"/></c:dLbls>` });
  const chart = (t, v = 1402) => ({ series: { Orders: [900, 1100, v] }, ser: label(t) });
  assert.match((await only(chart('1,920'), 'fake-label')).text, /typed by hand and says "1,920", but the value drawn is 1,402/);
  for (const t of ['1,402', '1.4K', '1 402', '$1,402', '1.402', 'Record year', 'Q4: 1920', '&lt;1920', '▲ 27%', '41%', '~1,400']) assert.deepEqual(await ids(chart(t)), [], t);
});
test('charts next to each other', async () => {
  const r = check(await pptx([[{ series: { North: [10, 20, 30] } }, { series: { South: [10, 40, 90] } }]]));
  assert.deepEqual(r.charts.map((c) => c.findings.map((f) => f.id)), [['uneven-neighbours'], []]);
  assert.equal(check(await pptx([[{ series: { North: [10, 20, 30] } }], [{ series: { South: [10, 40, 90] } }]])).status, 'clean');
});
test('checks can be ignored, and every id is documented', async () => {
  assert.deepEqual(await ids({ series: { Score: [91, 92, 96] } }, { ignore: ['cut-axis'] }), []);
  assert.equal(Object.keys(CHECKS).length, 22);
  for (const doc of ['README.md', 'docs/llms.txt']) { const text = readFileSync(new URL(`../${doc}`, import.meta.url), 'utf8'); assert.deepEqual(Object.keys(CHECKS).filter((id) => !text.includes(`\`${id}\``)), [], doc); assert.match(text, /22 checks/); }
});
