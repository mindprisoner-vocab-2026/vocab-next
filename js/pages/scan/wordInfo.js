// مساعدات معلومات الكلمة في صفحة المسح (تعريف مختصر، قاموس ألماني محلي، والجملة اللي فيها الكلمة).
// نفس الكود اللي كان جوه render() — أي تغيير في السلوك هنا باج مش تحسين.

const shortDef = (d) => { let t = String(d || '').trim(); const m = t.match(/^\([^)]*\)\s*(.+)$/); if (m && m[1].length > 8) t = m[1]; return t.length > 64 ? t.slice(0, 61).replace(/\s+\S*$/, '') + '…' : t; };

// قاموس ألماني→عربي محلي: الباكدج بيتحمّل مرة واحدة ويفضل في الكاش.
let deDictP = null;
function deDict() {
  if (!deDictP) deDictP = fetch('data/packs/core-de.json', { cache: 'force-cache' })
    .then((r) => (r.ok ? r.json() : null))
    .then((d) => { const m = new Map(); for (const e of (d && d.words) || []) if (e && e.ar) m.set(String(e.w).toLowerCase(), { ar: e.ar, mt: e.src === 'mt' }); return m; })
    .catch(() => { deDictP = null; return null; });
  return deDictP;
}
// الكلمة المصرّفة (schläft, beantwortet) مش موجودة زي ما هي: نشيل النهاية أو ge- ونجرب الجذر.
function deLemma(dict, w) {
  const t = String(w || '').toLowerCase().replace(/[^a-zäöüß]/g, '');
  if (!t || !dict) return null;
  const tries = [];
  for (const suf of ['st', 'et', 'en', 'e', 't']) if (t.length > suf.length + 2 && t.endsWith(suf)) tries.push(t.slice(0, -suf.length) + 'en', t.slice(0, -suf.length));
  if (t.startsWith('ge') && t.length > 4) tries.push(t.slice(2));
  for (const x of tries) { const hit = dict.get(x); if (hit) return hit; }
  return null;
}

// The sentence a tapped word sits in (paragraph = consecutive non-empty lines).
function sentenceFor(tok, host) {
  const line = tok.parentElement; const lines = [...host.children]; let a = lines.indexOf(line); if (a < 0) return '';
  let b = a; while (a > 0 && lines[a - 1].textContent.trim()) a--; while (b < lines.length - 1 && lines[b + 1].textContent.trim()) b++;
  let text = '', pos = 0;
  for (let i = a; i <= b; i++) { if (i === lines.indexOf(line)) { let off = 0; for (const n of line.childNodes) { if (n === tok) break; off += n.textContent.length; } pos = text.length + off; } text += lines[i].textContent + ' '; }
  const re = /[^.!?\u061f\u2026]+(?:[.!?\u061f\u2026]+["'\u201d\u2019)\]]*|$)/g; let m;
  while ((m = re.exec(text))) { if (pos >= m.index && pos < m.index + m[0].length) return m[0].replace(/\s+/g, ' ').trim(); if (m[0].length === 0) re.lastIndex++; }
  return '';
}

export { shortDef, deDict, deLemma, sentenceFor };
