// Practice tools on the word card: sentence check, pronunciation compare; plus the list "Listen mode".
import { icon } from './icons.js';
import { h, clear } from '../js/dom.js';
import { speak, say as sayTts, prewarm } from '../services/speechService.js';
import { stop as busStop, registerAudio } from '../services/audioBus.js';
import { lemmaCandidates } from '../services/lemma.js';
import { isOnline } from '../services/network.js';
import { arNum, iso } from '../js/utils.js';
import { kUrl } from '../services/proxy.js';
import { t as tr } from '../js/i18n.js';
import { shownDef } from '../js/quizSenses.js';
import { langOf, accentOf } from '../services/wordLang.js';
import { saveProofreadCards } from '../services/sentenceCards.js';
import { toast } from './toast.js';

const words = (s) => (String(s).toLowerCase().match(/[a-z]+(?:'[a-z]+)?/g) || []);
function usesTerm(sentence, term) {
  const parts = words(term); const toks = words(sentence); if (!parts.length) return false;
  const forms = (w) => new Set([w, ...lemmaCandidates(w)]);
  const tokForms = toks.map(forms);
  if (parts.length === 1) { const p = parts[0]; const stem = p.endsWith('e') ? p.slice(0, -1) : p; return tokForms.some((f) => f.has(p)) || toks.some((t) => t.length >= p.length && t.startsWith(stem) && t.length - stem.length <= 4); }
  return parts.every((p) => { const stem = p.length > 4 ? p.slice(0, -1) : p; return toks.some((t) => t === p || t.startsWith(stem)); });
}
// LanguageTool answers in English. Map the issue types people actually hit to one short Arabic line.
const LT_KIND = { spelling: tr('pq.1'), misspelling: tr('pq.1'), grammar: tr('pq.2'), punctuation: tr('pq.3'), typography: tr('pq.4'), style: tr('pq.5'), duplication: tr('pq.6'), typo: tr('pq.7'), casing: tr('pq.8'), whitespace: tr('pq.9'), redundancy: tr('pq.10'), colloquialisms: tr('pq.11') };
// سبب مختصر بالعربي: المستخدم لازم يعرف إيه الغلط وليه، مش بس «الصح كذا».
function whyFor(g) {
  const k = String(g.kind || '').toLowerCase();
  const m = String(g.msg || '').toLowerCase();
  if (k === 'misspelling' || k === 'spelling' || k === 'typo' || m.includes('spell')) return tr('pq.why_spell');
  if (k === 'grammar') return tr('pq.why_grammar');
  if (k === 'punctuation' || k === 'typography') return tr('pq.why_punct');
  if (k === 'casing' || m.includes('uppercase') || m.includes('lowercase') || m.includes('capital')) return tr('pq.why_case');
  if (k === 'duplication' || k === 'redundancy') return tr('pq.why_dup');
  if (k === 'style') return tr('pq.why_style');
  return tr('pq.why_other');
}
function ltArabic(g) {
  const kind = LT_KIND[String(g.kind || '').toLowerCase()];
  if (kind) return kind;
  const m = String(g.msg || '').toLowerCase();
  if (m.includes('spell')) return LT_KIND.spelling;
  if (m.includes('punct') || m.includes('comma') || m.includes('period')) return LT_KIND.punctuation;
  if (m.includes('repeat') || m.includes('duplicate')) return LT_KIND.duplication;
  if (m.includes('capital') || m.includes('uppercase') || m.includes('lowercase')) return LT_KIND.casing;
  return tr('pq.12');
}
const LT_LANG = { en: 'en-US', de: 'de-DE', fr: 'fr', ar: 'ar' };
async function languageTool(text, lang = 'en') {
  const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), 9000);
  try {
    const r = await fetch(kUrl('lt'), { method: 'POST', signal: ctl.signal, headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ language: LT_LANG[lang] || 'en-US', level: 'picky', text }) });
    if (!r.ok) throw new Error('http ' + r.status); const j = await r.json();
    // LanguageTool sends every replacement for the exact span. Some are odd splits of the same fix
    // ('ap played' for 'applayed'), so prefer a candidate whose word count matches the original.
    const pickFix = (bad, reps) => {
      const list = (reps || []).map((x) => String(x.value || '')).filter(Boolean);
      if (!list.length) return [];
      const want = (bad.match(/\s+/g) || []).length;
      const score = (v) => Math.abs((v.match(/\s+/g) || []).length - want) * 10 + (v === bad ? 5 : 0) + v.length * 0.001;
      return [list.slice().sort((a, b) => score(a) - score(b))[0]];
    };
    return (j.matches || []).map((m) => { const bad = text.slice(m.offset, m.offset + m.length); return { msg: m.message, bad, fix: pickFix(bad, m.replacements), kind: m.rule && m.rule.issueType, offset: m.offset, length: m.length }; });
  } finally { clearTimeout(timer); }
}

