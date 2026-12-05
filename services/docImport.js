// Document import: reads a file the user picked and turns it into blocks of text
// the reader can render with its own formatting, while every word stays a tappable token.
// No network, no dependency: DOCX is a zip we open with the browser's own DecompressionStream.

const ZIP_EOCD = 0x06054b50;
const ZIP_CEN = 0x02014b50;

async function unzipText(buffer, wanted) {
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
      if (method === 0) return new TextDecoder().decode(data);
      if (method !== 8) throw new Error('zip method ' + method);
      if (typeof DecompressionStream !== 'function') throw new Error('no DecompressionStream');
      const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      return await new Response(stream).text();
    }
    off += 46 + nameLen + extraLen + commentLen;
  }
  throw new Error('missing ' + wanted);
}

const HEADING_TAGS = { title: 'h1', subtitle: 'h2', heading1: 'h1', heading2: 'h2', heading3: 'h3', heading4: 'h3', heading5: 'h4', heading6: 'h4' };

function blocksFromDocxXml(xml) {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  const out = [];
  const paras = doc.getElementsByTagName('w:p');
  for (const p of paras) {
    const styleEl = p.getElementsByTagName('w:pStyle')[0];
    const style = (styleEl?.getAttribute('w:val') || '').toLowerCase().replace(/\s+/g, '');
    const isList = !!p.getElementsByTagName('w:numPr')[0];
    const runs = [];
    for (const r of p.getElementsByTagName('w:r')) {
      const rPr = r.getElementsByTagName('w:rPr')[0];
      const bold = !!rPr?.getElementsByTagName('w:b')[0] && rPr.getElementsByTagName('w:b')[0].getAttribute('w:val') !== '0';
      const italic = !!rPr?.getElementsByTagName('w:i')[0] && rPr.getElementsByTagName('w:i')[0].getAttribute('w:val') !== '0';
      let text = '';
      for (const node of r.childNodes) {
        const n = node.nodeName;
        if (n === 'w:t') text += node.textContent;
        else if (n === 'w:tab') text += '\t';
        else if (n === 'w:br' || n === 'w:cr') text += ' ';
      }
      if (!text) continue;
      const last = runs[runs.length - 1];
      if (last && last.bold === bold && last.italic === italic) last.text += text;
      else runs.push({ text, bold, italic });
    }
    const plain = runs.map((r) => r.text).join('').trim();
    if (!plain) { continue; }
    const tag = HEADING_TAGS[style] || (isList ? 'li' : 'p');
    out.push({ tag, runs });
  }
  return out;
}

function blocksFromMarkdown(text) {
  const out = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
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

export const DOC_ACCEPT = '.txt,.md,.markdown,.docx,text/plain,text/markdown,application/vnd.openxmlformats-officedocument.wordprocessingml.document';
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

// Returns { blocks, plain } or throws an Error with a machine-readable .code.
export async function parseDocument(file) {
  const kind = docKind(file);
  if (!kind) throw Object.assign(new Error('unsupported'), { code: 'unsupported' });
  if (file.size > DOC_MAX_BYTES) throw Object.assign(new Error('too big'), { code: 'too_big' });
  if (kind === 'pdf') throw Object.assign(new Error('pdf'), { code: 'pdf_pending' });
  if (kind === 'doc') throw Object.assign(new Error('doc'), { code: 'doc_legacy' });
  if (kind === 'docx') {
    const buffer = await file.arrayBuffer();
    const xml = await unzipText(buffer, 'word/document.xml');
    const blocks = blocksFromDocxXml(xml);
    if (!blocks.length) throw Object.assign(new Error('empty'), { code: 'empty' });
    return { blocks, plain: blocks.map((b) => b.runs.map((r) => r.text).join('')).join('\n') };
  }
  const text = await file.text();
  const blocks = kind === 'md' ? blocksFromMarkdown(text) : blocksFromPlain(text);
  if (!blocks.length) throw Object.assign(new Error('empty'), { code: 'empty' });
  return { blocks, plain: blocks.map((b) => b.runs.map((r) => r.text).join('')).join('\n') };
}
