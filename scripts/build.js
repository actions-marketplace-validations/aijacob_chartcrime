// Bundles everything into one HTML file that works offline: docs/index.html
import { build } from 'esbuild';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { check, CHECKS } from '../src/index.js';
import { FIXABLE } from '../src/rules.js';

const root = new URL('..', import.meta.url), rd = (p, enc) => readFileSync(new URL(p, root), enc), text = (p) => rd(p, 'utf8').replace(/\r\n/g, '\n'), put = (p, s) => writeFileSync(new URL(p, root), s);
const { outputFiles } = await build({ entryPoints: [fileURLToPath(new URL('src/browser.js', root))], bundle: true, minify: true, format: 'iife', globalName: 'Chartcrime', target: 'es2022', write: false, charset: 'ascii' });
const safe = (s) => s.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--'), esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const engine = safe(outputFiles[0].text.trim()), b64 = (p) => rd(p).toString('base64');
const samples = [['quarterly-review.pptx', 'a sample deck'], ['sales-dashboard.xlsx', 'a dashboard'], ['service-report.docx', 'a report']].map(([name, title]) => ({ name, title, data: b64(`samples/${name}`) }));
const app = safe(`const SAMPLES=${JSON.stringify(samples)};\n${text('web/app.js')}`);
const css = text('web/style.css').replace('/*FONTS*/', `@font-face{font-family:Overpass;src:url(data:font/woff2;base64,${b64('web/fonts/overpass.woff2')}) format("woff2");font-weight:100 900;font-display:swap}`);

// The examples on the page are drawn by the checker itself, from the sample files.
const charts = new Map(samples.flatMap((s) => check(new Uint8Array(rd(`samples/${s.name}`)), { draw: true }).charts.map((c) => [c.title, c])));
const EXAMPLES = [
  ['How customers found us', 'Slices that add up to 128%', 'People could tick more than one box, so 52% is drawn as 41% of the circle. The tilt then makes the front slices look bigger than the back ones.'],
  ['Visitors are going through the roof', 'Ten years in the space of one', 'The years are evenly spaced, although some steps are ten times as long as others.'],
  ['Revenue by region', 'A pie that includes its own total', 'The total row slipped into the chart range, so every real slice is half its size.'],
  ['Orders and returns', 'Lines stacked on top of each other', 'There were 80 returns in June. The line says 1,200, because orders are added underneath.'],
  ['Complaints', 'An axis that runs upside down', 'The bars hang from the ceiling, so falling complaints look like growth.'],
  ['Website orders by quarter', 'A label somebody typed', 'The last bar says 1,920. The number behind it is 1,402.'],
];
const pairs = `<div class="pairs">${EXAMPLES.map(([k, t, p]) => { const c = charts.get(k); if (!c?.after) throw new Error(`No picture for ${k}`); return `<article><div><h3>${t}</h3><p>${p}</p></div><div class="pair"><figure><figcaption class="bad">As it is drawn</figcaption>${c.before}</figure><figure><figcaption>By the numbers</figcaption>${c.after}</figure></div></article>`; }).join('')}</div>`;
const faq = JSON.parse(text('web/faq.json')), site = 'https://aijacob.github.io/chartcrime/', version = JSON.parse(text('package.json')).version;
const about = 'A free, open source checker for misleading charts and graphs. It reads the charts in PowerPoint, Excel and Word files, compares how they are drawn with their own numbers, shows what is exaggerated (truncated axes, 3-D pies, slices over 100%, wrong labels) and saves an honest copy. No AI, no upload.';
const ld = JSON.stringify([{ '@context': 'https://schema.org', '@type': 'SoftwareApplication', name: 'chartcrime', applicationCategory: 'BusinessApplication', operatingSystem: 'Any', softwareVersion: version, description: about, featureList: Object.values(CHECKS), url: site, image: `${site}social.png`, sameAs: ['https://github.com/aijacob/chartcrime', 'https://www.npmjs.com/package/chartcrime'], license: 'https://www.apache.org/licenses/LICENSE-2.0', offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' }, author: { '@type': 'Person', name: 'Athul Iyju Jacob', url: 'https://athuliyjujacob.com' } }, { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: faq.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) }]).replace(/</g, '\\u003c');

const hash = (s) => `'sha256-${createHash('sha256').update(s).digest('base64')}'`;
// The browser itself blocks every connection: connect-src is 'none', and only these exact scripts may run.
const csp = `default-src 'none'; script-src ${hash(engine)} ${hash(app)}; worker-src blob:; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; connect-src 'none'; form-action 'none'; base-uri 'none'; object-src 'none'; frame-src 'none'`;
let html = text('web/index.html');
for (const [tag, value] of Object.entries({
  LOGO: text('assets/logo.svg').trim().replace('role="img" aria-label="chartcrime"', 'aria-hidden="true"'), ICON: `data:image/svg+xml,${encodeURIComponent(text('assets/mark.svg').trim())}`, CSP: `<meta http-equiv="Content-Security-Policy" content="${csp}">`,
  JSONLD: `<script type="application/ld+json">${ld}</script>`, STYLE: `<style>${css}</style>`, LINEUP: pairs, FAQ: faq.map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join('\n      '),
  SCRIPTS: `<script id="engine">${engine}</script>\n<script>${app}</script>`,
})) html = html.replace(`<!--${tag}-->`, () => value);
if (/<!--[A-Z]+-->/.test(html.replace(/<script[\s\S]*?<\/script>/g, ''))) throw new Error('A placeholder was not filled');
mkdirSync(new URL('docs', root), { recursive: true });
put('docs/index.html', html);
put('docs/.nojekyll', '');
put('docs/sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${site}</loc></url></urlset>\n`);
put('docs/llms.txt', `# chartcrime\n\n> ${about}\n\n## Links\n\n- [Web app](${site}): drop in a file and see every misleading chart next to its honest version\n- [Source and documentation](https://github.com/aijacob/chartcrime): command line tool, GitHub Action, pre-commit hook and agent skill\n\n## What it finds\n\n${Object.keys(CHECKS).length} checks, ${FIXABLE.size} of them with a repair that never changes a number:\n\n${Object.entries(CHECKS).map(([id, t]) => `- \`${id}\`: ${t}${FIXABLE.has(id) ? ' (repaired)' : ''}`).join('\n')}\n\n## Questions it answers\n\n${faq.map(([q, a]) => `- ${q} ${a}`).join('\n')}\n\n## Limits\n\nIt compares a chart with its own numbers. It cannot tell whether the numbers are true, and it cannot read pictures of charts.\n\nMade by Athul Iyju Jacob (https://athuliyjujacob.com). Apache 2.0 licence.\n`);
console.log(`docs/index.html ${(html.length / 1024).toFixed(0)} KB (engine ${(engine.length / 1024).toFixed(0)} KB)`);
