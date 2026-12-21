// Document import: reads a file the user picked and turns it into blocks of text
// the reader can render with its own formatting, while every word stays a tappable token.
// No network, no dependency: DOCX is a zip we open with the browser's own DecompressionStream.

const ZIP_EOCD = 0x06054b50;
const ZIP_CEN = 0x02014b50;

async function unzipText(buffer, wanted) { return unzipEntry(buffer, wanted, false); }

// نفس الفتح، بس بيرجّع بايتات (لصور الوورد) بدل نص.
async function unzipEntry(buffer, wanted, asBytes) {
  const dv = new DataView(buffer);
  let eocd = -1;
  const floor = Math.max(0, buffer.byteLength - 66000);
  for (let i = buffer.byteLength - 22; i >= floor; i--) if (dv.getUint32(i, true) === ZIP_EOCD) { eocd = i; break; }
  if (eocd < 0) throw new Error('not a zip');
  const count = dv.getUint16(eocd + 10, true);
  let off = dv.getUint32(eocd + 16, true);
  for (let i = 0; i < count; i++) {
    if (dv.getUint32(off, true) !== ZIP_CEN) break;
    const method = dv.getUint16(off + 10, true);
    const compSize = dv.getUint32(off + 20, true);
    const nameLen = dv.getUint16(off + 28, true);
    const extraLen = dv.getUint16(off + 30, true);
    const commentLen = dv.getUint16(off + 32, true);
    const localOff = dv.getUint32(off + 42, true);
    const fname = new TextDecoder().decode(new Uint8Array(buffer, off + 46, nameLen));
    if (fname === wanted) {
      const lnameLen = dv.getUint16(localOff + 26, true);
      const lextraLen = dv.getUint16(localOff + 28, true);
      const start = localOff + 30 + lnameLen + lextraLen;
      const data = new Uint8Array(buffer, start, compSize);
      if (method === 0) return asBytes ? data.slice() : new TextDecoder().decode(data);
      if (method !== 8) throw new Error('zip method ' + method);
      if (typeof DecompressionStream !== 'function') throw new Error('no DecompressionStream');
      const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      return asBytes ? new Uint8Array(await new Response(stream).arrayBuffer()) : await new Response(stream).text();
    }
    off += 46 + nameLen + extraLen + commentLen;
  }
  throw new Error('missing ' + wanted);
}

const HEADING_TAGS = { title: 'h1', subtitle: 'h2', heading1: 'h1', heading2: 'h2', heading3: 'h3', heading4: 'h3', heading5: 'h4', heading6: 'h4' };

function runsOf(p) {
  const runs = [];
  for (const r of p.getElementsByTagName('w:r')) {
    const rPr = r.getElementsByTagName('w:rPr')[0];
    const bEl = rPr?.getElementsByTagName('w:b')[0];
    const iEl = rPr?.getElementsByTagName('w:i')[0];
    const uEl = rPr?.getElementsByTagName('w:u')[0];
    const uVal = uEl ? (uEl.getAttribute('w:val') || 'single') : '';
    const bold = !!bEl && bEl.getAttribute('w:val') !== '0';
    const italic = !!iEl && iEl.getAttribute('w:val') !== '0';
    const underline = !!uEl && uVal !== 'none' && uVal !== '0';
    let text = '';
    for (const node of r.childNodes) {
      const n = node.nodeName;
      if (n === 'w:t') text += node.textContent;
      else if (n === 'w:tab') text += '\t';
      else if (n === 'w:br' || n === 'w:cr') text += ' ';
    }
    if (!text) continue;
    const last = runs[runs.length - 1];
    if (last && last.bold === bold && last.italic === italic && last.underline === underline) last.text += text;
    else runs.push({ text, bold, italic, underline });
  }
  return runs;
}