export function sentenceCheck(entry, accent = 'us') {
  const term = entry.term;
  const ta = h('textarea', { class: 'input', rows: 2, placeholder: tr('pq.write_ph', { term: iso(term) }), 'aria-label': tr('pq.write_aria', { term: iso(term) }) });
  const out = h('div', { class: 'check-out', role: 'status', 'aria-live': 'polite' });
  let wl = 'en'; // لغة الكلمة: التصحيح بيتظبط عليها (إنجليزي/ألماني/فرنساوي/عربي)
  langOf(term).then((l) => { if (l) wl = l; }).catch(() => {});
  const btn = h('button', { class: 'btn primary', type: 'button' }, [icon('check'), tr('pq.14')]);
  btn.addEventListener('click', async () => {
    const text = ta.value.trim(); clear(out);
    if (!text) { out.append(h('p', { class: 'notice error' }, tr('pq.15'))); return; }
    const issues = []; const good = [];
    if (usesTerm(text, term)) good.push(tr('pq.good_term', { term: iso(term) })); else issues.push(tr('pq.bad_term', { term: iso(term) }));
    if (words(text).length < 4) issues.push(tr('pq.16'));
    if (wl !== 'ar' && /^[a-z]/.test(text)) issues.push(tr('pq.17'));
    if (!/[.!?]["”']?$/.test(text)) issues.push(tr('pq.end_period'));
    if (wl === 'en' && /\bi\b/.test(text)) issues.push(tr('pq.42'));
    let online = null; btn.disabled = true; btn.textContent = tr('pq.18');
    if (isOnline()) { try { online = await languageTool(text, wl); } catch { online = null; } }
    btn.disabled = false; clear(btn); btn.append(icon('check'), tr('pq.14'));
    const grammar = online || [];
    const ok = !issues.length && !grammar.length;
    out.append(h('div', { class: 'notice ' + (ok ? 'success' : 'info') }, ok ? [icon('check'), online ? tr('pq.19') : tr('pq.20')] : tr('pq.21')));
    for (const g of good) out.append(h('p', { class: 'muted small' }, '✓ ' + g));
    for (const i of issues) out.append(h('p', {}, '• ' + i));
    for (const g of grammar) out.append(h('p', {}, '• ' + ltArabic(g), whyFor(g) ? ' — ' + whyFor(g) : '', g.fix.length && g.bad ? tr('pq.suggest', { fix: iso(g.fix[0]), bad: iso(g.bad) }) : ''));
    if (online === null && isOnline()) out.append(h('p', { class: 'muted small' }, tr('pq.22')));
    if (!isOnline()) out.append(h('p', { class: 'muted small' }, tr('pq.43')));
    // الجملة الصح بعد تطبيق التصحيحات (من الآخر للأول عشان المواضع ما تتزحلقش)
    let fixed = text;
    const fixes = grammar.filter((g) => g.fix && g.fix.length && Number.isFinite(g.offset)).sort((a, b) => b.offset - a.offset);
    for (const g of fixes) fixed = fixed.slice(0, g.offset) + g.fix[0] + fixed.slice(g.offset + (g.length || g.bad.length));
    if (grammar.length && fixed !== text) out.append(h('p', { class: 'muted small' }, tr('pq.fixed', { t: iso(fixed) })));
    if (grammar.length) out.append(h('button', { class: 'btn small', type: 'button', onclick: async (ev) => {
      const b = ev.currentTarget; if (b.disabled) return; b.disabled = true;
      try {
        const n = await saveProofreadCards({ original: text, fixed, mistakes: grammar.map((g) => ({ wrong: g.bad, right: (g.fix && g.fix[0]) || '', msg: ltArabic(g) })) });
        toast(n ? tr('pq.saved', { n }) : tr('pq.saved_none'), 'success');
      } catch { toast(tr('pq.save_fail'), 'error'); }
      finally { b.disabled = false; }
    } }, tr('pq.save_card')));
    if (ok || (usesTerm(text, term) && !grammar.length)) out.append(h('button', { class: 'btn small', type: 'button', onclick: () => speak(text, accent, {}) }, [icon('volume'), tr('pq.23')]));
  });
  return h('div', { class: 'practice-box' }, h('div', { class: 'lbl' }, tr('pq.24')), ta, h('div', { class: 'row gap' }, btn), out);
}

// Approximate pronunciation score from speech recognition: a rough guide, not a judgement.
function lev(a, b) { const m = a.length, n = b.length; const d = Array.from({ length: m + 1 }, (_, i) => [i, ...Array(n).fill(0)]); for (let j = 1; j <= n; j++) d[0][j] = j;
  for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); return d[m][n]; }
export function scoreHeard(target, heard) {
  const t = String(target).toLowerCase().trim(); if (!heard || !heard.length) return null; let best = 0; let text = heard[0].t;
  for (const a of heard) { const x = String(a.t).toLowerCase().trim(); let sc;
    if (x === t) sc = 70 + Math.round((a.c || 0.6) * 30); else { const sim = 1 - lev(x, t) / Math.max(x.length, t.length, 1); sc = Math.round(Math.max(0, sim) * 60); }
    if (sc > best) { best = sc; text = a.t; } }
  return { score: Math.min(100, best), text };
}
export function pronunciationCompare(entry, accent = 'us') {
  const out = h('div', { class: 'check-out', role: 'status', 'aria-live': 'polite' });
  const canvas = h('canvas', { width: 300, height: 56, class: 'wave', 'aria-label': 'Waveform of your recording', hidden: true });
  let mine = null; let rec = null; let stream = null; let t0 = 0; let stopTimer; let sr = null; let heard = null; let srEnd = Promise.resolve();
  let wl = ''; // لغة الكلمة نفسها: التعرّف لازم يسمعها بلغتها (ألماني → de-DE) زي زر النطق الأساسي
  langOf(entry.term).then((l) => { if (l) wl = l; }).catch(() => { /* fall back to the card accent */ });
  const recBtn = h('button', { class: 'btn primary', type: 'button' }, [icon('mic'), tr('pq.25')]);
  const dictBtn = h('button', { class: 'btn', type: 'button', onclick: () => speak(entry.term, accent, entry.audio || {}) }, [icon('volume'), tr('pq.26')]);
  const myBtn = h('button', { class: 'btn', type: 'button', hidden: true }, [icon('volume'), tr('pq.27')]);
  const bothBtn = h('button', { class: 'btn', type: 'button', hidden: true }, [icon('refresh'), tr('pq.28')]);
  const label = (txt) => { clear(recBtn); recBtn.append(icon('mic'), txt); };
  function drawWave(buf) {
    const ctx = canvas.getContext('2d'); ctx.clearRect(0, 0, canvas.width, canvas.height); const d = buf.getChannelData(0); const step = Math.floor(d.length / canvas.width) || 1;
    ctx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--primary').trim() || '#2563eb';
    for (let x = 0; x < canvas.width; x++) { let max = 0; for (let i = 0; i < step; i++) max = Math.max(max, Math.abs(d[x * step + i] || 0)); const hgt = Math.max(1, max * canvas.height); ctx.fillRect(x, (canvas.height - hgt) / 2, 1, hgt); }
    canvas.hidden = false;
  }
  const playMine = () => new Promise((res) => { if (!mine) return res(); busStop(); const a = registerAudio(new Audio(mine.url)); a.onended = res; a.onerror = res; a.play().catch(res); });
  myBtn.addEventListener('click', playMine);
  bothBtn.addEventListener('click', async () => { speak(entry.term, accent, entry.audio || {}); await new Promise((r) => setTimeout(r, 1800)); await playMine(); });
  function finish() {
    clearTimeout(stopTimer); try { sr?.stop(); } catch { /* ignore */ } stream?.getTracks().forEach((t) => t.stop()); label(tr('pq.41')); recBtn.classList.add('primary'); recBtn.dataset.state = '';
  }
  recBtn.addEventListener('click', async () => {
    if (recBtn.dataset.state === 'rec') { try { rec.stop(); } catch { finish(); } return; }
    clear(out);
    if (!wl) { try { wl = await langOf(entry.term); } catch { /* keep the card accent */ } }
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) { out.append(h('p', { class: 'notice error' }, tr('pq.33'))); return; }
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
    catch { out.append(h('p', { class: 'notice error' }, tr('pq.34'))); return; }
    const chunks = []; rec = new MediaRecorder(stream);
    rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    rec.onerror = () => { out.append(h('p', { class: 'notice error' }, tr('pq.35'))); finish(); };
    rec.onstop = async () => {
      const secs = ((Date.now() - t0) / 1000).toFixed(1); finish();
      const blob = new Blob(chunks, { type: rec.mimeType || 'audio/webm' }); if (blob.size < 500) { out.append(h('p', { class: 'notice error' }, tr('pq.36'))); return; }
      if (mine?.url) URL.revokeObjectURL(mine.url); mine = { url: URL.createObjectURL(blob) };
      myBtn.hidden = false; bothBtn.hidden = false; out.append(h('p', { class: 'muted small' }, tr('pq.37', { s: arNum(Number(secs)) })));
      const sc = h('p', { class: 'pron-score muted small' }); out.append(sc);
      if (sr || heard) Promise.race([srEnd, new Promise((r) => setTimeout(r, 1800))]).then(() => { const r = scoreHeard(entry.term, heard); clear(sc); if (r) sc.append(h('strong', {}, tr('pq.38', { n: r.score })), tr('pq.39', { t: r.text })); else sc.append(tr('pq.40')); });
      try { const AC = window.AudioContext || window.webkitAudioContext; const ctx = new AC(); drawWave(await ctx.decodeAudioData(await blob.arrayBuffer())); ctx.close(); } catch { /* waveform is optional */ }
      playMine();
    };
    heard = null; sr = null; srEnd = Promise.resolve(); const SRC = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (SRC) { try { sr = new SRC(); sr.lang = wl ? accentOf(wl) : (accent === 'uk' ? 'en-GB' : 'en-US'); sr.maxAlternatives = 5; sr.interimResults = false; srEnd = new Promise((res) => { sr.onresult = (e) => { heard = [...e.results[0]].map((x) => ({ t: x.transcript, c: x.confidence })); }; sr.onend = res; sr.onerror = res; }); sr.start(); } catch { sr = null; } }
    t0 = Date.now(); rec.start(); recBtn.dataset.state = 'rec'; recBtn.classList.remove('primary'); label(tr('pq.29')); stopTimer = setTimeout(() => { try { rec.stop(); } catch { /* ignore */ } }, 6000);
  });
  return h('div', { class: 'practice-box' }, h('div', { class: 'lbl' }, tr('pq.30')), h('p', { class: 'muted small' }, tr('pq.31')),
    h('div', { class: 'row gap wrap' }, dictBtn, recBtn, myBtn, bothBtn), canvas, out);
}

