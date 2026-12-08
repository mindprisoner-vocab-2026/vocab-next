// مساعدات معلومات الكلمة في صفحة المسح (تعريف مختصر، قاموس ألماني محلي، والجملة اللي فيها الكلمة).
// نفس الكود اللي كان جوه render() — أي تغيير في السلوك هنا باج مش تحسين.

const shortDef = (d) => { let t = String(d || '').trim(); const m = t.match(/^\([^)]*\)\s*(.+)$/); if (m && m[1].length > 8) t = m[1]; return t.length > 64 ? t.slice(0, 61).replace(/\s+\S*$/, '') + '…' : t; };

// قاموس ألماني→عربي محلي: الباكدج بيتحمّل مرة واحدة ويفضل في الكاش.
let deDictP = null;
// قاموس الألماني ملف بينزل على الجهاز: مش بينزل غير لما المستخدم يقول «نزّل» في سؤال الأوفلاين.
function deDictAllowed() { try { return localStorage.getItem('kalima-offline-consent') === 'yes'; } catch { return false; } }
// الباك الموثّق بينزل بس لو المستخدم اختاره في قايمة التنزيل، فمش بنطلبه من غير كده.
function bigDeSelected() { try { const s = JSON.parse(localStorage.getItem('kalima-offline-items') || 'null'); return !!(s && s.bigde); } catch { return false; } }
function deDict() {
  if (!deDictAllowed()) return Promise.resolve(null);
  if (!deDictP) {
    const core = fetch('data/packs/core-de.json', { cache: 'force-cache' }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    const big = bigDeSelected() ? fetch('data/packs/big-de.json', { cache: 'force-cache' }).then((r) => (r.ok ? r.json() : null)).catch(() => null) : Promise.resolve(null);
    deDictP = Promise.all([core, big])
      // الباك الموثّق الأول وبعده core-de عشان core-de يكسب لو الكلمة موجودة في الاتنين.
      .then(([c, b]) => {
        const m = new Map();
        for (const e of (b && b.words) || []) if (e && e.ar) m.set(String(e.w).toLowerCase(), { ar: e.ar, mt: false });
        for (const e of (c && c.words) || []) if (e && e.ar) m.set(String(e.w).toLowerCase(), { ar: e.ar, mt: e.src === 'mt' || e.src === 'pivot' });
        return m;
      })
      .catch(() => { deDictP = null; return null; });
  }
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

// تفكيك الكلمة المركبة: Haustierform = Haus + Tier + Form (كلها من الباك).
// بيرجّع [{part, ar}] أو null. بيدوّر على أطول جزء معروف الأول.
// معاني الأجزاء جوه المركّب بتختلف عن معناها لوحدها (form = استمارة، بس في المركّب = شكل)
const COMPOUND_MEANING = { form: 'شكل', fuss: 'قدم', fuß: 'قدم', wohn: 'سكن', kocher: 'غلاية', handlung: 'متجر', hof: 'فناء', holz: 'خشب', stein: 'حجر', schmuck: 'زينة', tier: 'حيوان', wasser: 'ماء', kind: 'طفل', zeit: 'وقت' };
function deParts(dict, w) {
  const t = String(w || '').toLowerCase().replace(/[^a-zäöüß]/g, '');
  if (!dict || t.length < 6) return null;
  const MIN = 3;
  const arOf = (s) => { const e = dict.get(s); return COMPOUND_MEANING[s] || (e && e.ar) || null; };
  // حروف الوصل: arbeits+zimmer، lebens+mittel، sonnen+blume
  const forms = (s, side) => {
    const out = [];
    if (arOf(s)) out.push(s);
    if (side === 'L' && s.length > MIN && /[sne]$/.test(s) && arOf(s.slice(0, -1))) out.push(s.slice(0, -1));
    if (side === 'R' && s.length > MIN && s[0] === 's' && arOf(s.slice(1))) out.push(s.slice(1));
    return out;
  };
  const mk = (a, b, c3) => {
    const arr = [{ part: a, ar: arOf(a) }, { part: b, ar: arOf(b) }];
    if (c3) arr.push({ part: c3, ar: arOf(c3) });
    return arr;
  };
  for (let i = t.length - MIN; i >= MIN; i--) {
    for (const a of forms(t.slice(0, i), 'L')) for (const b of forms(t.slice(i), 'R')) return mk(a, b);
  }
  for (let i = t.length - 2 * MIN; i >= MIN; i--) {
    for (let j = t.length - MIN; j >= i + MIN; j--) {
      for (const a of forms(t.slice(0, i), 'L')) for (const b of forms(t.slice(i, j), 'L')) for (const c3 of forms(t.slice(j), 'R')) return mk(a, b, c3);
    }
  }
  return null;
}

export { shortDef, deDict, deDictAllowed, deLemma, deParts, sentenceFor };
