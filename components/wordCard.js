import { icon, dot } from './icons.js';
import { h, ar, clear, spinner, notice } from '../js/dom.js';
import { speak, prewarm, listenSupported, listenOnce, pronScore, langFor } from '../services/speechService.js';
import { TYPE_LABELS } from '../services/phraseClassifier.js';
import { arNum } from '../js/utils.js';
import { fillArabic, saveEntry, lookupWord } from '../services/dictionaryService.js';
import { findMainImage, searchPhotos, meaningHint, saveImageLocally, saveBlobLocally, getMainImageUrl, getSavedImageBlobUrl, placeholderImage } from '../services/imageService.js';
import { generateAiImage, buildAiPrompt, aiSeed } from '../services/aiImageService.js';
import { isOnline } from '../services/network.js';
import { getSettings, saveSettings, getNote, saveNote, getContexts, removeContext, sentencesWith, listsContaining, getState, setStatus, bus, fmtDue, kvGet, kvSet } from '../js/store.js';
import { dbAll } from '../js/db.js';
import { openAddToList } from './addToList.js';
import { isSensitiveTerm } from '../data/sensitive.js';
import { openModal } from './modal.js';
import { toast } from './toast.js';
import { practiceBlock } from './practice.js';

// Parts of speech come from the dictionary data in English.
const POS_AR = { noun: 'اسم', verb: 'فعل', adjective: 'صفة', adverb: 'ظرف', pronoun: 'ضمير', preposition: 'حرف جر', conjunction: 'حرف ربط', interjection: 'تعجب', determiner: 'أداة', numeral: 'عدد', phrase: 'عبارة', idiom: 'تعبير', 'phrasal verb': 'فعل مركب', 'auxiliary verb': 'فعل مساعد' };
const posAr = (p) => POS_AR[String(p || '').toLowerCase().trim()] || p || '';