// صورة داخل فقرة: w:drawing//a:blip/@r:embed -> rId، والـ rId بيتحوّل لملف في word/media.
// وبناخد معاها مقاسها الحقيقي (wp:extent بوحدات EMU) ونصها البديل/التعليق (wp:docPr@descr).
function imagesOf(p) {
  const out = [];
  for (const d of p.getElementsByTagName('w:drawing')) {
    const blip = d.getElementsByTagName('a:blip')[0];
    const id = blip && (blip.getAttribute('r:embed') || blip.getAttribute('r:link'));
    if (!id) continue;
    if (out.some((x) => x.id === id)) continue;
    const ext = d.getElementsByTagName('wp:extent')[0];
    const cx = Number(ext && ext.getAttribute('cx')) || 0;
    const cy = Number(ext && ext.getAttribute('cy')) || 0;
    const pr = d.getElementsByTagName('wp:docPr')[0];
    const alt = String((pr && (pr.getAttribute('descr') || pr.getAttribute('title'))) || '').trim();
    out.push({ id, cx, cy, alt });
  }
  return out;
}

// جدول وورد: عروض الأعمدة الحقيقية (w:gridCol)، الحدود (w:tblBorders)، والخلايا المدموجة
// (w:gridSpan أفقي، w:vMerge رأسي)، وتظليل الخلية (w:shd).
function tableOf(node) {
  const grid = [];
  for (const gc of node.getElementsByTagName('w:gridCol')) {
    const w = Number(gc.getAttribute('w:w'));
    if (w > 0) grid.push(w);
  }
  let plain = false;
  const tblPr = node.getElementsByTagName('w:tblPr')[0];
  const tb = tblPr && tblPr.getElementsByTagName('w:tblBorders')[0];
  if (tb) {
    let anyOn = false;
    for (const s of ['top', 'left', 'bottom', 'right', 'insideH', 'insideV']) {
      const el = tb.getElementsByTagName('w:' + s)[0];
      const val = el ? (el.getAttribute('w:val') || 'single') : 'none';
      if (val !== 'none' && val !== 'nil') anyOn = true;
    }
    plain = !anyOn;
  }
  const rows = [];
  for (const tr of node.children) {
    if (tr.nodeName !== 'w:tr') continue;
    const cells = [];
    for (const tc of tr.children) {
      if (tc.nodeName !== 'w:tc') continue;
      const tcPr = tc.getElementsByTagName('w:tcPr')[0];
      const gs = tcPr && tcPr.getElementsByTagName('w:gridSpan')[0];
      const span = Math.max(1, Number(gs && gs.getAttribute('w:val')) || 1);
      const vmEl = tcPr && tcPr.getElementsByTagName('w:vMerge')[0];
      const vmerge = vmEl ? (vmEl.getAttribute('w:val') || 'continue') : '';
      const shd = tcPr && tcPr.getElementsByTagName('w:shd')[0];
      const fill = String((shd && shd.getAttribute('w:fill')) || '').replace(/[^0-9a-f]/gi, '');
      const runs = [];
      for (const p of tc.getElementsByTagName('w:p')) for (const r of runsOf(p)) runs.push(r);
      cells.push({ runs, span, vmerge, fill: fill.length === 6 && fill.toLowerCase() !== 'ffffff' ? fill : '' });
    }
    if (cells.length) rows.push(cells);
  }
  if (!rows.length) return null;
  return { tag: 'table', grid, plain, rows };
}

function blocksFromDocxXml(xml, media = {}, contentPx = 624) {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  const out = [];
  const body = doc.getElementsByTagName('w:body')[0] || doc.documentElement;
  const pushImages = (p) => {
    for (const im of imagesOf(p)) {
      const src = media[im.id];
      if (!src) continue;
      // عرض الصورة نسبة لعرض نص الصفحة في الملف (مش 100% ومش أيقونة).
      const wPx = im.cx > 0 ? Math.round((im.cx / 914400) * 96) : 0;
      const pct = wPx > 0 ? Math.max(8, Math.min(100, Math.round((wPx / contentPx) * 100))) : 0;
      out.push({ tag: 'img', src, alt: im.alt, pct });
    }
  };
  for (const node of body.children || []) {
    const name = node.nodeName;
    if (name === 'w:tbl') {
      const t = tableOf(node);
      if (t) out.push(t);
      continue;
    }
    if (name !== 'w:p') continue;
    pushImages(node);
    const styleEl = node.getElementsByTagName('w:pStyle')[0];
    const style = (styleEl?.getAttribute('w:val') || '').toLowerCase().replace(/\s+/g, '');
    const isList = !!node.getElementsByTagName('w:numPr')[0];
    const runs = runsOf(node);
    const plain = runs.map((r) => r.text).join('').trim();
    if (!plain) continue;
    // تعليق الصورة في وورد بييجي فقرة بنمط Caption: بيتعرض تحت الصورة بخط صغير.
    const tag = HEADING_TAGS[style] || (style === 'caption' || style === 'captiontext' ? 'caption' : (isList ? 'li' : 'p'));
    out.push({ tag, runs });
  }
  return out;
}

