// Builds small Office files in memory, so every test says exactly what is in the chart.
import { Zip } from '../src/office/zip.js';
import { toUtf8 } from '../src/office/bytes.js';

const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', P = 'http://schemas.openxmlformats.org/package/2006/relationships';
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const rels = (list) => `<Relationships xmlns="${P}">${list.map(([id, type, target, ext]) => `<Relationship Id="${id}" Type="${R}/${type}" Target="${target}"${ext ? ' TargetMode="External"' : ''}/>`).join('')}</Relationships>`;
export const zip = async (parts) => { const z = new Zip(); for (const [n, d] of Object.entries(parts)) z.set(n, typeof d === 'string' ? toUtf8(d) : d); return z.write(); };

const col = (i) => 'ABCDEFGH'[i];
const cache = (kind, items, fmt) => `<c:${kind}Cache>${kind === 'num' ? `<c:formatCode>${esc(fmt)}</c:formatCode>` : ''}<c:ptCount val="${items.length}"/>${items.map((v, i) => (v === null ? '' : `<c:pt idx="${i}"><c:v>${esc(v)}</c:v></c:pt>`)).join('')}</c:${kind}Cache>`;

/**
 * series: {name: values}; tag: barChart, line3DChart...; axis/axis2: raw XML inside <c:scaling>; group: raw XML at the start of the group;
 * second: names of series on a second axis; ser: raw XML per series name; blanks: what empty cells look like (gap, zero or span).
 */
