// A single HTML page with every chart next to its honest version. No scripts, no links out, safe to email.
import { escapeHtml as esc } from './words.js';

const many = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const NAME = { crime: 'Crime', suspicious: 'Suspicious', tip: 'Tip' };
const CSS = `:root{color-scheme:light dark;--ink:#1c2b27;--paper:#fff;--wall:#e9efeb;--line:#c3d0c9;--green:#2f5d50;--orange:#b84604}
@media(prefers-color-scheme:dark){:root{--ink:#e9efeb;--paper:#1f2e2a;--wall:#17231f;--line:#3d524b;--green:#8fc4b2;--orange:#ff9a5c}}
*{box-sizing:border-box}body{margin:0;background:var(--wall);color:var(--ink);font:16px/1.5 system-ui,sans-serif}main{max-width:1060px;margin:0 auto;padding:40px 20px 64px}
h1{font-size:32px;line-height:1.15;margin:0 0 8px}h2{font-size:24px;margin:56px 0 4px;overflow-wrap:anywhere}h3{font-size:18px;margin:0}p{margin:6px 0;max-width:72ch}
section{background:var(--paper);padding:24px;margin-top:16px;border-radius:4px}.pair{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:24px;margin:16px 0}figure{margin:0}figcaption{font-weight:600;margin-bottom:6px}
svg{display:block;width:100%;height:auto}.crime b{color:var(--orange)}.soft{opacity:.75}ul{padding-left:20px}@media print{body{background:#fff}section{break-inside:avoid;padding:0}}`;

export function reportHtml(files) {
  const total = files.reduce((a, f) => a + f.stats.charts, 0), bad = files.reduce((a, f) => a + f.charts.filter((c) => c.status === 'crime').length, 0);
  const chart = (c) => `<section><h3>${esc(c.title || `Untitled ${c.kind}`)}</h3><p class="soft">${esc(c.where)}, ${esc(c.kind)}</p>${c.before ? `<div class="pair"><figure><figcaption>As drawn in the file</figcaption>${c.before}</figure>${c.after ? `<figure><figcaption>Drawn to match the numbers</figcaption>${c.after}</figure>` : ''}</div>` : ''}${c.findings.map((f) => `<p class="${f.level}"><b>${NAME[f.level]}: ${esc(f.title)}.</b> ${esc(f.text)} <span class="soft">${esc(f.fix)}</span></p>`).join('')}</section>`;
  const body = files.map((f) => {
    const hit = f.charts.filter((c) => c.findings.length), clean = f.charts.length - hit.length;
    return `<h2>${esc(f.file)}</h2>${f.status === 'blocked' ? `<p>Not checked. ${esc(f.message)}</p>` : f.status === 'incomplete' && !f.charts.length ? '' : f.status === 'no-charts' ? '<p>No charts in this file.</p>' : `<p>${many(f.stats.crimes, 'crime')}, ${f.stats.suspicious} suspicious, ${many(f.charts.length, 'chart')} checked.</p>`}${hit.map(chart).join('')}${clean && hit.length ? `<p>${clean === 1 ? 'One other chart is' : `The other ${clean} charts are`} fine.</p>` : clean ? `<p>Nothing misleading found${f.status === 'incomplete' ? ' in the charts that could be checked' : ''}.</p>` : ''}${f.notes.map((n) => `<p class="soft">${esc(n)}</p>`).join('')}`;
  }).join('');
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'"><title>Chart check</title><style>${CSS}</style><main><h1>${total ? (bad ? `${bad} of ${many(total, 'chart')} ${bad === 1 ? 'misleads' : 'mislead'}` : `${many(total, 'chart')} checked, nothing misleading found`) : 'No charts were checked'}</h1><p>Measured by chartcrime. The numbers are taken from the files as they are and were not checked against any other source.</p>${body}</main></html>\n`;
}