function blocksFromMarkdown(text) {
  const out = [];
  const lines = text.split(/\r?\n/).map((l) => l.trim());
  const cellsOf = (l) => l.replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line) continue;
    // جدول ماركداون: صفوف بتبدأ وتنتهي بـ |، وصف الفاصل ---|--- بينهم
    if (line.startsWith('|') && line.includes('|', 1)) {
      const rows = [];
      let j = i;
      while (j < lines.length && lines[j].startsWith('|')) {
        const raw = lines[j];
        if (!/^\|[\s:|-]+\|?$/.test(raw)) rows.push(cellsOf(raw).map((c) => parseInline(c)));
        j++;
      }
      if (rows.length) { out.push({ tag: 'table', rows }); i = j - 1; continue; }
    }
    const img = line.match(/^!\[([^\]]*)\]\(([^)\s]+)[^)]*\)$/);
    if (img && /^(https?:|data:|blob:)/i.test(img[2])) { out.push({ tag: 'img', src: img[2], alt: img[1] }); continue; }
    const h = line.match(/^(#{1,6})\s+(.*)$/);
    if (h) { out.push({ tag: h[1].length <= 2 ? 'h2' : 'h3', runs: parseInline(h[2]) }); continue; }
    const li = line.match(/^[-*•]\s+(.*)$/);
    if (li) { out.push({ tag: 'li', runs: parseInline(li[1]) }); continue; }
    out.push({ tag: 'p', runs: parseInline(line) });
  }
  return out;
}

function parseInline(text) {
  const runs = [];
  const re = /(\*\*|__)(.+?)\1|(\*|_)(.+?)\3/g;
  let last = 0, m;
  while ((m = re.exec(text))) {
    if (m.index > last) runs.push({ text: text.slice(last, m.index), bold: false, italic: false });
    if (m[2] !== undefined) runs.push({ text: m[2], bold: true, italic: false });
    else runs.push({ text: m[4], bold: false, italic: true });
    last = m.index + m[0].length;
  }
  if (last < text.length) runs.push({ text: text.slice(last), bold: false, italic: false });
  return runs.length ? runs : [{ text, bold: false, italic: false }];
}

function blocksFromPlain(text) {
  const out = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/\s+$/, '');
    if (!line.trim()) continue;
    out.push({ tag: 'p', runs: [{ text: line, bold: false, italic: false }] });
  }
  return out;
}

// ---- PDF: pdf.js is bundled locally (Apache-2.0, vendor/pdf) so a PDF never leaves the device ----
let pdfjsReady = null;
async function pdfjs() {
  if (!pdfjsReady) {
    pdfjsReady = import('../vendor/pdf/pdf.min.mjs').then((m) => {
      m.GlobalWorkerOptions.workerSrc = new URL('../vendor/pdf/pdf.worker.min.mjs', import.meta.url).href;
      return m;
    });
  }
  return pdfjsReady;
}

