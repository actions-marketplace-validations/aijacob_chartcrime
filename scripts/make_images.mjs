// Pictures for the README, the web page and the social preview, taken from the real page. Needs playwright and ffmpeg.
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { check } from '../src/index.js';
import { pptx } from '../test/helpers.js';

const { chromium } = createRequire(process.env.PLAYWRIGHT_FROM ?? import.meta.url)('playwright');
const root = fileURLToPath(new URL('..', import.meta.url)), page = pathToFileURL(join(root, 'docs/index.html')).href, out = (p) => join(root, p);
const b = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME, args: ['--no-sandbox'] } : {});
const open = async (width, height, scale = 1) => { const p = await (await b.newContext({ viewport: { width, height }, deviceScaleFactor: scale, colorScheme: 'light', bypassCSP: true })).newPage(); await p.goto(page); await p.evaluate(() => document.fonts.ready); return p; };

// 1. The line-up, drawn and real, as a short loop
{
  const dir = mkdtempSync(join(tmpdir(), 'lineup-')), p = await open(1000, 650);
  await p.addStyleTag({ content: `nav,.ask,.floor>*,main,footer{display:none!important}.wall{height:560px;padding:0 60px!important}.hero{display:block!important;height:100%}.lineup{height:100%;padding-top:34px!important}.floor{height:90px;display:block!important}.stage{margin:0 90px 0 40px!important}.who{width:88px!important;transition:none!important}.marks{right:-90px!important}.switch{font-size:20px}.switch button{font-size:20px!important;padding:11px 18px 8px!important}#caption{font-size:23px;max-width:none!important;min-height:2.6em!important;line-height:1.3}.board{font-size:24px!important;top:calc(100% + 11px)!important}.board small{font-size:17px!important}.marks{font-size:20px!important}` });
  const from = await p.evaluate(() => [...document.querySelectorAll('.who')].map((w) => parseFloat(w.style.getPropertyValue('--h'))));
  await p.click('.switch button:last-child'); const to = await p.evaluate(() => [...document.querySelectorAll('.who')].map((w) => parseFloat(w.style.getPropertyValue('--h'))));
  let n = 0; const list = [], shot = async (secs) => { const f = join(dir, `${String(n++).padStart(3, '0')}.png`); await p.screenshot({ path: f }); list.push(`file '${f}'\nduration ${secs}`); };
  const ease = (t) => { const c = 1.4, u = t - 1; return 1 + (c + 1) * u ** 3 + c * u ** 2; };
  for (const [button, a, z] of [['first', to, from], ['last', from, to]]) {
    await p.click(`.switch button:${button}-child`);
    for (let i = 1; i <= 12; i++) { await p.evaluate((h) => document.querySelectorAll('.who').forEach((w, k) => w.style.setProperty('--h', `${h[k]}%`)), a.map((v, k) => v + (z[k] - v) * ease(i / 12))); await shot(i < 12 ? 0.05 : 2.6); }
  }
  const { writeFileSync } = await import('node:fs'); writeFileSync(join(dir, 'list.txt'), `${list.join('\n')}\n`);
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', join(dir, 'list.txt'), '-vf', 'split[a][b];[a]palettegen=max_colors=64[p];[b][p]paletteuse=dither=none', '-loop', '0', out('assets/demo.gif')]);
}
// 2. Six examples side by side
{
  const p = await open(1180, 900, 2);
  await p.addStyleTag({ content: '.wall,.floor,footer,#about section:not(:has(.pairs)),#about h2,.pairs+p{display:none!important}main{padding:0 34px!important}#about section{padding:0!important}.pairs{margin:0!important;padding:0 24px 8px;display:grid;grid-template-columns:1fr 1fr;gap:0 56px}.pairs article{grid-template-columns:1fr!important;gap:14px!important;align-content:start}.pairs article:nth-child(-n+2){border:0!important}.pairs article p{font-size:16px;margin-top:4px!important}.pair{gap:14px!important}.pair svg{font-size:14px}' });
  await p.locator('.pairs').screenshot({ path: out('assets/catches.png') });
}
// 3. The results page
{ const p = await open(1200, 1010, 1.5); await p.click('text=a sample deck'); await p.waitForSelector('.case'); await p.screenshot({ path: out('assets/results.png') }); }
// 4. The social preview
{
  const p = await open(1280, 640), logo = readFileSync(out('assets/logo.svg'), 'utf8');
  await p.evaluate((logo) => {
    document.querySelector('nav').remove();
    document.querySelector('.ask').innerHTML = `<div class="brand">${logo}</div><h1>Is your chart lying?</h1><p>Finds misleading charts in PowerPoint, Excel and Word. Then fixes them.</p>`;
    document.querySelector('.stage').insertAdjacentHTML('beforeend', '<div class="tell"><b>5.5% more.</b><br>Drawn 6 times as tall.</div>');
    document.querySelector('.floor').innerHTML = '<p><b>github.com/aijacob/chartcrime</b></p>';
  }, logo);
  await p.addStyleTag({ content: 'main,footer,figcaption{display:none!important}.wall{height:548px;padding:0 64px!important;background-size:620px 100%;background-repeat:no-repeat;background-position:right top}.hero{height:100%;grid-template-columns:1.1fr 1fr!important;gap:28px!important}.ask{padding:0 0 40px!important;gap:26px!important}.ask>*{background:none!important;box-shadow:none!important}.brand svg{height:78px;display:block}.ask h1{font-size:104px!important}.ask p{font-size:29px;line-height:1.35;max-width:18em}.stage{margin-right:70px!important}.who{width:92px!important}.marks{font-size:22px!important;right:-72px!important;width:64px!important}.board{font-size:26px!important;top:calc(100% + 13px)!important}.board small{font-size:17px!important}.floor{height:92px;padding:0 64px!important;display:flex}.floor p{font-size:25px}.tell{position:absolute;left:-14px;top:92px;background:#1c2b27;color:#fff;font-size:27px;line-height:1.25;padding:18px 22px 13px;border-radius:4px;white-space:nowrap}.tell b{color:#ff7a2e;font-weight:900;font-size:34px}.tell::after{content:"";position:absolute;left:100%;top:50%;border:13px solid transparent;border-left-color:#1c2b27;transform:translateY(-50%)}' });
  await p.waitForTimeout(900); await p.screenshot({ path: out('docs/social.png') });
}
// 5. A real chart: slide 5 of a NOAA budget deck from 2008 (public domain, Govdocs1 file 495946.pptx), with shorter labels
{
  const deck = { cats: ['2005', '2006', '2007', 'Ask 08', '2008', 'Ask 09', 'House', 'Senate'], fmt: '"$"#,##0', title: 'Workforce Management budget', series: { Budget: [15694.4, 14646.9, 14646.9, 15326.9, 14991.9, 15586, 15600, 15600] } };
  const [c] = check(await pptx([[deck]]), { draw: true }).charts, p = await open(1180, 400, 2);
  await p.evaluate(([before, after]) => { document.querySelector('#about').innerHTML = `<div class="pair"><figure><figcaption class="bad">As it is drawn: 2005 is 5.2 times as tall as 2006</figcaption>${before}</figure><figure><figcaption>By the numbers: 2005 is 7.2% more than 2006</figcaption>${after}</figure></div>`; }, [c.before, c.after]);
  await p.addStyleTag({ content: '.wall,.floor,footer{display:none!important}main{padding:0!important}.pair{padding:22px 24px 14px;gap:56px!important}.pair figcaption{font-size:19px!important;margin-bottom:14px!important}' });
  await p.locator('.pair').screenshot({ path: out('assets/budget.png') });
}
await b.close();