// Some stored definitions were saved cut off ("…without being incaut"). When one shows up, fetch the
// word again and replace the clipped text with the full sentence.
async function repairClipped(entry) {
  if (!isOnline()) return false;
  const clipped = entry.meanings.filter((m) => m.def_en && m.def_en.trim().length >= 80 && !/[.!?;:»"')]$/.test(m.def_en.trim()));
  if (!clipped.length) return false;
  try {
    const fresh = await lookupWord(entry.term);
    if (!fresh || !fresh.meanings || !fresh.meanings.length) return false;
    let changed = false;
    for (const bad of clipped) {
      const same = fresh.meanings.find((m) => m.pos === bad.pos && m.def_en && m.def_en.length > bad.def_en.length);
      const any = same || fresh.meanings.find((m) => m.def_en && m.def_en.length > bad.def_en.length);
      if (any) { bad.def_en = any.def_en; changed = true; }
    }
    if (changed) await saveEntry(entry);
    return changed;
  } catch { return false; }
}
export function renderWordCard(entry, { compact = false, enrich = null } = {}) {
  const root = h('article', { class: 'card word-card', 'aria-label': 'كارت الكلمة: ' + entry.term });
  let showAll = false; let accent = 'us'; let imgUrl = null; let translated = false; let practiceEl = null; let myPhoto = null;
  getSettings().then((s) => { accent = s.accent; draw(); prewarm(entry.term, accent, entry.audio || {}); });
  const onSet = () => { if (!root.isConnected) return bus.removeEventListener('change', onSet); getSettings().then((s) => { if (s.accent !== accent) { accent = s.accent; draw(); } }); }; bus.addEventListener('change', onSet);

  const blockedImg = isSensitiveTerm(entry.term);
  async function ensureImage() {
    if (blockedImg) { imgUrl = null; myPhoto = null; return; }
    const mp = null; myPhoto = null; // قفل طارئ: بنعرض الخريطة المنسّقة بس if (mp) { imgUrl = mp; draw(); return; }
    const stale = entry.mainImage && !entry.mainImage.chosen && entry.mainImage.v !== 2; // picked by the older, less accurate search
    if ((!entry.mainImage || stale) && isOnline() && (entry.imageV !== 2 || (!entry.mainImage && (!entry.aiFailedAt || Date.now() - entry.aiFailedAt > 600000)))) {
      entry.imageV = 2;
      try {
        const found = await findMainImage(entry.term, (entry.meanings[0]?.pos || 'noun').toLowerCase());
        if (found) { found.v = 2; try { await saveImageLocally(entry.term, found.url, { credit: found.credit }); } catch { /* still usable online */ } entry.mainImage = found; }
        else if (stale) entry.mainImage = null;
        if (false && !found && !entry.mainImage && (!entry.aiFailedAt || Date.now() - entry.aiFailedAt > 600000) && entry.meanings[0]) { // no verified photo: one automatic AI picture, cached per word + meaning
          const m0 = entry.meanings[0]; const r = await generateAiImage(buildAiPrompt(entry.term, m0.pos, m0.def_en), null, aiSeed(entry.term, m0.pos, m0.def_en)).catch(() => ({ ok: false }));
          if (r.ok && r.blob) { await saveBlobLocally(entry.term, r.image, r.blob, { ai: true, credit: 'مولّدة بـAI' }); entry.mainImage = { url: r.image, credit: 'مولّدة بـAI', source: 'ai', v: 2 }; entry.aiFailedAt = 0; } else entry.aiFailedAt = Date.now();
        }
      } catch { /* keep what we have; placeholder is shown if nothing */ }
      await saveEntry(entry);
    }
    imgUrl = (await getMainImageUrl(entry)) || null; draw();
  }

  function pickMyPhoto() {
    const inp = h('input', { type: 'file', accept: 'image/*', style: 'display:none' }); document.body.append(inp);
    inp.addEventListener('change', async () => {
      const f = inp.files?.[0]; inp.remove(); if (!f) return;
      try {
        const url = URL.createObjectURL(f); const img = new Image(); await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = url; });
        const k = Math.min(1, 600 / Math.max(img.naturalWidth, img.naturalHeight)); const c = document.createElement('canvas'); c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
        await kvSet('photo:' + entry.term, c.toDataURL('image/jpeg', 0.82)); toast('صورتك اتحفظت للكلمة دي.', 'success'); ensureImage();
      } catch { toast('مقدرتش أستخدم الصورة دي. جرب صورة تانية.', 'error'); }
    });
    inp.click();
  }
  function listenButtons() {
    const set = async (a) => { accent = a; await saveSettings({ accent: a }); speak(entry.term, a, entry.audio); draw(); };
    return h('div', { class: 'row gap wrap', role: 'group', 'aria-label': 'النطق' },
      h('button', { class: 'btn primary', 'aria-label': 'اسمع النطق', onclick: () => { if (!speak(entry.term, accent, entry.audio)) toast('النطق مش مدعوم في المتصفح ده.', 'error'); } }, [icon('volume'), 'اسمع']),
      sayItButton(),
      h('button', { class: 'btn pill', 'aria-pressed': accent === 'us', onclick: () => set('us') }, 'أمريكي'),
      h('button', { class: 'btn pill', 'aria-pressed': accent === 'uk', onclick: () => set('uk') }, 'بريطاني'),
      h('button', { class: 'btn pill', 'aria-pressed': accent === 'au', onclick: () => set('au') }, 'أسترالي'),
      h('button', { class: 'btn pill', 'aria-pressed': accent === 'in', onclick: () => set('in') }, 'هندي'));
  }

  function sayItButton() {
    if (!listenSupported()) return null; // no speech recognition in this browser: hide rather than show a dead button
    let busy = false;
    return h('button', { class: 'btn', 'aria-label': 'قول الكلمة وخد درجة على نطقك', onclick: async (e) => {
      if (busy) return; busy = true; const btn = e.currentTarget; const old = btn.textContent; btn.textContent = 'بسمع…'; btn.disabled = true;
      try {
        const alts = await listenOnce(langFor(accent));
        const score = pronScore(entry.term, alts);
        const heard = alts[0]?.transcript ? ` (heard: "${alts[0].transcript}")` : '';
        if (score >= 85) toast(`نطقك ممتاز! ${score}%${heard}`, 'success');
        else if (score >= 60) toast(`حلو، كمّل! ${score}%${heard}`, 'success');
        else if (score >= 40) toast(`قريب! ${score}%${heard}. المتعرّف مش متأكد، جرب مرة كمان.`, 'warn');
        else toast(`${score}%${heard}. اسمعها وجرب تاني.`, 'warn');
      } catch (err) {
        if (err.message === 'not-allowed') toast('الميكروفون متقفل. اسمح بيه من إعدادات المتصفح وجرب تاني.', 'error');
        else if (err.message === 'no-speech') toast('مسمعتش حاجة. جرب تاني بصوت أعلى شوية.', 'warn');
        else toast('فحص النطق مش متاح دلوقتي.', 'error');
      } finally { busy = false; btn.disabled = false; btn.textContent = old; }
    } }, [icon('mic'), 'قولها']);
  }

  const CRUDE = /f+u+c+k|shit|cunt|\bdick|\bcock|pussy|bitch|bastard|\bass(hole)?\b|\barse|piss|whore|slut|prick|twat|wank|bollock|nigg|\bfag|retard|bugger/i;
  function meaningBlock(m, i) {
    const isFirst = m === (entry.meanings.find((x) => x.common) || entry.meanings[0]); // its Arabic + English are already in the summary above
    return h('section', { class: 'meaning', 'aria-label': 'المعنى ' + (i + 1) },
      h('div', { class: 'meaning-head' }, h('h3', {}, 'المعنى ' + (i + 1)), h('span', { class: 'badge' }, posAr(m.pos)), i > 0 ? h('span', { class: 'badge diff' }, 'معنى مختلف') : null),
      isFirst ? null : (m.short_ar ? h('div', { class: 'short-ar' }, ar(m.short_ar)) : h('div', { class: 'muted small' }, entry.arV === 2 ? 'مفيش ترجمة عربية موثوقة للمعنى ده.' : 'المعنى العربي مش متاح لسه.')),
      (isFirst || !m.def_en) ? null : h('p', { class: 'en-def' }, h('span', { class: 'lbl' }, 'الإنجليزي'), m.def_en),
      m.def_ar ? h('p', { class: 'ar-def' }, h('span', { class: 'lbl' }, 'العربية'), ar(m.def_ar)) : null,
      m.examples.length ? h('details', { class: 'examples fold' }, h('summary', {}, `أمثلة (${arNum(m.examples.length)})`), m.examples.map((ex) => h('div', { class: 'example' },
        h('button', { class: 'icon-btn', 'aria-label': 'اسمع المثال', onclick: () => speak(ex.en, accent, {}) }, icon('volume')),
        h('div', {}, h('div', { class: 'ex-en' }, ex.en), ex.ar ? h('div', { class: 'ex-ar' }, ar(ex.ar)) : null)))) : h('p', { class: 'muted small' }, 'مفيش مثال للمعنى ده.'),
      (() => { const syn = (m.synonyms || []).filter((x) => !CRUDE.test(x)); return syn.length ? h('p', { class: 'muted small' }, 'قريب منها: ' + syn.join('، ')) : null; })());
  }

  let repaired = false;
  function draw() {
    clear(root);
    const common = entry.meanings.filter((m) => m.common); const rest = entry.meanings.filter((m) => !m.common);
    const first = common[0] || entry.meanings[0];
    const pos = [...new Set(entry.meanings.map((m) => m.pos))].slice(0, 4);
    root.append(
      h('header', { class: 'wc-head' }, h('div', {}, h('h2', { class: 'word-title' }, entry.term),
        h('div', { class: 'row gap wrap' }, h('span', { class: 'badge type-' + entry.type }, TYPE_LABELS[entry.type] || 'كلمة'),
          entry.type === 'word' ? pos.map((p) => h('span', { class: 'badge' }, posAr(p))) : null,
          entry.phonetic ? h('span', { class: 'phonetic', 'aria-label': 'النطق الصوتي' }, entry.phonetic) : null)),
        h('a', { class: 'btn small', href: '#/word/' + encodeURIComponent(entry.term) }, 'افتح')),
      listenButtons(),
      // مفيش صورة = مفيش صندوق خالص (الصندوق الرمادي الفاضي كان بيبان كأنه صورة مكسورة).
      blockedImg ? h('p', { class: 'muted small no-img' }, 'مفيش صور للكلمة دي.') : imgUrl ? h('figure', { class: 'hero-img' }, h('img', { src: imgUrl, alt: 'صورة ' + entry.term, class: 'zoomable', title: 'دوس تكبّرها', onclick: () => openLightbox(imgUrl, entry.term, entry.mainImage?.credit) }),
        h('figcaption', { class: 'muted small' }, 'صورة: ' + ((entry.mainImage?.credit === 'AI generated' ? 'مولّدة بـAI' : entry.mainImage?.credit) || entry.mainImage?.source || ''))) : null,
      true ? null : (() => { const d = h('details', { class: 'more-menu pic-menu' }, h('summary', { class: 'link-btn' }, [icon('camera'), imgUrl ? 'غيّر الصورة' : 'ضيف صورة']),
        h('div', { class: 'menu' }, h('button', { type: 'button', onclick: () => { d.open = false; pickMyPhoto(); } }, [icon('image'), 'صورتي']),
          myPhoto ? h('button', { type: 'button', onclick: async () => { d.open = false; await kvSet('photo:' + entry.term, null); imgUrl = null; ensureImage(); } }, [icon('trash'), 'شيل صورتي']) : null,
          h('button', { type: 'button', onclick: () => { d.open = false; openGallery(entry, async () => { await kvSet('photo:' + entry.term, null); imgUrl = null; ensureImage(); }); } }, [icon('camera'), 'صور أكتر']),
          h('button', { type: 'button', onclick: () => { d.open = false; openAi(entry, async () => { await kvSet('photo:' + entry.term, null); imgUrl = null; ensureImage(); }); } }, [icon('sparkles'), 'صورة AI']))); return d; })(),
      first ? h('div', { class: 'summary' },
        first.short_ar ? h('div', { class: 'short-ar big' }, ar(first.short_ar)) : null,
        first.def_en ? h('p', { class: 'en-def' }, h('span', { class: 'lbl' }, 'الشرح بالإنجليزي'), first.def_en) : null,
        null) : null,
      entry.arabicPending && isOnline() ? h('p', { class: 'muted small' }, 'الترجمة العربية بتتحمل أو مش متاحة دلوقتي.') : null,
      common.map((m, i) => meaningBlock(m, i)),
      showAll ? rest.map((m, i) => meaningBlock(m, common.length + i)) : null,
      rest.length ? h('button', { class: 'btn wide', 'aria-expanded': showAll, onclick: async () => {
        showAll = !showAll; draw();
        if (showAll && isOnline() && rest.some((m) => !m.def_ar)) { await fillArabic(entry); await saveEntry(entry); draw(); }
      } }, showAll ? 'اخفي المعاني الزيادة' : `اعرض كل معاني القاموس (${arNum(rest.length)} كمان)`) : null,
      h('div', { class: 'actions-row' }, actionsBlock()),
      contextBlock(), seenBlock(), (practiceEl ||= practiceBlock(entry, accent)), noteBlock());
  }

  const statusHost = h('span', { class: 'row gap' });
  async function refreshStatus() {
    clear(statusHost); const inLists = await listsContaining(entry.term); if (!inLists.length) return;
    const st = await getState(entry.term); const learned = st?.status === 'learned';
    statusHost.append(h('span', { class: 'badge due-badge', id: 'due-badge' }, fmtDue(st)), h('button', { class: 'btn pill status ' + (learned ? 'learned' : 'learning'), 'aria-label': 'غيّر الحالة. دلوقتي ' + (learned ? 'متعلمة' : 'بتتعلم'),
      onclick: async () => { await setStatus(entry.term, learned ? 'learning' : 'learned'); } }, learned ? [dot('learned'), 'متعلمة'] : [dot('learning'), 'بتتعلم']));
  }
  const onBus = () => { if (root.isConnected) refreshStatus(); else bus.removeEventListener('change', onBus); };
  bus.addEventListener('change', onBus);

  function actionsBlock() {
    refreshStatus();
    return [h('button', { class: 'btn primary', onclick: () => openAddToList([entry.term]) }, [icon('star'), 'ضيف لقايمة']),
      h('a', { class: 'btn', href: '#/quiz?term=' + encodeURIComponent(entry.term) }, [icon('quiz'), 'تمرين على الكلمة دي']), statusHost];
  }
  function contextBlock() {
    const host = h('details', { class: 'card ctx-card fold', hidden: true, 'aria-label': 'من نصوصك' });
    async function draw() {
      const list = await getContexts(entry.term); clear(host); host.hidden = !list.length; if (!list.length) return;
      host.append(h('summary', {}, `جمللي (${list.length})`));
      for (const c of list) {
        const i = c.s.toLowerCase().indexOf(String(c.w).toLowerCase()); const line = i < 0 ? [c.s] : [c.s.slice(0, i), h('mark', {}, c.s.slice(i, i + c.w.length)), c.s.slice(i + c.w.length)];
        host.append(h('div', { class: 'example' }, h('button', { class: 'icon-btn', 'aria-label': 'اسمع الجملة', onclick: () => speak(c.s, accent, {}) }, icon('volume')), h('div', { class: 'ex-en grow' }, line),
          h('button', { class: 'icon-btn', 'aria-label': 'شيل الجملة دي', onclick: async () => { await removeContext(entry.term, c.s); draw(); } }, icon('x'))));
      }
    }
    draw(); return host;
  }
  // Where else he met this word: every sentence from his own texts that contains it.
  function seenBlock() {
    const host = h('details', { class: 'card ctx-card fold', hidden: true, 'aria-label': 'شفت الكلمة دي فين قبل كده' });
    async function draw() {
      const list = await sentencesWith(entry.term, 3); clear(host); host.hidden = !list.length; if (!list.length) return;
      host.append(h('summary', {}, 'شفتها في نصوصك (' + arNum(list.length) + ')'));
      host.append(h('p', { class: 'muted small' }, 'جمل من النصوص اللي انت لزقتها أو صوّرتها، فيها نفس الكلمة.'));
      for (const c of list) {
        const i = c.s.toLowerCase().indexOf(String(entry.term).toLowerCase());
        const line = i < 0 ? [c.s] : [c.s.slice(0, i), h('mark', {}, c.s.slice(i, i + entry.term.length)), c.s.slice(i + entry.term.length)];
        host.append(h('div', { class: 'example' }, h('button', { class: 'icon-btn', 'aria-label': 'اسمع الجملة', onclick: () => speak(c.s, accent, {}) }, icon('volume')), h('div', { class: 'ex-en grow', dir: 'ltr', lang: 'en' }, line)));
      }
    }
    draw().catch(() => {});
    return host;
  }
  function noteBlock() {
    const ta = h('textarea', { class: 'input', rows: 3, placeholder: 'اكتب ملاحظتك (اختياري)…', 'aria-label': 'ملاحظاتي عن ' + entry.term });
    const wrap = h('details', { class: 'notes' }, h('summary', {}, [icon('edit'), 'ملاحظاتي']), ta);
    getNote(entry.term).then((t) => { ta.value = t; if (t) wrap.open = true; });
    let timer; ta.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => saveNote(entry.term, ta.value), 400); });
    ta.addEventListener('blur', () => saveNote(entry.term, ta.value));
    return wrap;
  }
  draw(); ensureImage();
  // One repair pass for definitions that were stored cut off.
  repairClipped(entry).then((ok) => { if (ok) draw(); }).catch(() => {});
  if (enrich) enrich.then(() => { if (root.isConnected) draw(); });
  else if ((entry.arabicPending || entry.arV !== 2) && isOnline() && !translated) { translated = true; fillArabic(entry).then(async () => { await saveEntry(entry); if (root.isConnected) draw(); }); }
  return root;
}

