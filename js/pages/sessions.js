import { arNum } from '../utils.js';
// جلسات صوتية: مواعيد + Jitsi مجاني + عدّاد + كارت موضوع + دخول سمع بس + قواعد وبلاغ + إعدادات صاحب الجلسة.
import { icon } from '../../components/icons.js';
import { h, clear, notice, spinner } from '../dom.js';
import * as C from '../../services/community.js';
import { FLAGS } from '../../services/flags.js';
import { toast } from '../../components/toast.js';
import { openModal, confirmDialog } from '../../components/modal.js';

const copyText = async (t, ok = 'اتنسخ.') => { try { await navigator.clipboard.writeText(t); toast(ok, 'success'); } catch { prompt('انسخ:', t); } };
const DEF_RULES = ['احترم بعض. ممنوع السب أو السخرية.', 'ممنوع الكلام في السياسة أو الدين.', 'ممنوع التسجيل من غير إذن من الكل.', 'اللي مش عنده دور يسمع بس.'];
const msg = (e) => {
  const m = (e && e.message) || '';
  if (m === 'too many sessions') return 'عملت جلسات كتير النهاردة. جرب بكرة.';
  if (navigator.onLine === false) return 'مفيش إنترنت.';
  return 'حصلت مشكلة: ' + m.slice(0, 80);
};
const two = (n) => String(n).padStart(2, '0');
function left(ms) {
  const m = Math.max(0, Math.round(ms / 60000));
  if (m < 1) return 'أقل من دقيقة';
  if (m < 60) return `${arNum(m)} دقيقة`;
  const hr = Math.floor(m / 60), r = m % 60;
  return r ? `${arNum(hr)} ساعة و${arNum(r)} دقيقة` : `${arNum(hr)} ساعة`;
}
function jitsi(room, listen) {
  // No display name in the URL: the name is typed once on Jitsi's own join screen and kept on the
  // device. Anything in the link is visible to whoever the link is forwarded to.
  const parts = [
    `config.startWithAudioMuted=${listen ? 'true' : 'false'}`,
    'config.startWithVideoMuted=true',
    'config.prejoinPageEnabled=true',
    'config.requireDisplayName=true',
    'config.disableDeepLinking=true',
    'config.p2p.enabled=false', // media goes via the server, not directly between phones
  ];
  return `https://meet.ffmuc.net/${encodeURIComponent(room)}#${parts.join('&')}`;
}
const cleanLink = (room) => `https://meet.ffmuc.net/${encodeURIComponent(room)}`;
function openRoom(s, listen) {
  const url = jitsi(s.room, listen);
  const share = cleanLink(s.room);
  // Declared before the markup: the close button below closes over it.
  let box = null;
  const closeRoom = () => {
    if (box) box.remove();
    document.body.style.overflow = '';
    window.removeEventListener('hashchange', closeRoom);
    window.removeEventListener('pagehide', closeRoom);
  };
  // The voice server refuses to load inside an iframe on many phones, so the room opens in its own
  // tab (the reliable path). The overlay explains that and keeps the link handy.
  box = h('div', { class: 'room-overlay' },
    h('div', { class: 'room-wrap' },
      h('div', { class: 'room-head' }, h('strong', {}, s.title),
        h('span', { class: 'muted small' }, listen ? 'داخل تسمع بس' : 'داخل بصوتك')),
      h('div', { class: 'card room-card' },
        h('p', {}, 'الجلسة بتفتح في تاب جديد. دوس الزرار تحت وسيب التطبيق مفتوح زي ما هو.'),
        notice('الصوت بيروح على سيرفر Jitsi عام (meet.ffmuc.net)، مش على سيرفر كلمة. أي حد معاه اللينك يقدر يدخل الغرفة، ومحدش بيسجل من عندنا.', 'warn'),
        h('p', { class: 'muted small' }, 'عايز تقفلها؟ صاحب الجلسة يقدر يحط كلمة سر من جوه Jitsi: من قايمة ⋯ (More actions) ← Security options / الأمان ← Add password / إضافة كلمة سر. بتبقى ١٠ أرقام، وأي حد جديد لازم يكتبها.'),
        h('a', { class: 'btn primary big wide', href: url, rel: 'noopener', onclick: (e) => { e.preventDefault(); const w = window.open(url, '_blank', 'noopener'); if (!w) location.href = url; } }, [icon('users'), ' افتح الجلسة']),
        h('div', { class: 'row gap wrap', style: 'margin-top:8px' },
          h('button', { class: 'btn', onclick: () => copyText(share, 'لينك الجلسة اتنسخ.') }, [icon('share'), ' انسخ اللينك']),
          h('button', { class: 'btn', onclick: closeRoom }, 'اقفل')))));
  document.body.append(box); document.body.style.overflow = 'hidden';
  window.addEventListener('hashchange', closeRoom);
  window.addEventListener('pagehide', closeRoom);
}
function formModal(init, onSave) {
  const t = h('input', { class: 'input', placeholder: 'عنوان الجلسة (مثال: نتكلم إنجليزي مع بعض)', value: init.title || '', maxlength: 80 });
  const topic = h('textarea', { class: 'input', rows: 3, placeholder: 'موضوع الجلسة: عن إيه؟', maxlength: 600 }, init.topic || '');
  const rules = h('textarea', { class: 'input', rows: 3, placeholder: 'قواعد الجلسة (اختياري)', maxlength: 1000 }, init.rules || DEF_RULES.join('\n'));
  const when = h('input', { class: 'input', type: 'datetime-local', value: init.starts_at || '' });
  const mins = h('select', { class: 'input' }, [15, 30, 45, 60, 90].map((m) => h('option', { value: m, selected: Number(init.minutes) === m ? 'selected' : null }, `${arNum(m)} دقيقة`)));
  const listen = h('input', { type: 'checkbox', checked: init.listen_only ? 'checked' : null });
  const pub = h('input', { type: 'checkbox', checked: init.is_public === false ? null : 'checked' });
  const err = h('div', {});
  const save = h('button', { class: 'btn primary' }, 'حفظ');
  const m = openModal({ title: init.id ? 'تعديل الجلسة' : 'جلسة جديدة', body: h('div', { class: 'col gap' },
    t, topic, h('label', { class: 'muted small' }, 'الميعاد'), when, h('label', { class: 'muted small' }, 'المدة'), mins,
    h('label', { class: 'row gap' }, listen, h('span', {}, 'دخول سمع بس (الكلام لصاحب الجلسة والضيوف اللي يديهم دور)')),
    h('label', { class: 'row gap' }, pub, h('span', {}, 'ظاهرة لأصحابك (لو قفلتها تبقى بالدعوة بس)')),
    rules, err), actions: [h('button', { class: 'btn', onclick: () => m.close() }, 'إلغاء'), save] });
  save.onclick = async () => {
    if (!t.value.trim()) { err.replaceChildren(notice('اكتب عنوان الجلسة.', 'error')); return; }
    if (!when.value) { err.replaceChildren(notice('اختار الميعاد.', 'error')); return; }
    save.disabled = true;
    try { await onSave({ title: t.value.trim(), topic: topic.value.trim(), rules: rules.value.trim(), starts_at: new Date(when.value).toISOString(), minutes: Number(mins.value), listen_only: !!listen.checked, is_public: !!pub.checked }); m.close(); }
    catch (e) { err.replaceChildren(notice(msg(e), 'error')); save.disabled = false; }
  };
  return m;
}
export async function render(host, { params }) {
  const root = h('div', { class: 'sessions', dir: 'rtl', lang: 'ar' }); host.append(root);
  if (!C.signedIn()) { root.append(h('h1', {}, 'جلسات صوتية'), h('p', { class: 'muted' }, 'الجلسات لأصحابك في كلمة. اعمل حساب الأول.'), h('a', { class: 'btn primary', href: '#/friends' }, 'افتح حساب')); return; }
  if (!FLAGS.voiceSessions) { root.append(notice('الجلسات الصوتية متقفلة دلوقتي. الصوت كان بيمشي على سيرفر Jitsi عام، وسيرفر زي ده بيشوف عنوان الـIP بتاعك، فقفلناها لحد ما نلاقي طريقة تفضل بينا وبينك.')); return; }
  root.append(spinner('بحمّل…'));
  let me, list;
  try { me = await C.myProfile(); list = await C.sessionList(); } catch (e) { clear(root); root.append(notice(msg(e), 'error')); return; }
  clear(root);
  const head = h('div', { class: 'row between' }, h('h1', {}, [icon('users'), ' جلسات صوتية']),
    h('button', { class: 'btn primary', onclick: () => formModal({}, async (v) => { await C.createSession(v); toast('الجلسة اتعملت.', 'success'); render(clear(host), { params }); }) }, '+ جلسة جديدة'));
  root.append(head, h('p', { class: 'muted small' }, 'جلسات بالصوت مع أصحابك. الميعاد والموضوع والقواعد قدامك قبل ما تدخل. الصوت بيروح على سيرفر Jitsi عام، ومحدش بيسجل من عندنا.'));

  const now = Date.now();
  const upcoming = list.filter((s) => new Date(s.starts_at).getTime() + s.minutes * 60000 > now);
  const past = list.filter((s) => new Date(s.starts_at).getTime() + s.minutes * 60000 <= now).slice(0, 6);
  if (!upcoming.length) root.append(notice('مفيش جلسات جاية. اعمل واحدة وابعت اللينك لأصحابك.'));
  for (const s of upcoming) root.append(card(s, me, host, params));
  if (past.length) {
    root.append(h('h2', { style: 'margin-top:1.2rem' }, 'خلصت'));
    for (const s of past) root.append(h('div', { class: 'card' }, h('strong', {}, s.title), h('div', { class: 'muted small' }, `كانت ${new Date(s.starts_at).toLocaleString('ar-EG', { dateStyle: 'short', timeStyle: 'short' })}`)));
  }
}
function card(s, me, host, params) {
  const start = new Date(s.starts_at).getTime(), end = start + s.minutes * 60000, now = Date.now();
  const live = now >= start - 10 * 60000 && now <= end;
  const cd = h('span', { class: 'badge big' }, live ? 'شغالة دلوقتي' : `بعد ${left(start - now)}`);
  if (!live && now < start) { const t = setInterval(() => { const ms = start - Date.now(); if (ms <= 0) { clearInterval(t); render(clear(host), { params }); } else cd.textContent = `بعد ${left(ms)}`; }, 30000); }
  const isHost = s.mine;
  const canJoin = now >= start - 10 * 60000;
  const openAt = new Date(start).toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' });
  const join = canJoin
    ? h('button', { class: 'btn primary', onclick: () => openRoom(s, s.listen_only) }, [icon('users'), s.listen_only ? ' ادخل تسمع بس' : ' ادخل الجلسة'])
    : h('button', { class: 'btn', disabled: true, 'aria-disabled': 'true' }, [icon('clock'), ` هتفتح الساعة ${openAt}`]);
  const actions = h('div', { class: 'row gap wrap' }, join,
    h('button', { class: 'btn', onclick: async () => { const url = location.origin + location.pathname + '#/sessions?join=' + s.id; try { await navigator.clipboard.writeText(url); toast('اللينك اتنسخ.', 'success'); } catch { prompt('انسخ اللينك:', url); } } }, 'لينك الجلسة'),
    isHost ? h('button', { class: 'btn', onclick: () => formModal({ ...s, starts_at: new Date(start - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16) }, async (v) => { await C.updateSession(s.id, v); toast('اتعدلت.', 'success'); render(clear(host), { params }); }) }, 'تعديل') : null,
    isHost ? h('button', { class: 'btn danger', onclick: async () => { if (!(await confirmDialog('إلغاء الجلسة', 'الجلسة هتتشال خالص. متأكد؟', 'الغي', true))) return; await C.deleteSession(s.id); toast('اتلغت.', 'success'); render(clear(host), { params }); } }, 'إلغاء') : null,
    !isHost ? h('button', { class: 'btn', onclick: async () => { if (!(await confirmDialog('بلاغ', 'هتبلغ عن الجلسة دي؟', 'بلّغ', true))) return; try { await C.report(s.host_username, 'بلاغ عن جلسة: ' + s.title + ' - ' + new Date(s.starts_at).toISOString()); toast('اتبلغنا. شكرًا.', 'success'); } catch (e) { toast(msg(e), 'error'); } } }, 'بلّغ') : null);
  return h('section', { class: 'card session-card' },
    h('div', { class: 'row between wrap' }, h('strong', {}, s.title), cd),
    h('div', { class: 'muted small', style: 'margin:.3rem 0' }, `${s.host_name || s.host_username} · ${new Date(s.starts_at).toLocaleString('ar-EG', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} · ${arNum(s.minutes)} دقيقة · ${s.listen_only ? 'سمع بس' : 'كلام'}${s.is_public ? '' : ' · بالدعوة'}`),
    s.topic ? h('p', {}, s.topic) : null,
    h('details', { class: 'muted small' }, h('summary', {}, 'قواعد الجلسة'), h('div', { style: 'white-space:pre-line' }, s.rules || DEF_RULES.join('\n'))),
    actions);
}
