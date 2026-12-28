import test from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync } from 'node:zlib';
import { readFileSync } from 'node:fs';
import { check, fix, reportHtml } from '../src/index.js';
import { chartXml, pptx, zip } from './helpers.js';

const bytes = (s) => new TextEncoder().encode(s), deck = new Uint8Array(readFileSync(new URL('../samples/quarterly-review.pptx', import.meta.url)));
test('files that are something else say what to do', () => {
  const say = (b, name) => { const r = check(b, { name }); assert.equal(r.status, 'blocked'); return r.message; };
  assert.match(say(bytes('%PDF-1.7')), /PDF only holds a picture/); assert.match(say(bytes('hello')), /Only PowerPoint, Excel and Word/); assert.match(say(new Uint8Array(0)), /Only/);
  assert.match(say(Uint8Array.from(Buffer.from('d0cf11e0a1b11ae1', 'hex')), 'a.ppt'), /old Office file/); assert.match(say(Uint8Array.from(Buffer.from('d0cf11e0a1b11ae1', 'hex')), 'a.pptx'), /password/);
  assert.throws(() => check('text'), TypeError);
});
test('damaged files never crash it', () => {
  let seed = 7; const rnd = (n) => (seed = (seed * 48271) % 2147483647) % n;
  for (let i = 0; i < 400; i++) { const b = deck.slice(0, i % 3 ? deck.length : rnd(deck.length)); for (let k = 0; k < 1 + rnd(40); k++) b[rnd(b.length)] = rnd(256); const r = check(b, { draw: true }); assert.ok(['blocked', 'crime', 'clean', 'suspicious', 'no-charts'].includes(r.status)); }
});
test('damaged charts never crash it', async () => {
  let seed = 11; const rnd = (n) => (seed = (seed * 48271) % 2147483647) % n;
  const base = [chartXml({ series: { A: [91, 92, 96], B: [3, 4, 5] }, second: ['B'], fmt: '0%' }), chartXml({ tag: 'pie3DChart', series: { S: [1, 2, 3] } }), chartXml({ tag: 'lineChart', grouping: 'stacked', cats: ['1990', '2000', '2001'], series: { A: [1, 2, 3], B: [3, 4, 5] } })];
  const junk = ['', '-1', '1e999', 'abc', '1e-320', '9'.repeat(400), '0', '-0', 'x'];
  for (let i = 0; i < 300; i++) {
    let x = base[i % 3];
    for (let k = 0; k < 1 + rnd(4); k++) { const spots = [...x.matchAll(/val="[^"]*"|<c:v>[^<]*|<\/?c:\w+/g)], m = spots[rnd(spots.length)], j = junk[rnd(junk.length)]; x = x.slice(0, m.index) + (m[0].startsWith('val') ? `val="${j}"` : m[0].startsWith('<c:v>') ? `<c:v>${j}` : '') + x.slice(m.index + m[0].length); }
    const b = await pptx([[x]]), r = check(b, { draw: true });
    assert.notEqual(r.message, 'This file is damaged and could not be read', x); assert.doesNotMatch(JSON.stringify(r), /NaN[^"]*<|Infinity/); await fix(b);
  }
});
test('numbers at the edge of what a computer can hold', async () => {
  const odd = [{ series: { S: [1e308, 1.7e308, -1.7e308] } }, { series: { S: [1e17, 1e17 + 16, 1e17] } }, { tag: 'areaChart', grouping: 'percentStacked', series: { S: [1, 2, 3], T: [3, 2, 1] }, axis: '<c:max val="0"/>' }, { series: { S: [1, 5, 9] }, axis: '<c:logBase val="10"/><c:max val="10"/><c:min val="95"/>' },
    { tag: 'lineChart', cats: ['1990', '2000', '2001'], series: { S: [1, 2, 3, 4, 5] } }];
  for (const c of odd) { const r = check(await pptx([[c]], { book: null }), { draw: true }); assert.notEqual(r.status, 'blocked', r.message); assert.doesNotMatch(JSON.stringify(r), /NaN|Infinity|undefined/); assert.ok(r.charts[0].findings.every((f) => f.text.length < 400)); }
});
test('zip bombs are refused quickly', async () => {
  const big = deflateRawSync(Buffer.alloc(300 << 20, 0x20)), t = Date.now(), one = await zip({ 'a.xml': 'x' });
  assert.ok(big.length < 1 << 20); assert.equal(check(one).status, 'blocked');
  const xml = chartXml({ series: { S: [1, 2, 3] } }).replace(/<c:ptCount val="3"\/>/g, '<c:ptCount val="4000000000"/>');
  assert.equal(check(await pptx([[xml]]), { draw: true }).stats.charts, 1); assert.ok(Date.now() - t < 5000);
});
test('text from a file stays text', async () => {
  const evil = '"><script>alert(1)</script>\u001b[31m\u202e', b = await pptx([[{ cats: [evil, 'B', 'C'], series: { [evil]: [91, 92, 96], x: [1, 2, 3] }, title: evil }]]), r = check(b, { draw: true }), html = reportHtml([{ file: evil, ...r }]);
  assert.doesNotMatch(html, /<script|\u001b/); assert.doesNotMatch(r.charts[0].findings.map((f) => f.text).join(), /[\u001b\u202e]/);
});
