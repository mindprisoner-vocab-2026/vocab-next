import { icon, dot } from './icons.js';
import { h, ar, clear, spinner, notice } from '../js/dom.js';
import { speak, prewarm, listenSupported, listenOnce, pronScore, langFor } from '../services/speechService.js';
import { TYPE_LABELS } from '../services/phraseClassifier.js';
import { fillArabic, saveEntry } from '../services/dictionaryService.js';
import { findMainImage, searchPhotos, meaningHint, saveImageLocally, saveBlobLocally, getMainImageUrl, getSavedImageBlobUrl, placeholderImage } from '../services/imageService.js';
import { generateAiImage, buildAiPrompt, aiSeed } from '../services/aiImageService.js';
import { isOnline } from '../services/network.js';
import { getSettings, saveSettings, getNote, saveNote, getContexts, removeContext, listsContaining, getState, setStatus, bus, fmtDue, kvGet, kvSet } from '../js/store.js';
import { dbAll } from '../js/db.js';
import { openAddToList } from './addToList.js';
import { openModal } from './modal.js';
import { toast } from './toast.js';
import { practiceBlock } from './practice.js';

export function renderWordCard(entry, { compact = false, enrich = null } = {}) {
  const root = h('article', { class: 'card word-card', 'aria-label': 'Word card: ' + entry.term });
  let showAll = false; let accent = 'us'; let imgUrl = null; let translated = false; let practiceEl = null; let myPhoto = null;
  getSettings().then((s) => { accent = s.accent; draw(); prewarm(entry.term, accent, entry.audio || {}); });
  const onSet = () => { if (!root.isConnected) return bus.removeEventListener('change', onSet); getSettings().then((s) => { if (s.accent !== accent) { accent = s.accent; draw(); } }); }; bus.addEventListener('change', onSet);

  async function ensureImage() {
    const mp = await kvGet('photo:' + entry.term); myPhoto = mp || null; if (mp) { imgUrl = mp; draw(); return; }
    const stale = entry.mainImage && !entry.mainImage.chosen && entry.mainImage.v !== 2; // picked by the older, less accurate search
    if ((!entry.mainImage || stale) && isOnline() && (entry.imageV !== 2 || (!entry.mainImage && (!entry.aiFailedAt || Date.now() - entry.aiFailedAt > 600000)))) {
      entry.imageV = 2;
      try {
        const found = await findMainImage(entry.term, (entry.meanings[0]?.pos || 'noun').toLowerCase());
        if (found) { found.v = 2; try { await saveImageLocally(entry.term, found.url, { credit: found.credit }); } catch { /* still usable online */ } entry.mainImage = found; }
        else if (stale) entry.mainImage = null;
        if (!found && !entry.mainImage && (!entry.aiFailedAt || Date.now() - entry.aiFailedAt > 600000) && entry.meanings[0]) { // no verified photo: one automatic AI picture, cached per word + meaning
          const m0 = entry.meanings[0]; const r = await generateAiImage(buildAiPrompt(entry.term, m0.pos, m0.def_en), null, aiSeed(entry.term, m0.pos, m0.def_en)).catch(() => ({ ok: false }));
          if (r.ok && r.blob) { await saveBlobLocally(entry.term, r.image, r.blob, { ai: true, credit: 'AI generated' }); entry.mainImage = { url: r.image, credit: 'AI generated', source: 'ai', v: 2 }; entry.aiFailedAt = 0; } else entry.aiFailedAt = Date.now();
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
        await kvSet('photo:' + entry.term, c.toDataURL('image/jpeg', 0.82)); toast('Your photo is saved for this word.', 'success'); ensureImage();
      } catch { toast('Could not use that picture. Try another one.', 'error'); }
    });
    inp.click();
  }
  function listenButtons() {
    const set = async (a) => { accent = a; await saveSettings({ accent: a }); speak(entry.term, a, entry.audio); draw(); };
    return h('div', { class: 'row gap wrap', role: 'group', 'aria-label': 'Pronunciation' },
      h('button', { class: 'btn primary', 'aria-label': 'Listen to pronunciation', onclick: () => { if (!speak(entry.term, accent, entry.audio)) toast('Speech is not supported in this browser.', 'error'); } }, [icon('volume'), 'Listen']),
      sayItButton(),
      h('button', { class: 'btn pill', 'aria-pressed': accent === 'us', onclick: () => set('us') }, 'American'),
      h('button', { class: 'btn pill', 'aria-pressed': accent === 'uk', onclick: () => set('uk') }, 'British'),
      h('button', { class: 'btn pill', 'aria-pressed': accent === 'au', onclick: () => set('au') }, 'Australian'),
      h('button', { class: 'btn pill', 'aria-pressed': accent === 'in', onclick: () => set('in') }, 'Indian'));
  }

  function sayItButton() {
    if (!listenSupported()) return null; // no speech recognition in this browser: hide rather than show a dead button
    let busy = false;
    return h('button', { class: 'btn', 'aria-label': 'Say the word and get a pronunciation score', onclick: async (e) => {
      if (busy) return; busy = true; const btn = e.currentTarget; const old = btn.textContent; btn.textContent = 'Listening…'; btn.disabled = true;
      try {
        const alts = await listenOnce(langFor(accent));
        const score = pronScore(entry.term, alts);
        const heard = alts[0]?.transcript ? ` (heard: "${alts[0].transcript}")` : '';
        if (score >= 85) toast(`Excellent pronunciation! ${score}%${heard}`, 'success');
        else if (score >= 60) toast(`Good, keep going! ${score}%${heard}`, 'success');
        else if (score >= 40) toast(`Close! ${score}%${heard}. The recognizer was not fully sure, try once more.`, 'warn');
        else toast(`${score}%${heard}. Listen to it and try again.`, 'warn');
      } catch (err) {
        if (err.message === 'not-allowed') toast('The microphone is blocked. Allow it in the browser settings and try again.', 'error');
        else if (err.message === 'no-speech') toast('I did not hear anything. Try again a little louder.', 'warn');
        else toast('Pronunciation check is not available right now.', 'error');
      } finally { busy = false; btn.disabled = false; btn.textContent = old; }
    } }, [icon('mic'), 'Say it']);
  }

  const CRUDE = /f+u+c+k|shit|cunt|\bdick|\bcock|pussy|bitch|bastard|\bass(hole)?\b|\barse|piss|whore|slut|prick|twat|wank|bollock|nigg|\bfag|retard|bugger/i;
  function meaningBlock(m, i) {
    const isFirst = m === (entry.meanings.find((x) => x.common) || entry.meanings[0]); // its Arabic + English are already in the summary above
    return h('section', { class: 'meaning', 'aria-label': 'Meaning ' + (i + 1) },
      h('div', { class: 'meaning-head' }, h('h3', {}, 'Meaning ' + (i + 1)), h('span', { class: 'badge' }, m.pos), i > 0 ? h('span', { class: 'badge diff' }, 'Different meaning') : null),
      isFirst ? null : (m.short_ar ? h('div', { class: 'short-ar' }, ar(m.short_ar)) : h('div', { class: 'muted small' }, entry.arV === 2 ? 'No reliable Arabic for this meaning.' : 'Arabic meaning not available yet.')),
      isFirst ? null : h('p', { class: 'en-def' }, h('span', { class: 'lbl' }, 'English'), m.def_en),
      m.def_ar ? h('p', { class: 'ar-def' }, h('span', { class: 'lbl' }, 'العربية'), ar(m.def_ar)) : null,
      m.examples.length ? h('details', { class: 'examples fold' }, h('summary', {}, `Examples (${m.examples.length})`), m.examples.map((ex) => h('div', { class: 'example' },
        h('button', { class: 'icon-btn', 'aria-label': 'Listen to example', onclick: () => speak(ex.en, accent, {}) }, icon('volume')),
        h('div', {}, h('div', { class: 'ex-en' }, ex.en), ex.ar ? h('div', { class: 'ex-ar' }, ar(ex.ar)) : null)))) : h('p', { class: 'muted small' }, 'No example available for this meaning.'),
      (() => { const syn = (m.synonyms || []).filter((x) => !CRUDE.test(x)); return syn.length ? h('p', { class: 'muted small' }, 'Similar: ' + syn.join(', ')) : null; })());
  }

  function draw() {
    clear(root);
    const common = entry.meanings.filter((m) => m.common); const rest = entry.meanings.filter((m) => !m.common);
    const first = common[0] || entry.meanings[0];
    const pos = [...new Set(entry.meanings.map((m) => m.pos))].slice(0, 4);
    root.append(
      h('header', { class: 'wc-head' }, h('div', {}, h('h2', { class: 'word-title' }, entry.term),
        h('div', { class: 'row gap wrap' }, h('span', { class: 'badge type-' + entry.type }, TYPE_LABELS[entry.type] || 'Word'),
          entry.type === 'word' ? pos.map((p) => h('span', { class: 'badge' }, p)) : null,
          entry.phonetic ? h('span', { class: 'phonetic', 'aria-label': 'Phonetic transcription' }, entry.phonetic) : null)),
        h('a', { class: 'btn small', href: '#/word/' + encodeURIComponent(entry.term) }, 'Open')),
      listenButtons(),
      h('figure', { class: 'hero-img' }, h('img', { src: imgUrl || placeholderImage(entry.term), alt: 'Picture for ' + entry.term, class: imgUrl ? 'zoomable' : '', title: imgUrl ? 'Tap to enlarge' : '', onclick: imgUrl ? () => openLightbox(imgUrl, entry.term, entry.mainImage?.credit) : null }),
        h('figcaption', { class: 'muted small' }, imgUrl && entry.mainImage ? 'Photo: ' + (entry.mainImage.credit || entry.mainImage.source || '') : (isOnline() ? 'No photo found for this word yet.' : 'Offline: photos need a connection.'))),
      (() => { const d = h('details', { class: 'more-menu pic-menu' }, h('summary', { class: 'link-btn' }, [icon('camera'), 'Change picture']),
        h('div', { class: 'menu' }, h('button', { type: 'button', onclick: () => { d.open = false; pickMyPhoto(); } }, [icon('image'), 'My photo']),
          myPhoto ? h('button', { type: 'button', onclick: async () => { d.open = false; await kvSet('photo:' + entry.term, null); imgUrl = null; ensureImage(); } }, [icon('trash'), 'Remove my photo']) : null,
          h('button', { type: 'button', onclick: () => { d.open = false; openGallery(entry, async () => { await kvSet('photo:' + entry.term, null); imgUrl = null; ensureImage(); }); } }, [icon('camera'), 'More photos']),
          h('button', { type: 'button', onclick: () => { d.open = false; openAi(entry, async () => { await kvSet('photo:' + entry.term, null); imgUrl = null; ensureImage(); }); } }, [icon('sparkles'), 'AI image']))); return d; })(),
      first ? h('div', { class: 'summary' },
        first.short_ar ? h('div', { class: 'short-ar big' }, ar(first.short_ar)) : null,
        h('p', { class: 'en-def' }, h('span', { class: 'lbl' }, 'English Explanation'), first.def_en),
        null) : null,
      entry.arabicPending && isOnline() ? h('p', { class: 'muted small' }, 'Arabic translation is loading or temporarily unavailable.') : null,
      common.map((m, i) => meaningBlock(m, i)),
      showAll ? rest.map((m, i) => meaningBlock(m, common.length + i)) : null,
      rest.length ? h('button', { class: 'btn wide', 'aria-expanded': showAll, onclick: async () => {
        showAll = !showAll; draw();
        if (showAll && isOnline() && rest.some((m) => !m.def_ar)) { await fillArabic(entry); await saveEntry(entry); draw(); }
      } }, showAll ? 'Hide extra meanings' : `Show all dictionary meanings (${rest.length} more)`) : null,
      h('div', { class: 'actions-row' }, actionsBlock()),
      contextBlock(), (practiceEl ||= practiceBlock(entry, accent)), noteBlock());
  }

  const statusHost = h('span', { class: 'row gap' });
  async function refreshStatus() {
    clear(statusHost); const inLists = await listsContaining(entry.term); if (!inLists.length) return;
    const st = await getState(entry.term); const learned = st?.status === 'learned';
    statusHost.append(h('span', { class: 'badge due-badge', id: 'due-badge' }, fmtDue(st)), h('button', { class: 'btn pill status ' + (learned ? 'learned' : 'learning'), 'aria-label': 'Change status. Currently ' + (learned ? 'Learned' : 'Learning'),
      onclick: async () => { await setStatus(entry.term, learned ? 'learning' : 'learned'); } }, learned ? [dot('learned'), 'Learned'] : [dot('learning'), 'Learning']));
  }
  const onBus = () => { if (root.isConnected) refreshStatus(); else bus.removeEventListener('change', onBus); };
  bus.addEventListener('change', onBus);

  function actionsBlock() {
    refreshStatus();
    return [h('button', { class: 'btn primary', onclick: () => openAddToList([entry.term]) }, [icon('star'), 'Add to List']),
      h('a', { class: 'btn', href: '#/quiz?term=' + encodeURIComponent(entry.term) }, [icon('quiz'), 'Quiz this word']), statusHost];
  }
  function contextBlock() {
    const host = h('details', { class: 'card ctx-card fold', hidden: true, 'aria-label': 'From your texts' });
    async function draw() {
      const list = await getContexts(entry.term); clear(host); host.hidden = !list.length; if (!list.length) return;
      host.append(h('summary', {}, `My sentences (${list.length})`));
      for (const c of list) {
        const i = c.s.toLowerCase().indexOf(String(c.w).toLowerCase()); const line = i < 0 ? [c.s] : [c.s.slice(0, i), h('mark', {}, c.s.slice(i, i + c.w.length)), c.s.slice(i + c.w.length)];
        host.append(h('div', { class: 'example' }, h('button', { class: 'icon-btn', 'aria-label': 'Listen to sentence', onclick: () => speak(c.s, accent, {}) }, icon('volume')), h('div', { class: 'ex-en grow' }, line),
          h('button', { class: 'icon-btn', 'aria-label': 'Remove this sentence', onclick: async () => { await removeContext(entry.term, c.s); draw(); } }, icon('x'))));
      }
    }
    draw(); return host;
  }
  function noteBlock() {
    const ta = h('textarea', { class: 'input', rows: 3, placeholder: 'Write a personal note (optional)…', 'aria-label': 'My Notes for ' + entry.term });
    const wrap = h('details', { class: 'notes' }, h('summary', {}, [icon('edit'), 'My Notes']), ta);
    getNote(entry.term).then((t) => { ta.value = t; if (t) wrap.open = true; });
    let timer; ta.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => saveNote(entry.term, ta.value), 400); });
    ta.addEventListener('blur', () => saveNote(entry.term, ta.value));
    return wrap;
  }
  draw(); ensureImage();
  if (enrich) enrich.then(() => { if (root.isConnected) draw(); });
  else if ((entry.arabicPending || entry.arV !== 2) && isOnline() && !translated) { translated = true; fillArabic(entry).then(async () => { await saveEntry(entry); if (root.isConnected) draw(); }); }
  return root;
}

