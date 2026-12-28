'use strict';
const PAGE = `<!doctype html>\n${document.documentElement.outerHTML}`; // before anything below changes it
const $ = (s, r = document) => r.querySelector(s), el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids.filter((k) => k !== null && k !== undefined && k !== false)); return n; };
const many = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`, files = [];
let now = 0;

/* The checks run in a worker, so a large deck does not freeze the page. */
let worker = null, jobs = new Map(), count = 0, usable = true, answered = false;
const CODE = `${$('#engine').textContent};onmessage=async({data:{id,job,bytes,options}})=>{try{const r=await Chartcrime[job](bytes,options);postMessage({id,r})}catch(e){postMessage({id,error:e.message})}}`;
function start() {
  if (worker || !usable) return worker;
  try {
    worker = new Worker(URL.createObjectURL(new Blob([CODE], { type: 'text/javascript' })));
    worker.onmessage = ({ data }) => { answered = true; const j = jobs.get(data.id); jobs.delete(data.id); if (!j) return; data.error ? j.no(new Error(data.error)) : j.ok(data.r); };
    worker.onerror = () => { usable = answered; stop(); }; // it never started, so do the work here instead
  } catch { usable = false; worker = null; }
  return worker;
}
/** Drops whatever is still running, so one slow file never holds up the next. */
function stop() { worker?.terminate(); worker = null; for (const j of jobs.values()) j.no(new Error('stopped')); jobs.clear(); }
const run = async (job, bytes, options) => {
  if (!start()) return Chartcrime[job](bytes, options);
  try { return await new Promise((ok, no) => { const id = ++count; jobs.set(id, { ok, no }); worker.postMessage({ id, job, bytes, options }); }); } catch (e) { if (usable) throw e; return Chartcrime[job](bytes, options); }
};
const save = (data, name, type) => { const a = el('a', { href: URL.createObjectURL(new Blob([data], { type })), download: name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1e4); };

/* The example in the hero */
const LINE = [['Harbour Co', 91], ['Bluewater', 92], ['Old Port', 96]], VIEWS = {
  drawn: { from: 90, to: 97, marks: [90, 92, 94, 96], text: 'Old Port looks six times as good as Harbour Co. Nobody chose that. PowerPoint started the axis at 90% by itself.' },
  real: { from: 0, to: 112, marks: [0, 20, 40, 60, 80, 100], text: 'Same numbers, whole bars. Old Port is ahead by 5 points out of 100.' },
};
const stage = $('.stage'), marks = el('div', { className: 'marks' });
for (const [name, v] of LINE) { const w = el('div', { className: `who${v === 96 ? ' guilty' : ''}` }, el('div', { className: 'board' }, el('small', { textContent: name }), `${v}%`)); stage.append(w); }
stage.append(marks);
const look = (view) => {
  const o = VIEWS[view], at = (v) => `${((v - o.from) / (o.to - o.from)) * 78}%`;
  $('#lineup').dataset.view = view; $('#caption').textContent = o.text;
  [...stage.querySelectorAll('.who')].forEach((w, i) => w.style.setProperty('--h', at(LINE[i][1])));
  marks.replaceChildren(...o.marks.map((m) => { const s = el('span', { textContent: `${m}%` }); s.style.bottom = at(m); return s; }));
  for (const b of document.querySelectorAll('.switch button')) b.setAttribute('aria-pressed', b.dataset.view === view);
};
$('.switch').addEventListener('click', (e) => { const v = e.target.dataset?.view; if (v) look(v); });
look('drawn');

/* Files in */
let turn = 0;
const base = (n) => n.replace(/\.[^.]+$/, ''), ext = (n) => /\.[^.]+$/.exec(n)?.[0] ?? '';
async function take(list) {
  const picked = [...list];
  if (!picked.length) return;
  const mine = ++turn; // a second drop replaces the first, even while that is still being checked
  stop(); files.length = 0;
  document.body.setAttribute('aria-busy', 'true');
  $('#hero').hidden = true; $('#samples').hidden = true; $('#about').hidden = true; $('#cases').hidden = false; $('#cases').replaceChildren(); $('#verdict').hidden = false;
  $('#verdict').replaceChildren(el('h1', { textContent: 'Measuring the charts' }));
  scrollTo(0, 0);
  for (const f of picked) {
    let bytes = null, r;
    try { bytes = f.sample ?? new Uint8Array(await f.arrayBuffer()); r = await run('check', bytes, { name: f.name, draw: true }); } catch { r = { status: 'blocked', message: 'This file could not be opened', charts: [], notes: [], stats: { charts: 0, unreadable: 0, unsupported: 0, crimes: 0, suspicious: 0, tips: 0 } }; }
    if (mine !== turn) return;
    files.push({ file: f.name, bytes, ...r });
  }
  document.body.removeAttribute('aria-busy');
  now = Math.max(0, files.findIndex((f) => f.status === 'crime'));
  show(true);
}
const WORD = { crime: 'Crime', suspicious: 'Suspicious', tip: 'Tip' };
const svg = (s) => { const t = el('template', { innerHTML: s }); return t.content.firstElementChild; };
const figure = (s, text, bad) => el('figure', {}, el('figcaption', { textContent: text, className: bad ? 'bad' : '' }), svg(s));

function headline(f) {
  const bad = f.charts.filter((c) => c.status === 'crime').length, n = f.charts.length;
  if (f.status === 'blocked') return ['This file could not be checked', `${f.message}.`.replace('..', '.')];
  if (f.status === 'no-charts') return ['No charts in here', 'chartcrime looks at real charts made in PowerPoint, Excel or Word. A chart that was pasted as a picture cannot be measured.'];
  if (bad) return [n === 1 ? 'Guilty' : `Guilty: ${bad} of ${n} charts`, n > 1 && bad === 1 ? 'One chart gives a different picture than its numbers.' : bad === 1 ? 'It gives a different picture than its numbers.' : 'They give a different picture than their numbers.'];
  if (f.status === 'suspicious') return ['Looks suspicious', 'Nothing here is provably wrong, but a reader could easily get the wrong idea.'];
  if (f.status === 'incomplete') return ['Not everything could be checked', n ? `Nothing misleading in ${n === 1 ? 'the one chart' : `the ${n} charts`} that could be.` : 'So this says nothing about the charts in it.'];
  return ['Not guilty', `${n === 1 ? 'The chart matches its' : `All ${n} charts match their`} own numbers. Whether the numbers are true is not something this can check.`];
}
function show(focus) {
  const f = files[now], [h, p] = headline(f), can = f.charts.flatMap((c) => c.findings).filter((x) => x.fixable).length, title = el('h1', { textContent: h, tabIndex: -1 });
  const acts = el('div', { className: 'acts' });
  if (can) { const b = el('button', { type: 'button', className: 'button', id: 'fix', textContent: 'Save an honest copy' }); b.onclick = () => repair(f, b); acts.append(b); }
  if (f.charts.some((c) => c.findings.length)) { const b = el('button', { type: 'button', className: `button${can ? ' plain' : ''}`, id: 'report', textContent: 'Save the report' }); b.onclick = () => save(Chartcrime.reportHtml(files), 'chart-check.html', 'text/html'); acts.append(b); }
  acts.append(el('label', { className: 'button plain', htmlFor: 'pick', textContent: 'Check another file' }));
  $('#verdict').replaceChildren(...[files.length > 1 && el('div', { className: 'tabs' }, ...files.map((x, i) => { const b = el('button', { type: 'button', textContent: x.file }); b.setAttribute('aria-pressed', i === now); b.onclick = () => { now = i; show(); }; return b; })), title, el('p', {}, files.length > 1 ? '' : el('strong', { textContent: `${f.file}: ` }), p), ...f.notes.map((n) => el('p', { className: 'small', textContent: n })), acts, el('p', { className: 'small', id: 'said' })].filter(Boolean));
  const hit = f.charts.filter((c) => c.findings.length), free = f.charts.filter((c) => !c.findings.length);
  $('#cases').replaceChildren(...hit.map((c) => card(f, c)), ...(free.length && hit.length ? [el('div', { className: 'free' }, el('h2', { textContent: free.length === 1 ? 'Free to go' : `${free.length} are free to go` }), el('ul', {}, ...free.map((c) => el('li', { textContent: `${c.title || `Untitled ${c.kind}`}, ${c.where}` }))))] : []));
  if (focus) title.focus({ preventScroll: true });
}
function card(f, c) {
  const name = c.title || `Untitled ${c.kind}`, a = el('article', { className: 'case' }, el('header', {}, el('h2', { textContent: name }), el('p', { className: 'small', textContent: `${c.where}, ${c.kind}` })));
  if (c.before) a.append(el('div', { className: 'pair' }, figure(c.before, c.after ? 'As it is drawn' : 'The chart', !!c.after), c.after ? figure(c.after, 'By the numbers') : null));
  for (const x of c.findings) a.append(el('div', { className: `finding ${x.level}` }, el('b', { textContent: WORD[x.level] }), el('div', {}, el('h3', { textContent: x.title }), el('p', { textContent: x.text }), el('p', { className: 'small', textContent: x.fixable ? `${x.fix} The honest copy does this for you.` : x.fix }))));
  if (c.after && c.findings[0].level !== 'tip') { const b = el('button', { type: 'button', className: 'link', textContent: 'Save this mugshot as a picture' }); b.onclick = () => mugshot(c, name, `${base(f.file)}-${c.where}`.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').toLowerCase()); a.append(el('p', {}, b)); }
  return a;
}
async function repair(f, b) {
  b.disabled = true;
  try {
    const r = await run('fix', f.bytes, { name: f.file }), left = r.left.filter((x) => x.level !== 'tip').length;
    save(r.bytes, `${base(f.file)}-honest${ext(f.file)}`, 'application/octet-stream');
    $('#said').textContent = `Saved with ${many(r.fixed.length, 'problem')} fixed.${left ? ` ${left === 1 ? 'One needs' : `${left} need`} you, because the data or the wording has to change.` : ''} Your original is untouched.${r.signed ? ' The digital signature no longer matches the copy.' : ''}`;
  } catch { $('#said').textContent = 'The copy could not be made. The original is untouched.'; }
  b.disabled = false;
}

/* A square picture for sharing: the chart against the height lines, with a booking board. */
async function mugshot(c, name, file) {
  const font = /url\((data:font\/woff2[^)]+)\)/.exec($('style').textContent)?.[1], x = c.findings.find((q) => q.level === c.status) ?? c.findings[0];
  const esc = (s) => s.replace(/[&<>"]/g, (k) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[k])), ctx = document.createElement('canvas').getContext('2d');
  await document.fonts.ready;
  const lines = (s, size, w, weight, max) => { ctx.font = `${weight} ${size}px Overpass`; const out = ['']; for (const q of s.split(' ')) { const t = out.at(-1) ? `${out.at(-1)} ${q}` : q; if (ctx.measureText(t).width > w && out.at(-1)) out.push(q); else out[out.length - 1] = t; } if (out.length > max) { out.length = max; out[max - 1] = `${out[max - 1].replace(/[\s.,]+\S*$/, '')}\u2026`; } return out; };
  const title = lines(x.title, 46, 1040, 900, 2), text = lines(x.text, 27, 1040, 500, 5), put = (a, y, size, weight, fill, step) => a.map((t, i) => `<text x="80" y="${y + i * step}" font-size="${size}" font-weight="${weight}" fill="${fill}">${esc(t)}</text>`).join('');
  const inner = (s) => s.replace(/<svg [^>]*>/, '').replace(/<\/svg>$/, ''), H = 1000, top = H - (150 + title.length * 50 + text.length * 36);
  const k = 1.16, y0 = 160 + Math.max(0, (top - 190 - 270 * k) / 2);
  const chart = (s, x0, label, fill) => `<g transform="translate(${x0} ${y0})" color="#1c2b27"><rect x="-14" y="-52" width="${420 * k + 28}" height="${270 * k + 66}" fill="#fff"/><text x="4" y="-20" font-size="24" font-weight="800" fill="${fill}">${label}</text><g transform="scale(${k})">${inner(s)}</g></g>`;
  const pic = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="${H}" viewBox="0 0 1200 ${H}" font-family="Overpass"><style>${font ? `@font-face{font-family:Overpass;src:url(${font});font-weight:100 900}` : ''}</style><rect width="1200" height="${H}" fill="#dfe8e3"/>${Array.from({ length: 15 }, (_, i) => `<path stroke="#bccdc4" stroke-width="2" d="M0 ${i * 64 + 26}H1200"/>`).join('')}<text x="66" y="68" font-size="30" font-weight="800" fill="#1c2b27">${esc([...name].length > 62 ? `${[...name].slice(0, 60).join('')}\u2026` : name)}</text>${chart(c.before, 80, 'As it is drawn', '#b84604')}${chart(c.after, 619, 'By the numbers', '#2f5d50')}<rect y="${top}" width="1200" height="${H - top}" fill="#1c2b27"/>${put(title, top + 74, 46, 900, '#ff7a2e', 50)}${put(text, top + 74 + title.length * 50, 27, 500, '#fff', 36)}<text x="1120" y="${H - 36}" text-anchor="end" font-size="24" font-weight="800" fill="#a9bdb5">chartcrime</text></svg>`;
  const img = new Image();
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(pic)}`;
  await img.decode();
  const cv = el('canvas', { width: 1200, height: H }); cv.getContext('2d').drawImage(img, 0, 0);
  cv.toBlob((blob) => save(blob, `${file}.png`, 'image/png'));
}

$('#pick').addEventListener('change', (e) => { take(e.target.files); e.target.value = ''; });
const b64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
$('#samples div').append(...SAMPLES.map((s) => { const b = el('button', { type: 'button', className: 'link', textContent: s.title }); b.onclick = () => take([{ name: s.name, sample: b64(s.data) }]); return b; }));
let deep = 0;
const hasFiles = (e) => [...(e.dataTransfer?.types ?? [])].includes('Files');
addEventListener('dragenter', (e) => { if (hasFiles(e)) { deep++; $('#drop').hidden = false; } });
addEventListener('dragleave', (e) => { if (hasFiles(e) && --deep <= 0) { deep = 0; $('#drop').hidden = true; } });
addEventListener('dragover', (e) => { if (hasFiles(e)) e.preventDefault(); });
addEventListener('drop', (e) => { if (!hasFiles(e)) return; e.preventDefault(); deep = 0; $('#drop').hidden = true; take(e.dataTransfer.files); });
$('.logo').addEventListener('click', (e) => { e.preventDefault(); turn++; stop(); files.length = 0; $('#hero').hidden = $('#samples').hidden = $('#about').hidden = false; $('#verdict').hidden = $('#cases').hidden = true; scrollTo(0, 0); });
$('#save-page').addEventListener('click', () => save(PAGE, 'chartcrime.html', 'text/html'));