async function openGallery(entry, onChanged) {
  const body = h('div', {}); const grid = h('div', { class: 'gallery' });
  const status = h('div', {});
  body.append(status, grid, h('h3', {}, 'الصور المحفوظة'), savedHost());
  function savedHost() { const el = h('div', { class: 'gallery', id: 'saved-gal' }); loadSaved(el); return el; }
  async function loadSaved(el) {
    const rows = (await dbAll('images')).filter((r) => r.term === entry.term && r.blob); clear(el);
    if (!rows.length) el.append(h('p', { class: 'muted' }, 'مفيش صور محفوظة لسه.'));
    for (const r of rows) el.append(h('button', { class: 'thumb-btn', 'aria-label': 'استخدم الصورة دي كصورة أساسية', onclick: async () => { entry.mainImage = { url: r.url, credit: r.credit || '', source: 'saved', chosen: true, v: 2 }; await saveEntry(entry); toast('اتظبطت كصورة أساسية.', 'success'); onChanged(); } }, h('img', { src: URL.createObjectURL(r.blob), alt: 'صورة محفوظة لـ ' + entry.term })));
  }
  openModal({ title: 'صور أكتر: ' + entry.term, body });
  if (!isOnline()) { status.append(notice('جلب صور جديدة محتاج نت. صورك المحفوظة موجودة تحت.', 'warn')); return; }
  status.append(spinner('بدوّر على صور…'));
  try {
    const photos = await searchPhotos(entry.term, { limit: 12, hint: meaningHint(entry.term, entry.meanings?.[0]?.def_en) }); clear(status);
    if (!photos.length) { status.append(notice('مفيش نتايج.')); return; }
    status.append(h('p', { class: 'muted small' }, 'الأقرب الأول. دوس على صورة تخليها الأساسية.'));
    for (const p of photos) grid.append(h('button', { class: 'thumb-btn', 'aria-label': 'استخدم الصورة دي (تصوير ' + p.credit + ')', onclick: async () => {
      if (p.download && /^https:/.test(p.download)) fetch(p.download).catch(() => {}); // Unsplash guideline: report the download
      let saved = true; try { await saveImageLocally(entry.term, p.url, { credit: p.credit }); } catch { saved = false; }
      entry.mainImage = { url: p.url, credit: p.credit, source: p.source, chosen: true, v: 2 }; await saveEntry(entry);
      toast(saved ? 'اتحفظت واتظبطت كصورة أساسية.' : 'اتظبطت كصورة أساسية (مش محفوظة أوفلاين).', 'success'); loadSaved(document.getElementById('saved-gal')); onChanged(); } }, h('img', { src: p.thumb, alt: 'صورة ' + entry.term, loading: 'lazy' })));
  } catch (e) { clear(status); status.append(notice(e.message, 'error')); }
}