async function openGallery(entry, onChanged) {
  const body = h('div', {}); const grid = h('div', { class: 'gallery' });
  const status = h('div', {});
  body.append(status, grid, h('h3', {}, 'Saved photos'), savedHost());
  function savedHost() { const el = h('div', { class: 'gallery', id: 'saved-gal' }); loadSaved(el); return el; }
  async function loadSaved(el) {
    const rows = (await dbAll('images')).filter((r) => r.term === entry.term && r.blob); clear(el);
    if (!rows.length) el.append(h('p', { class: 'muted' }, 'No saved photos yet.'));
    for (const r of rows) el.append(h('button', { class: 'thumb-btn', 'aria-label': 'Use this saved photo as the main picture', onclick: async () => { entry.mainImage = { url: r.url, credit: r.credit || '', source: 'saved', chosen: true, v: 2 }; await saveEntry(entry); toast('Set as main photo.', 'success'); onChanged(); } }, h('img', { src: URL.createObjectURL(r.blob), alt: 'Saved photo of ' + entry.term })));
  }
  openModal({ title: 'More Photos: ' + entry.term, body });
  if (!isOnline()) { status.append(notice('Finding new photos needs an internet connection. Your saved photos are still available below.', 'warn')); return; }
  status.append(spinner('Finding photos...'));
  try {
    const photos = await searchPhotos(entry.term, { limit: 12, hint: meaningHint(entry.term, entry.meanings?.[0]?.def_en) }); clear(status);
    if (!photos.length) { status.append(notice('No results found.')); return; }
    status.append(h('p', { class: 'muted small' }, 'Best matches first. Tap a photo to use it as the main picture.'));
    for (const p of photos) grid.append(h('button', { class: 'thumb-btn', 'aria-label': 'Use this photo (by ' + p.credit + ')', onclick: async () => {
      if (p.download && /^https:/.test(p.download)) fetch(p.download).catch(() => {}); // Unsplash guideline: report the download
      let saved = true; try { await saveImageLocally(entry.term, p.url, { credit: p.credit }); } catch { saved = false; }
      entry.mainImage = { url: p.url, credit: p.credit, source: p.source, chosen: true, v: 2 }; await saveEntry(entry);
      toast(saved ? 'Saved and set as main photo.' : 'Set as main photo (not saved offline).', 'success'); loadSaved(document.getElementById('saved-gal')); onChanged(); } }, h('img', { src: p.thumb, alt: 'Photo for ' + entry.term, loading: 'lazy' })));
  } catch (e) { clear(status); status.append(notice(e.message, 'error')); }
}

