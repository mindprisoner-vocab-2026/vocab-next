// Share a list by link, and import a list from a link.
import { icon } from '../../components/icons.js';
import { h, notice } from '../dom.js';
import { getLists, createList, addTermsToList } from '../store.js';
import { normalizeTerm } from '../utils.js';
import { toast } from '../../components/toast.js';
import { t as tr, num } from '../i18n.js';

const enc = (o) => btoa(unescape(encodeURIComponent(JSON.stringify(o)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const dec = (s) => { try { return JSON.parse(decodeURIComponent(escape(atob(String(s).replace(/-/g, '+').replace(/_/g, '/'))))); } catch { return null; } };

// القايمة الكبيرة كانت بتتبعت ناقصة (أول ٣٠٠ كلمة بس) والنص بيقول العدد الكامل.
// دلوقتي بنقسّمها على كذا لينك، وكل جزء بيتقاس بحجمه المشفّر مش بعدد الكلمات بس،
// عشان الجمل الطويلة ما تعملش لينك أطول من اللازم.
const MAX_PART_BYTES = 3200; // أقصى حجم للجزء الواحد قبل التشفير (اللينك يفضل قصير ومقروء)
const MAX_PART_TERMS = 300;  // وأقصى عدد كلمات في الجزء
const TERM_MAX = 300;        // أقصى طول للكلمة أو الجملة وقت الاستيراد (كانت ٦٠ حرف وبتقص الجمل)

const bytesOf = (s) => { try { return new TextEncoder().encode(s).length; } catch { return String(s).length; } };

function chunkTerms(terms = []) {
  const chunks = []; let cur = []; let bytes = 0;
  for (const t of terms) {
    const b = bytesOf(t) + 6; // علامات الاقتباس والفاصلة في الـJSON
    if (cur.length && (cur.length >= MAX_PART_TERMS || bytes + b > MAX_PART_BYTES)) { chunks.push(cur); cur = []; bytes = 0; }
    cur.push(t); bytes += b;
  }
  if (cur.length) chunks.push(cur);
  return chunks;
}

// لينك المشاركة: القايمة بتيجي جاهزة من اللي بينادي (lists.js)، ومفيش أي await قبل navigator.share.
// iOS بيفقد صلاحية الدوس بعد أي await، فالنداء لازم يكون في نفس دوسة المستخدم وإلا بترمي NotAllowedError.
export function shareListLink(l) {
  if (!l || !Array.isArray(l.terms)) { toast(tr('imp.share_failed'), 'error', 5000); return; }
  if (!l.terms.length) { toast(tr('imp.empty_list'), 'info'); return; }
  const base = location.origin + location.pathname + '#/import?d=';
  const chunks = chunkTerms(l.terms);
  const parts = chunks.length;
  const links = chunks.map((c, i) => base + enc(parts > 1 ? { n: l.name, t: c, p: i + 1, o: parts } : { n: l.name, t: c }));
  const head = tr('imp.share_text', { name: l.name, n: l.terms.length });
  const text = parts === 1 ? head + '\n' + links[0]
    : head + '\n' + links.map((u, i) => tr('imp.share_part', { i: num(i + 1), o: num(parts) }) + '\n' + u).join('\n');
  if (parts > 1) toast(tr('imp.split_note', { o: num(parts) }), 'info', 3000);
  // ١) المشاركة الأصلية على طول، قبل أي عمل تاني.
  if (navigator.share) {
    try {
      const p = navigator.share(parts === 1 ? { title: l.name, text: head, url: links[0] } : { title: l.name, text });
      if (p && p.then) p.then(() => {}, (e) => {
        if (e && e.name === 'AbortError') { toast(tr('imp.share_canceled'), 'info'); return; } // المستخدم قفل شيت المشاركة بنفسه
        copyFallback(text);
      });
      return;
    } catch (e) {
      if (e && e.name === 'AbortError') { toast(tr('imp.share_canceled'), 'info'); return; }
    }
  }
  copyFallback(text);
}

// النسخ كمان محتاج صلاحية دوس، فبنجربه على طول وبعدين بنقول النتيجة بصراحة — مفيش رجوع صامت.
function copyFallback(text) {
  const ok = () => toast(tr('imp.copied'), 'success');
  const fail = () => { toast(tr('imp.copy_failed'), 'error', 6000); try { prompt(tr('imp.copy_prompt'), text); } catch { /* ignore */ } };
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(ok, fail);
    else fail();
  } catch { fail(); }
}

export async function render(host, { params }) {
  const d = dec(params.d || ''); host.append(h('h1', {}, [icon('share'), tr('imp.title')]));
  const name = d && typeof d.n === 'string' ? d.n.replace(/[<>]/g, '').trim().slice(0, 60) : '';
  const terms = d && Array.isArray(d.t) ? [...new Set(d.t.map((x) => normalizeTerm(String(x).slice(0, TERM_MAX))).filter(Boolean))] : [];
  const pi = d ? Number(d.p) : 0; const po = d ? Number(d.o) : 0;
  // جزء من قايمة مقسومة: بنسميه باسم القايمة + رقم الجزء، عشان اللي يستوردها يعرف إن فيه أجزاء تانية.
  const listName = pi > 0 && po > 1 ? tr('imp.part_name', { name, i: num(pi), o: num(po) }) : name;
  if (!name || !terms.length) { host.append(notice(tr('imp.bad_link'), 'error'), h('a', { class: 'btn', href: '#/lists' }, tr('dict.back_lists'))); return; }
  host.append(h('div', { class: 'card' }, h('h2', {}, listName), h('p', { class: 'muted' }, tr('imp.count', { n: terms.length })), h('p', {}, terms.slice(0, 40).join(', ') + (terms.length > 40 ? '…' : '')),
    h('button', { class: 'btn primary wide big', onclick: async (e) => {
      const btn = e.currentTarget; btn.disabled = true;
      try {
        const l = await createList(listName);
        const added = Number(await addTermsToList(l.id, terms)) || 0;
        // لو دخل جزء بس، بنقول الأرقام بالظبط بدل ما نوعد بحاجة مش حصلت.
        if (added && added < terms.length) toast(tr('err.partial_add', { n: num(added), m: num(terms.length) }), 'error', 6000);
        else if (!added) toast(tr('err.add_failed'), 'error', 6000);
        else toast(tr('imp.added'), 'success');
        location.hash = '#/list/' + l.id;
        import('../../services/autoMeaning.js').then((m) => m.fillMeanings(terms)).catch(() => {});
      } catch { toast(tr('err.add_failed'), 'error', 6000); btn.disabled = false; }
    } }, tr('imp.add_to_mine'))));
}