async function openAi(entry, onChanged) {
  const body = h('div', {}); const out = h('div', {});
  const sel = h('select', { class: 'input', 'aria-label': 'أي معنى نوضّحه' }, entry.meanings.slice(0, 5).map((m, i) => h('option', { value: i }, `Meaning ${i + 1}: ${m.def_en.slice(0, 60)}`)));
  body.append(h('p', { class: 'muted' }, 'Create an AI picture for this meaning. It can take 10 to 40 seconds. The picture may not be perfect, so check it before using it.'), sel,
    h('button', { class: 'btn primary wide', onclick: async () => {
      clear(out); const spin = spinner('بجهز صورة AI… ممكن تاخد لحد دقيقة'); out.append(spin); const say = (t) => { const sp = spin.querySelector('span:not(.spin)'); if (sp) sp.textContent = t; };
      const m = entry.meanings[+sel.value];
      let r;
      try { r = await generateAiImage(buildAiPrompt(entry.term, m.pos, m.def_en), say, aiSeed(entry.term, m.pos, m.def_en)); }
      catch (e) { r = { ok: false, message: e.message }; }
      clear(out);
      if (!r.ok) { out.append(notice(r.message, 'warn')); return; }
      const shown = r.blob ? URL.createObjectURL(r.blob) : r.image;
      out.append(h('img', { src: shown, alt: 'صورة AI لـ ' + entry.term, class: 'ai-result' }),
        h('button', { class: 'btn', onclick: async () => { try { if (r.blob) await saveBlobLocally(entry.term, r.image, r.blob, { ai: true, credit: 'مولّدة بـAI' }); else await saveImageLocally(entry.term, r.image, { ai: true, credit: 'مولّدة بـAI' }); entry.mainImage = { url: r.image, credit: 'مولّدة بـAI', source: 'ai', chosen: true, v: 2 }; await saveEntry(entry); toast('اتحفظت كصورة أساسية.', 'success'); onChanged(); } catch { toast('مقدرتش أحفظ الصورة.', 'error'); } } }, 'خليها الصورة الأساسية'));
    } }, [icon('sparkles'), 'اعمل صورة']), out);
  openModal({ title: 'صورة AI: ' + entry.term, body });
}

function openLightbox(src, title, credit) {
  const prev = document.activeElement;
  const close = () => { overlay.remove(); document.removeEventListener('keydown', onKey); prev?.focus?.(); };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  const btn = h('button', { class: 'lb-close', type: 'button', 'aria-label': 'اقفل الصورة', onclick: (e) => { e.stopPropagation(); close(); } }, '\u2715');
  const overlay = h('div', { class: 'lightbox', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'صورة ' + title, onclick: close },
    btn, h('img', { src, alt: 'صورة ' + title }), h('div', { class: 'lb-cap' }, title + (credit ? ' \u00b7 ' + credit : '')));
  document.body.append(overlay); document.addEventListener('keydown', onKey); btn.focus();
}
