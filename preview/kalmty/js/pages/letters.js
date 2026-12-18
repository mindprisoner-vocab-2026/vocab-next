// قسم الحروف والصوتيات: جزء من عالم الألماني. كل صوت بيطلع من السيرفر (جوجل) عن طريق speechService،
// ومفيش أي صوت جهاز هنا. التقدم بيتحفظ في نفس العالم.
import { h } from '../dom.js';
import { t as tr, num } from '../i18n.js';
import { icon } from '../../components/icons.js';
import { playRemote } from '../../services/ttsAudio.js';
import { kvGet, kvSet } from '../store.js';
import { LETTERS_DE, SOUNDS_DE } from '../../data/letters-de.js';

const KEY = 'lettersDe'; // جوه عالم الألماني
// الستايل في ملف لوحده عشان ما نلمسش css/styles.css (فيه كود خيارات الغرفة اللي مستني موافقة).
const CSS_ID = 'lt-css';
function ensureCss() {
  if (document.getElementById(CSS_ID)) return;
  const l = document.createElement('link'); l.id = CSS_ID; l.rel = 'stylesheet'; l.href = new URL('../../css/letters.css', import.meta.url).href;
  document.head.append(l);
}

export async function render(host, ctx) {
  ensureCss();
  const seen = new Set((await kvGet(KEY)) || []);
  let tab = ctx && ctx.arg === 'sounds' ? 'sounds' : 'letters'; // #/letters/sounds يفتح تبويب الصوتيات
  const saveSeen = () => { kvSet(KEY, [...seen]); };

  // الصوت بيتحمّل عند الطلب بس (مفيش تحميل مسبق لكل الحروف)، ولو السيرفر رفض بنقول للمستخدم بدل ما نحوّله لصوت الجهاز.
  let lastTry = '';
  const retryBtn = h('button', { class: 'btn small', type: 'button', onclick: () => { audioNote.hidden = true; if (lastTry) play(lastTry); } }, tr('lt.retry'));
  const audioNote = h('div', { class: 'notice info', id: 'lt-audio-note', hidden: true, role: 'status' }, h('span', {}, tr('lt.audio_fail')), retryBtn);
  async function play(text) {
    lastTry = text;
    let ok = false;
    // playRemote بيرجّع true بس لو المقطع اشتغل فعلًا من السيرفر — مفيش أي تحويل لصوت الجهاز.
    try { ok = await playRemote(text, 'de'); } catch { ok = false; }
    audioNote.hidden = !!ok;
    return ok;
  }
  const hearLetter = async (it) => { const ok = await play(it.say || it.u); if (ok) { seen.add(it.u); saveSeen(); paintProgress(); } };

  const progress = h('p', { class: 'muted small', role: 'status' });
  const paintProgress = () => {
    progress.textContent = tr('lt.heard', { n: num(seen.size), total: num(LETTERS_DE.length) });
  };

  const letterGrid = h('div', { class: 'lt-grid' }, ...LETTERS_DE.map((it) => h('button', {
    class: 'lt-tile', type: 'button', 'aria-label': tr('lt.letter_aria', { l: it.u }),
    onclick: () => hearLetter(it),
  },
  h('span', { class: 'lt-big' }, it.u), h('span', { class: 'lt-small' }, it.l),
  h('span', { class: 'lt-name' }, it.name),
  h('span', { class: 'lt-ex' }, it.ex.slice(0, 2).join(' · ')))));

  const soundList = h('div', { class: 'lt-sounds' }, ...SOUNDS_DE.map((s) => h('section', { class: 'card lt-sound' },
    h('div', { class: 'lt-sound-head' }, h('h3', {}, s.title), h('button', {
      class: 'icon-btn', type: 'button', 'aria-label': tr('lt.play'), onclick: () => play(s.ex[0]),
    }, icon('volume'))),
    h('p', { class: 'muted small' }, s.note),
    h('div', { class: 'row gap wrap' }, ...s.ex.map((w) => h('button', {
      class: 'badge link', type: 'button', 'aria-label': tr('lt.word_aria', { w }), onclick: () => play(w),
    }, w))))));

  const tabBtn = (id, label) => h('button', {
    class: 'seg-btn' + (tab === id ? ' on' : ''), type: 'button', 'aria-pressed': tab === id ? 'true' : 'false',
    onclick: () => { tab = id; paint(); },
  }, label);
  const tabs = h('div', { class: 'seg-toggle', role: 'group', 'aria-label': tr('lt.title') }, tabBtn('letters', tr('lt.tab_letters')), tabBtn('sounds', tr('lt.tab_sounds')));
  const paint = () => {
    tabs.querySelectorAll('.seg-btn').forEach((b, i) => { const on = (i === 0 && tab === 'letters') || (i === 1 && tab === 'sounds'); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); });
    letterGrid.hidden = tab !== 'letters'; soundList.hidden = tab !== 'sounds';
  };

  host.append(
    h('h1', {}, [icon('type'), tr('lt.title')]),
    h('p', { class: 'muted' }, tr('lt.lead')),
    tabs, progress, audioNote, letterGrid, soundList);
  paintProgress(); paint();
}