export function practiceBlock(entry, accent) {
  return h('details', { class: 'card practice' }, h('summary', {}, [icon('mic'), tr('pq.32')]), sentenceCheck(entry, accent), pronunciationCompare(entry, accent));
}

// Listen mode: reads each word, then its Arabic meaning, then its short English meaning.
export function listenMode(terms, getEntry, accent = 'us') {
  const lang = accent === 'uk' ? 'en-GB' : 'en-US';
  const box = h('section', { class: 'card listen-box' }); let run = 0; let paused = false; let idx = 0;
  if (!('speechSynthesis' in window)) { box.append(h('p', { class: 'notice error' }, tr('pq.33'))); return box; }
  const title = h('div', { class: 'listen-word', lang: 'en', dir: 'ltr' }, ''); const sub = h('div', { class: 'muted' }, ''); const prog = h('div', { class: 'muted small' }, '');
  const pauseBtn = h('button', { class: 'btn', type: 'button' }, tr('pq.34')); const stopBtn = h('button', { class: 'btn danger-outline', type: 'button' }, [icon('x'), tr('pq.35')]);
  const prev = h('button', { class: 'btn', type: 'button', 'aria-label': tr('pq.36') }, '‹'); const next = h('button', { class: 'btn', type: 'button', 'aria-label': tr('pq.37') }, '›');
  // The caller may hand us a plain lookup (words.get) instead of a promise: wrap it so .catch never blows up.
  const safeGet = (t) => Promise.resolve().then(() => getEntry(t)).catch(() => null);
  const say = (text, l) => sayTts(text, l, 0.9);
  const hasAr = () => speechSynthesis.getVoices().some((v) => v.lang.toLowerCase().startsWith('ar'));
  async function play() {
    const me = ++run; speechSynthesis.cancel(); await new Promise((r) => setTimeout(r, 40));
    while (idx < terms.length && me === run) {
      if (paused) { await new Promise((r) => setTimeout(r, 300)); continue; }
      const t = terms[idx]; const e = await safeGet(t); if (idx + 1 < terms.length) safeGet(terms[idx + 1]); const m = e?.meanings?.[0];
      title.textContent = t; clear(sub); sub.append(h('span', { dir: 'rtl', lang: 'ar', class: 'ar' }, m?.short_ar || ''), m?.short_ar ? ' · ' : '', shownDef(m) ? shownDef(m).slice(0, 100) : tr('pq.38'));
      prog.textContent = `${arNum(idx + 1)} / ${arNum(terms.length)}`; const at = idx;
      await say(t, lang); if (me !== run || paused) { if (paused && me === run) continue; return; }
      await new Promise((r) => setTimeout(r, 250));
      if (m?.short_ar && hasAr()) { await say(m.short_ar, 'ar-SA'); if (me !== run || paused) continue; }
      if (shownDef(m)) { await say(shownDef(m).slice(0, 120), lang); if (me !== run || paused) continue; }
      await new Promise((r) => setTimeout(r, 450)); if (me === run && !paused && idx === at) idx++;
    }
    if (me === run && idx >= terms.length) { title.textContent = tr('pq.39'); clear(sub); prog.textContent = tr('pr.count_n', { n: terms.length }); pauseBtn.disabled = true; }
  }
  pauseBtn.addEventListener('click', () => { paused = !paused; pauseBtn.textContent = paused ? tr('pq.40') : tr('pq.34'); if (paused) speechSynthesis.cancel(); });
  const jump = (d) => { idx = Math.max(0, Math.min(terms.length - 1, idx + d)); paused = false; pauseBtn.textContent = tr('pq.34'); pauseBtn.disabled = false; play(); };
  prev.addEventListener('click', () => jump(-1)); next.addEventListener('click', () => jump(1));
  stopBtn.addEventListener('click', () => { run++; speechSynthesis.cancel(); box.remove(); });
  box.append(h('div', { class: 'lbl' }, [icon('volume'), tr('pq.41')]), title, sub, prog, h('div', { class: 'row gap wrap' }, prev, pauseBtn, next, stopBtn),
    hasAr() ? null : h('p', { class: 'muted small' }, tr('pq.42')));
  play(); return box;
      }