export function chartXml({ tag = 'barChart', cats = ['A', 'B', 'C'], series, fmt = 'General', fmts = {}, dir = 'col', grouping, axis = '', axis2 = '', cat = '', catAxis = '', catType = 'catAx', group = '', tail = '', title = '', view = '', second = [], secondTag, ser = {}, hide = false, bare = false, rows, catFmt, blanks }) {
  const n = cats.length, names = Object.keys(series), pie = /pie|doughnut/i.test(tag), bubble = tag === 'bubbleChart';
  const one = (name, i) => {
    const v = series[name], c = col(i + 1), [r1, r2] = rows ?? [2, n + 1], num = catFmt !== undefined;
    const val = `<c:numRef><c:f>Sheet1!$${c}$${r1}:$${c}$${r2}</c:f>${bare ? '' : cache('num', v, fmts[name] ?? fmt)}</c:numRef>`;
    const cx = num ? `<c:numRef><c:f>Sheet1!$A$${r1}:$A$${r2}</c:f>${bare ? '' : cache('num', cats, catFmt)}</c:numRef>` : `<c:strRef><c:f>Sheet1!$A$${r1}:$A$${r2}</c:f>${bare ? '' : cache('str', cats)}</c:strRef>`;
    return `<c:ser><c:idx val="${i}"/><c:order val="${i}"/><c:tx><c:strRef><c:f>Sheet1!$${c}$1</c:f>${bare ? '' : cache('str', [name])}</c:strRef></c:tx>${ser[name] ?? ''}${bubble ? `<c:xVal>${cx}</c:xVal><c:yVal>${val}</c:yVal><c:bubbleSize>${val}</c:bubbleSize>` : `<c:cat>${cx}</c:cat><c:val>${val}</c:val>`}</c:ser>`;
  };
  const make = (t, list, ids) => `<c:${t}>${/bar/i.test(t) ? `<c:barDir val="${dir}"/>` : ''}${/bar|line|area/i.test(t) ? `<c:grouping val="${grouping ?? (/bar/i.test(t) ? 'clustered' : 'standard')}"/>` : ''}${group}${list.map((x) => one(x, names.indexOf(x))).join('')}${tail}${ids.map((x) => `<c:axId val="${x}"/>`).join('')}</c:${t}>`;
  const val = (id, cross, sc) => `<c:valAx><c:axId val="${id}"/><c:scaling>${sc}</c:scaling><c:delete val="${hide ? 1 : 0}"/><c:axPos val="l"/><c:crossAx val="${cross}"/><c:crosses val="autoZero"/></c:valAx>`;
  const ct = (id, cross, x = '', y = '') => `<c:${catType}><c:axId val="${id}"/><c:scaling>${x || '<c:orientation val="minMax"/>'}</c:scaling><c:delete val="0"/><c:axPos val="b"/><c:crossAx val="${cross}"/>${y || '<c:crosses val="autoZero"/>'}</c:${catType}>`;
  const main = names.filter((x) => !second.includes(x));
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="${R}"><c:chart>${title ? `<c:title><c:tx><c:rich><a:p><a:r><a:t>${esc(title)}</a:t></a:r></a:p></c:rich></c:tx></c:title>` : '<c:autoTitleDeleted val="1"/>'}${view}<c:plotArea>${make(tag, main, pie ? [] : [1, 2])}${second.length ? make(secondTag ?? tag, second, [3, 4]) : ''}${pie ? '' : `${ct(1, 2, cat, catAxis)}${val(2, 1, axis || '<c:orientation val="minMax"/>')}`}${second.length ? ct(3, 4) + val(4, 3, axis2 || '<c:orientation val="minMax"/>') : ''}</c:plotArea><c:plotVisOnly val="1"/>${blanks ? `<c:dispBlanksAs val="${blanks}"/>` : ''}</c:chart><c:externalData r:id="rId1"/></c:chartSpace>`;
}

/** table: rows of cells. A cell is a value or {v, f}. hidden: row numbers. */
export function sheetParts(table, { hidden = [], extra = {}, sheetRels } = {}) {
  const cell = (x, r, c) => { if (x === null || x === undefined) return ''; const ref = `${col(c)}${r}`, v = x?.f ? x.v : x, f = x?.f ? `<f>${esc(x.f)}</f>` : ''; return typeof v === 'number' ? `<c r="${ref}">${f}<v>${v}</v></c>` : v === undefined ? `<c r="${ref}">${f}</c>` : `<c r="${ref}" t="inlineStr"><is><t>${esc(v)}</t></is></c>`; };
  return {
    '_rels/.rels': rels([['rId1', 'officeDocument', 'xl/workbook.xml']]),
    'xl/workbook.xml': `<workbook xmlns:r="${R}"><sheets><sheet name="Sheet1" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': rels([['rId1', 'worksheet', 'worksheets/sheet1.xml']]),
    'xl/worksheets/sheet1.xml': `<worksheet xmlns:r="${R}"><sheetData>${table.map((row, i) => `<row r="${i + 1}"${hidden.includes(i + 1) ? ' hidden="1"' : ''}>${row.map((x, c) => cell(x, i + 1, c)).join('')}</row>`).join('')}</sheetData>${sheetRels ? '<drawing r:id="rId1"/>' : ''}</worksheet>`,
    ...extra,
  };
}
export const tableOf = ({ cats = ['A', 'B', 'C'], series }) => [['', ...Object.keys(series)], ...cats.map((c, i) => [c, ...Object.values(series).map((v) => v[i])])];