async function blocksFromPdf(file) {
  const m = await pdfjs();
  const data = new Uint8Array(await file.arrayBuffer());
  const doc = await m.getDocument({ data, isEvalSupported: false, useSystemFonts: true }).promise;
  const lines = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    lines.push({ y: null, size: -1, runs: [], page: i });
    const tc = await page.getTextContent();
    const rows = [];
    for (const it of tc.items) {
      if (!it.str || !it.str.trim()) continue;
      const y = it.transform[5];
      const size = Math.abs(it.transform[0]) || it.height || 12;
      const row = rows.find((r) => Math.abs(r.y - y) <= Math.max(2, size * 0.35));
      if (row) { row.items.push(it); row.size = Math.max(row.size, size); }
      else rows.push({ y, items: [it], size });
    }
    for (const row of rows.sort((a, b) => b.y - a.y)) {
      row.items.sort((a, b) => a.transform[4] - b.transform[4]);
      const runs = [];
      let prevEnd = null;
      for (const it of row.items) {
        if (!it.str) continue;
        const size = Math.abs(it.transform[0]) || it.height || 12;
        const gap = prevEnd === null ? 0 : it.transform[4] - prevEnd;
        prevEnd = it.transform[4] + (it.width || 0);
        if (!it.str.trim()) { if (runs.length) runs[runs.length - 1].text += ' '; continue; }
        const font = String(it.fontName || '');
        const bold = /bold|black|heavy|semibold/i.test(font);
        const italic = /italic|oblique/i.test(font);
        const last = runs[runs.length - 1];
        const needSpace = !!last && !/\s$/.test(last.text) && !/^\s/.test(it.str) && gap > size * 0.12;
        const text = (needSpace ? ' ' : '') + it.str + (it.hasEOL ? ' ' : '');
        if (last && last.bold === bold && last.italic === italic) last.text += text;
        else runs.push({ text, bold, italic });
      }
      lines.push({ y: row.y, size: row.size, runs });
    }
    page.cleanup();
  }
  const sizes = lines.map((l) => l.size).sort((a, b) => a - b);
  const median = sizes[Math.floor(sizes.length / 2)] || 12;
  const out = [];
  let para = null;
  for (const line of lines) {
    if (line.page) { out.push({ tag: 'page', n: line.page }); para = null; continue; }
    const text = line.runs.map((r) => r.text).join('').trim();
    if (!text) continue;
    if (line.size > median * 1.15) {
      out.push({ tag: line.size > median * 1.45 ? 'h1' : 'h2', runs: line.runs });
      para = null;
      continue;
    }
    const ends = /[.!?…:]["'”’)\]]?$/.test(text);
    if (para && !ends && Math.abs(para.size - line.size) < 0.6) {
      for (const r of line.runs) para.runs.push({ ...r, text: ' ' + r.text });
      continue;
    }
    para = { tag: 'p', runs: line.runs.map((r) => ({ ...r })), size: line.size };
    out.push(para);
  }
  if (!out.length) throw Object.assign(new Error('empty'), { code: 'empty' });
  return out;
}