async function openAi(entry, onChanged) {
  const body = h('div', {}); const out = h('div', {});
  const sel = h('select', { class: 'input', 'aria-label': 'Which meaning to illustrate' }, entry.meanings.slice(0, 5).map((m, i) => h('option', { value: i }, `Meaning ${i + 1}: ${m.def_en.slice(0, 60)}`)));
  body.append(h('p', { class: 'muted' }, 'Create an AI picture for this meaning. It can take 10 to 40 seconds. The picture may not be perfect, so check it before using it.'), sel,
    h('button', { class: 'btn primary wide', onclick: async () => {
      clear(out); const spin = spinner('Generating AI image… this can take up to a minute'); out.append(spin); const say = (t) => { const sp = spin.querySelector('span:not(.spin)'); if (sp) sp.textContent = t; };
      const m = entry.meanings[+sel.value];
      let r;
      try { r = await generateAiImage(buildAiPrompt(entry.term, m.pos, m.def_en), say, aiSeed(entry.term, m.pos, m.def_en)); }
      catch (e) { r = { ok: false, message: e.message }; }
      clear(out);
      if (!r.ok) { out.append(notice(r.message, 'warn')); return; }
      const shown = r.blob ? URL.createObjectURL(r.blob) : r.image;
      out.append(h('img', { src: shown, alt: 'AI image for ' + entry.term, class: 'ai-result' }),
        h('button', { class: 'btn', onclick: async () => { try { if (r.blob) await saveBlobLocally(entry.term, r.image, r.blob, { ai: true, credit: 'AI generated' }); else await saveImageLocally(entry.term, r.image, { ai: true, credit: 'AI generated' }); entry.mainImage = { url: r.image, credit: 'AI generated', source: 'ai', chosen: true, v: 2 }; await saveEntry(entry); toast('Saved as main picture.', 'success'); onChanged(); } catch { toast('Could not save the image.', 'error'); } } }, 'Use as main picture'));
    } }, [icon('sparkles'), 'Generate']), out);
  openModal({ title: 'AI Image: ' + entry.term, body });
}

function openLightbox(src, title, credit) {
  const prev = document.activeElement;
  const close = () => { overlay.remove(); document.removeEventListener('keydown', onKey); prev?.focus?.(); };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  const btn = h('button', { class: 'lb-close', type: 'button', 'aria-label': 'Close picture', onclick: (e) => { e.stopPropagation(); close(); } }, '\u2715');
  const overlay = h('div', { class: 'lightbox', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Picture of ' + title, onclick: close },
    btn, h('img', { src, alt: 'Picture of ' + title }), h('div', { class: 'lb-cap' }, title + (credit ? ' \u00b7 ' + credit : '')));
  document.body.append(overlay); document.addEventListener('keydown', onKey); btn.focus();
}