const frame = (id) => `<p:graphicFrame><a:graphic><a:graphicData><c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" r:id="${id}"/></a:graphicData></a:graphic></p:graphicFrame>`;
/** slides: one list of chart options per slide. book: the table inside, or null for none. */
export async function pptx(slides, { book } = {}) {
  const parts = { '[Content_Types].xml': '<Types/>', '_rels/.rels': rels([['rId1', 'officeDocument', 'ppt/presentation.xml']]), 'ppt/presentation.xml': `<p:presentation xmlns:p="p" xmlns:r="${R}"><p:sldIdLst>${slides.map((_, i) => `<p:sldId id="${256 + i}" r:id="rId${i + 1}"/>`).join('')}</p:sldIdLst></p:presentation>`, 'ppt/_rels/presentation.xml.rels': rels(slides.map((_, i) => [`rId${i + 1}`, 'slide', `slides/slide${i + 1}.xml`])) };
  let n = 0;
  for (const [i, charts] of slides.entries()) {
    const ids = [];
    for (const c of charts) {
      n++; ids.push([`rId${ids.length + 1}`, 'chart', `../charts/chart${n}.xml`]);
      parts[`ppt/charts/chart${n}.xml`] = typeof c === 'string' ? c : chartXml(c);
      const inner = book === null ? null : book ?? (typeof c === 'string' ? null : tableOf(c));
      if (inner) { parts[`ppt/embeddings/book${n}.xlsx`] = await zip(sheetParts(inner)); parts[`ppt/charts/_rels/chart${n}.xml.rels`] = rels([['rId1', 'package', `../embeddings/book${n}.xlsx`]]); }
    }
    parts[`ppt/slides/slide${i + 1}.xml`] = `<p:sld xmlns:p="p" xmlns:a="a" xmlns:r="${R}"><p:cSld><p:spTree>${ids.map((x) => frame(x[0])).join('')}</p:spTree></p:cSld></p:sld>`;
    parts[`ppt/slides/_rels/slide${i + 1}.xml.rels`] = rels(ids);
  }
  return zip(parts);
}
export async function xlsx(table, chart, { hidden } = {}) {
  return zip({
    ...sheetParts(table, { hidden, sheetRels: true }), 'xl/worksheets/_rels/sheet1.xml.rels': rels([['rId1', 'drawing', '../drawings/drawing1.xml']]),
    'xl/drawings/drawing1.xml': `<xdr:wsDr xmlns:xdr="x" xmlns:r="${R}"><xdr:twoCellAnchor><xdr:from><xdr:col>3</xdr:col><xdr:row>4</xdr:row></xdr:from>${frame('rId1').replace(/p:graphicFrame/g, 'xdr:graphicFrame')}</xdr:twoCellAnchor></xdr:wsDr>`,
    'xl/drawings/_rels/drawing1.xml.rels': rels([['rId1', 'chart', '../charts/chart1.xml']]), 'xl/charts/chart1.xml': chartXml(chart),
  });
}

/** The same archive the way some .NET and Java programs write it: sizes and places in the long form. */
export function zip64(bytes) {
  const old = Buffer.from(bytes), end = old.length - 22, n = old.readUInt16LE(end + 10), dir = [];
  let at = old.readUInt32LE(end + 16);
  const start = at;
  for (let i = 0; i < n; i++) {
    const name = old.readUInt16LE(at + 28), head = Buffer.from(old.subarray(at, at + 46)), extra = Buffer.alloc(28);
    extra.writeUInt16LE(1, 0); extra.writeUInt16LE(24, 2);
    [24, 20, 42].forEach((from, k) => { extra.writeBigUInt64LE(BigInt(head.readUInt32LE(from)), 4 + k * 8); head.writeUInt32LE(0xffffffff, from); });
    head.writeUInt16LE(28, 30); dir.push(head, old.subarray(at + 46, at + 46 + name), extra); at += 46 + name;
  }
  const list = Buffer.concat(dir), long = Buffer.alloc(56), link = Buffer.alloc(20), short = Buffer.alloc(22, 0xff);
  long.writeUInt32LE(0x06064b50, 0); [44, 0, n, n, list.length, start].forEach((v, i) => { if (i !== 1) long.writeBigUInt64LE(BigInt(v), [4, 0, 24, 32, 40, 48][i]); });
  link.writeUInt32LE(0x07064b50, 0); link.writeBigUInt64LE(BigInt(start + list.length), 8); link.writeUInt32LE(1, 16);
  short.writeUInt32LE(0x06054b50, 0); short.writeUInt32LE(0, 4); short.writeUInt16LE(0, 20);
  return new Uint8Array(Buffer.concat([old.subarray(0, start), list, long, link, short]));
}