// صور الوورد: العلاقات بتربط rId باسم الملف جوه word/media، والبايتات بتتحول لـblob URL محلي.
async function docxMedia(buffer) {
  const out = {};
  let rels = '';
  try { rels = await unzipText(buffer, 'word/_rels/document.xml.rels'); } catch { return out; }
  const doc = new DOMParser().parseFromString(rels, 'application/xml');
  for (const rel of doc.getElementsByTagName('Relationship')) {
    const target = rel.getAttribute('Target') || '';
    if (!/media\//i.test(target)) continue;
    const path = 'word/' + target.replace(/^\.\//, '').replace(/^word\//, '');
    try {
      const bytes = await unzipEntry(buffer, path, true);
      const ext = (path.split('.').pop() || 'png').toLowerCase();
      const type = ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : ext === 'gif' ? 'image/gif' : ext === 'svg' ? 'image/svg+xml' : 'image/png';
      out[rel.getAttribute('Id')] = URL.createObjectURL(new Blob([bytes], { type }));
    } catch { /* صورة ناقصة: بنكمّل من غيرها */ }
  }
  return out;
}


// نص خام من البلوكات (للنسخ والبحث): الجداول صف ورا صف، والصور والفواصل بتتخطى.
function plainOf(blocks) {
  const line = (b) => {
    if (b.runs) return b.runs.map((r) => r.text).join('');
    if (b.rows) return b.rows.map((row) => row.map((cell) => (cell.runs || cell).map((r) => r.text).join(' ')).join(' | ')).join('\n');
    return '';
  };
  return blocks.map(line).filter(Boolean).join('\n');
}

export const DOC_ACCEPT = '.txt,.md,.markdown,.docx,.pdf,text/plain,text/markdown,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document';
export const DOC_MAX_BYTES = 8 * 1024 * 1024;

export function docKind(file) {
  const name = String(file?.name || '').toLowerCase();
  if (name.endsWith('.docx')) return 'docx';
  if (name.endsWith('.md') || name.endsWith('.markdown')) return 'md';
  if (name.endsWith('.txt') || (file?.type || '').startsWith('text/')) return 'txt';
  if (name.endsWith('.pdf')) return 'pdf';
  if (name.endsWith('.doc')) return 'doc';
  return '';
}


// مقاسات المستند الأصلي (تقريبية): هوامش الصفحة، الخط الأساسي، وأحجام العناوين من styles.xml وtheme.
async function docMeta(buffer, documentXml) {
  const out = {};
  try {
    const styles = await unzipText(buffer, 'word/styles.xml');
    const sdoc = new DOMParser().parseFromString(styles, 'application/xml');
    const dd = sdoc.getElementsByTagName('w:docDefaults')[0];
    const sz = dd?.getElementsByTagName('w:sz')[0];
    if (sz) { const hp = Number(sz.getAttribute('w:val')); if (hp > 0) out.fsPt = hp / 2; }
    const rf = dd?.getElementsByTagName('w:rFonts')[0];
    const fam = rf && (rf.getAttribute('w:cs') || rf.getAttribute('w:ascii'));
    if (fam) out.font = fam;
    const heads = {};
    for (const st of sdoc.getElementsByTagName('w:style')) {
      const id = (st.getAttribute('w:styleId') || '').toLowerCase();
      const m = id.match(/^heading([1-3])$/);
      if (!m) continue;
      const hsz = st.getElementsByTagName('w:sz')[0];
      if (hsz) { const hp = Number(hsz.getAttribute('w:val')); if (hp > 0) heads['h' + m[1]] = hp / 2; }
    }
    if (Object.keys(heads).length) out.heads = heads;
  } catch { /* مفيش ستايلات: القيم الافتراضية */ }
  try {
    const ddoc = new DOMParser().parseFromString(documentXml, 'application/xml');
    const mar = ddoc.getElementsByTagName('w:pgMar')[0];
    if (mar) {
      const tw = (v) => { const n = Number(mar.getAttribute(v)); return n > 0 ? n : 0; };
      const px = (n) => Math.round((n / 1440) * 96);
      const top = px(tw('w:top')), bottom = px(tw('w:bottom')), left = px(tw('w:left')), right = px(tw('w:right'));
      const clamp = (n) => Math.max(0, Math.min(48, n));
      out.pad = { top: clamp(top), bottom: clamp(bottom), left: clamp(left), right: clamp(right) };
      // عرض نص الصفحة: عرض الورقة ناقص الهوامش. عليه بتتحسب نسبة عرض الصور.
      const sz = ddoc.getElementsByTagName('w:pgSz')[0];
      const pw = Number(sz && sz.getAttribute('w:w')) || 0;
      if (pw > 0) {
        const usable = pw - tw('w:left') - tw('w:right');
        if (usable > 0) out.contentPx = Math.round((usable / 1440) * 96);
      }
    }
  } catch { /* ignore */ }
  return out;
}

// Returns { blocks, plain } or throws an Error with a machine-readable .code.
export async function parseDocument(file) {
  const kind = docKind(file);
  if (!kind) throw Object.assign(new Error('unsupported'), { code: 'unsupported' });
  if (file.size > DOC_MAX_BYTES) throw Object.assign(new Error('too big'), { code: 'too_big' });
  if (kind === 'pdf') {
    const blocks = await blocksFromPdf(file);
    return { blocks, plain: plainOf(blocks) };
  }
  if (kind === 'doc') throw Object.assign(new Error('doc'), { code: 'doc_legacy' });
  if (kind === 'docx') {
    const buffer = await file.arrayBuffer();
    const xml = await unzipText(buffer, 'word/document.xml');
    const media = await docxMedia(buffer);
    // المقاسات الأول (هوامش/خط/عرض الصفحة) عشان الصور تتحسب نسبتها من عرض نص الصفحة الصح.
    const meta = await docMeta(buffer, xml);
    const blocks = blocksFromDocxXml(xml, media, meta.contentPx || 624);
    if (!blocks.length) throw Object.assign(new Error('empty'), { code: 'empty' });
    return { blocks, plain: plainOf(blocks), meta };
  }
  const text = await file.text();
  const blocks = kind === 'md' ? blocksFromMarkdown(text) : blocksFromPlain(text);
  if (!blocks.length) throw Object.assign(new Error('empty'), { code: 'empty' });
  return { blocks, plain: plainOf(blocks) };
}
