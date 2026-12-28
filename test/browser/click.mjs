// Clicks through the built page in a real browser with real files. Run: npx playwright install chromium && node test/browser/click.mjs
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { check } from '../../src/index.js';

const { chromium } = createRequire(process.env.PLAYWRIGHT_FROM ?? import.meta.url)('playwright');
const root = fileURLToPath(new URL('../../', import.meta.url)), PAGE = pathToFileURL(path.join(root, 'docs/index.html')).href, S = path.join(root, 'samples') + path.sep, T = process.env.KEEP ?? fs.mkdtempSync(path.join(os.tmpdir(), 'chartcrime-click-')) + path.sep;
const b = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME, args: ['--no-sandbox'] } : {}), errors = [], ok = (m) => console.log(`ok  ${m}`);
const open = async (url, o = {}) => {
  const p = await (await b.newContext({ viewport: { width: 1200, height: 800 }, acceptDownloads: true, ...o })).newPage();
  p.on('console', (m) => ['error', 'warning'].includes(m.type()) && errors.push(m.text())); p.on('pageerror', (e) => errors.push(e.message)); p.on('request', (r) => !/^(file|blob|data):/.test(r.url()) && errors.push(`REQUEST ${r.url()}`));
  await p.goto(url); return p;
};
const grab = async (p, sel, name) => { const [d] = await Promise.all([p.waitForEvent('download'), p.click(sel)]); await d.saveAs(T + name); return d.suggestedFilename(); };

let p = await open(PAGE);
await p.click('text=By the numbers'); assert.match(await p.textContent('#caption'), /whole bars/); ok('the example switches');
assert.equal(await grab(p, '#save-page', 'saved.html'), 'chartcrime.html');
p = await open(pathToFileURL(`${T}saved.html`).href); await p.context().setOffline(true);
assert.equal(await p.locator('.who').count(), 3);
await p.click('text=a sample deck'); await p.waitForSelector('.case'); assert.match(await p.textContent('.verdict h1'), /Guilty: 4 of 5 charts/); assert.equal(await p.locator('.case').count(), 4); ok('the saved page works offline');
assert.equal(await grab(p, '#fix', 'deck.pptx'), 'quarterly-review-honest.pptx');
assert.equal(check(new Uint8Array(fs.readFileSync(`${T}deck.pptx`))).stats.crimes, 3); assert.match(await p.textContent('#said'), /2 problems fixed. 3 need you/); ok('the honest copy is honest');
await grab(p, '#report', 'report.html'); assert.match(fs.readFileSync(`${T}report.html`, 'utf8'), /4 of 5 charts mislead/); ok('the report is saved');
assert.match(await grab(p, '.case .link >> nth=0', 'mugshot.png'), /quarterly-review-slide-1\.png/); assert.ok(fs.statSync(`${T}mugshot.png`).size > 30000); ok('a mugshot is saved');
fs.writeFileSync(`${T}notes.txt`, 'hello'); fs.writeFileSync(`${T}old.ppt`, Buffer.from('d0cf11e0a1b11ae1', 'hex'));
await p.setInputFiles('#pick', [`${S}sales-dashboard.xlsx`, `${S}service-report.docx`, `${T}notes.txt`, `${T}old.ppt`]); await p.waitForSelector('.tabs button >> nth=3');
await p.click('.tabs button:has-text("old.ppt")'); assert.match(await p.textContent('.verdict'), /could not be checked[\s\S]*old Office file/); await p.click('.tabs button:has-text("service")'); assert.equal(await p.locator('.case').count(), 2); ok('several files, and files that cannot be read');
await p.click('.logo'); assert.ok(await p.isVisible('#hero')); ok('back to the start');
for (const [w, h] of [[320, 640], [390, 844], [768, 1024], [1440, 900]]) { p = await open(PAGE, { viewport: { width: w, height: h } }); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); await p.click('text=a dashboard'); await p.waitForSelector('.case'); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `sideways scroll at ${w}`); }
ok('no sideways scrolling from 320 to 1440 pixels');
// Hostile files, and a second drop while the first is still being checked
const { pptx, chartXml } = await import('../helpers.js'), evil = '"><img src=x onerror=pwn()></text><script>pwn()</script>';
fs.writeFileSync(`${T}evil.pptx`, await pptx([[{ cats: [evil, 'B', 'C'], series: { [evil]: [91, 92, 96], x: [90, 91, 95] }, title: evil }]]));
fs.writeFileSync(`${T}odd.pptx`, await pptx([[{ series: { S: [10, 20, 30] } }, chartXml({ series: { S: [1, 2, 3] } }).replace(/<c:v>\d+<\/c:v>/g, '')]], { book: null }));
p = await open(PAGE); await p.evaluate(() => { window.pwned = 0; window.pwn = () => { window.pwned++; }; });
await p.setInputFiles('#pick', `${T}evil.pptx`); await p.waitForSelector('.case'); assert.equal(await p.locator('#cases img, #cases script').count(), 0); assert.equal(await p.evaluate(() => window.pwned), 0); await grab(p, '.case .link >> nth=0', 'evil.png'); ok('a hostile file stays text');
await p.setInputFiles('#pick', `${T}odd.pptx`); await p.waitForSelector('text=Not everything could be checked'); ok('an unreadable chart is not called fine');
await p.evaluate(() => { const f = (n) => ({ name: n, sample: b64(SAMPLES.find((s) => s.name.startsWith(n)).data) }); take([f('quarterly'), f('sales')]); take([f('service')]); }); await p.waitForSelector('.case'); await p.waitForTimeout(600); assert.deepEqual(await p.evaluate(() => files.map((f) => f.file)), ['service']); ok('a second drop replaces the first');
p = await open('about:blank'); await p.addInitScript(() => { window.Worker = class { constructor() { setTimeout(() => this.onerror(new Event('error')), 20); } postMessage() {} terminate() {} }; });
await p.goto(PAGE); await p.click('text=a sample deck'); await p.waitForSelector('.case'); assert.match(await p.textContent('.verdict h1'), /4 of 5/); await grab(p, '#fix', 'plain.pptx'); ok('it works without a background worker');
assert.match(await p.getAttribute('meta[http-equiv]', 'content'), /default-src 'none'.*img-src data: blob:;.*connect-src 'none'/); 
assert.deepEqual(errors, []); ok('no errors and no requests');
await b.close();
