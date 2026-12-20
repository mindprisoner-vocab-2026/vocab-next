// غرفة صوت: المكالمة بين الأجهزة مباشرة (WebRTC) + مستند مشترك يفتحه الكل في نفس الوقت.
// التحذيرات بتظهر قبل الدخول، بكلام واضح مش هامش صغير.
// الشكل: شريط علوي (اسم الغرفة/العدد/الأدمن/نوعها) + شبكة مشاركين بدواير بتتحرك مع الكلام
// + تابين (شات / اللي جوه) + شريط تحكم ثابت تحت.
import { icon } from '../../components/icons.js';
import { h, clear, notice, spinner } from '../dom.js';
import { stop as busStop } from '../../services/audioBus.js';
import * as C from '../../services/community.js';
import { joinVoiceRoom, checkRoom, hasWebRTC } from '../../services/rtc.js';
import { openLobby, CAP as CAP_ROOM } from '../../services/lobby.js';
import { toast } from '../../components/toast.js';
import { t, uiDir, uiLang } from '../i18n.js';
import { attachWordTools } from '../../components/wordTap.js';
import { askFree } from '../../services/askAI.js';

const AUDIO = new Map(); // userId -> audio element
const CHAT_MAX = 800; // أقصى طول رسالة في الشات (نفس الحد اللي السيرفر والواجهة بيستخدموه)
// لو المستخدم خرج من شاشة الروم بالرجوع في المتصفح، الكلاس لازم يتشال وإلا شريط التنقل يفضل مخفي.
if (typeof window !== 'undefined' && !window.__kRoomNonav) {
  window.__kRoomNonav = true;
  window.addEventListener('hashchange', () => { try { document.body.classList.remove('room-nonav'); } catch { /* ignore */ } });
}
// سقف الرسالة الصوتية: ١٥٠ كيلو بايت (base64 بيبقى ~٢٠٠ كيلو، وحد قناة البث ٢٥٦ كيلو).
const VN_MAX_BYTES = 150000;
// الصلاحيات (شاشة/طابور إيد/طرد/سطور نظام) مش منشورة في النسخة دي: كل حاجة فيها متقفلة
// على المفتاح ده. بيتحوّل لـtrue بعد ما المستخدم يوافق على تنفيذ sql/2026-12-11-room-perms.sql.
const PERMS_UI = false;


const WARNINGS = () => ['rm.w1', 'rm.w2', 'rm.w3', 'rm.w4', 'rm.w5'].map((k) => t(k));
// ---- عضوية الروم على السيرفر: السقف ٦ والبان والحظر بيتفرضوا هناك، والواجهة بتعرض النتيجة بس ----
let hbTimer = null;
let curSlug = '';
let curPublic = null;
let curName = ''; // اسم الروم من السيرفر (room_join بيرجّعه)، و«غرفة صوت» بديل لو مش موجود
function stopHb() { if (hbTimer) { clearInterval(hbTimer); hbTimer = null; } }
function serverLeave() { const s = curSlug; curSlug = ''; curPublic = null; stopHb(); try { document.body.classList.remove('room-page'); } catch { /* مش مشكلة */ } if (s) { C.rpc('room_leave', { p_slug: s }).catch(() => { /* الروم ممكن يكون اتقفل */ }); } }
// كود الروم الشخصية: ٥ حروف من نفس أبجدية community.js (من غير i/l/o/0/1).
const isPersonalCode = (c) => /^[abcdefghjkmnpqrstuvwxyz23456789]{5}$/.test(String(c || '').trim().toLowerCase());

function startHb(onClosed, onTick, onBanned) {
  stopHb();
  hbTimer = setInterval(async () => {
    if (!curSlug) return;
    try {
      const r = await C.rpc('room_heartbeat', { p_slug: curSlug });
      const closed = !r || r.status === 'closed' || r.closed === true || r.open === false;
      if (closed) { stopHb(); if (onClosed) onClosed(); return; }
      if (onTick) { try { onTick(r); } catch { /* عرض بس */ } }
    } catch (e) {
      // نبضة فاشلة عادية (شبكة) مش معناها إن الروم قفل. لكن «مطرود» أو «الروم اتقفل»
      // معناها إن العضو لازم يطلع فعلاً بدل ما يفضل شايف شاشة ميتة.
      const m = String((e && (e.message || e.msg)) || '');
      if (m.includes('banned')) { stopHb(); if (onBanned) onBanned(); return; }
      if (m.includes('room_closed') || m.includes('room_not_found')) { stopHb(); if (onClosed) onClosed(); }
    }
  }, 20000);
}
function joinErr(e) {
  const m = String((e && (e.message || e.msg)) || '');
  if (m.includes('room_not_found')) return t('rm.no_such');
  if (m.includes('room_full')) return t('rm.err_full');
  if (m.includes('banned')) return t('rm.err_banned');
  if (m.includes('expired') || m.includes('room_closed')) return t('rm.err_expired');
  if (m.includes('signin_required')) return t('rm.need_account');
  return t('rm.err_generic');
}

const first = (name) => { const s = String(name || '').trim(); return s ? s[0] : '؟'; };

const cleanUp = () => { for (const a of AUDIO.values()) a.remove(); AUDIO.clear(); };
let active = null; // الغرفة المفتوحة، عشان نقفلها لو المستخدم خرج من الشاشة

// رسالة فشل الاتصال المباشر: بتقول السبب واللي يعمله المستخدم، والزرار بيعيد المحاولة
// من غير ما يخرج من الروم أو يعمل ريفريش (الريفريش كان بيضيّع الشات والمستند).
export function iceFailNotice(reason, onRetry) {
  const box = notice(reason === 'no-candidates' ? t('rm.ice_nocand') : t('rm.ice_nopath'), 'error');
  const btn = h('button', { class: 'btn', type: 'button' }, t('rm.ice_retry'));
  btn.addEventListener('click', () => { box.remove(); try { onRetry && onRetry(); } catch { /* ignore */ } });
  box.append(h('div', { class: 'row gap wrap', style: 'margin-top:.6rem' }, btn));
  return box;
}

export async function render(host, { params }) {
  const root = h('div', { class: 'room', dir: uiDir(), lang: uiLang() }); host.append(root);
  cleanUp();
  // روم محفوظ من محاولة سابقة (الضيف اللي احتاج يعمل حساب): بنرجّعه له بدل ما يضيع.
  let savedRoom = '';
  try { savedRoom = String(sessionStorage.getItem('kRoom') || ''); } catch { /* مش مشكلة */ }
  const room = String((params && params.r) || '').trim() || savedRoom;
  if (!C.signedIn()) {
    // اللي بيفتح لينك روم من غير حساب: بندخله ضيف بحساب مجهول على طول، من غير ما يعدي على تسجيل.
    root.append(spinner(t('rm.guest_join')));
    try { await C.signInGuest(); } catch { /* الحساب المجهول مش متاح دلوقتي */ }
    if (!C.signedIn()) {
      // مش متاح: بنحفظ الروم ونرجّعه له بعد ما يعمل حساب.
      if (room) { try { sessionStorage.setItem('kRoom', room); } catch { /* مش مشكلة */ } }
      clear(root);
      root.append(notice(t('rm.need_account')), h('a', { class: 'btn primary', href: '#/friends' }, t('rm.open_account')));
      // لو عمل الحساب ورجع للتاب ده، بندخله الروم على طول بدل ما يفضل واقف على شاشة «محتاج حساب».
      const retryEnter = () => { if (C.signedIn()) { document.removeEventListener('visibilitychange', retryEnter); window.removeEventListener('focus', retryEnter); render(host, { params }); } };
      document.addEventListener('visibilitychange', retryEnter); window.addEventListener('focus', retryEnter);
      return;
    }
    clear(root);
  }
  if (!room) { root.append(notice(t('rm.no_code'))); return; }
  // متصفح من غير WebRTC: نقول الحقيقة قبل ما ندخله، بدل ما «افحص الاتصال» يلوم الشبكة.
  if (!hasWebRTC()) {
    clear(root);
    root.append(
      h('div', { class: 'row between wrap' }, h('h1', {}, [icon('users'), ' ' + t('rm.title').trim()]),
        h('a', { class: 'btn', href: '#/friends' }, t('rm.back'))),
      notice(t('rm.no_webrtc'), 'error'));
    return;
  }
  root.append(spinner(t('rm.preparing')));
  let me;
  try { me = await C.myProfile(); } catch (e) { clear(root); root.append(notice(t('rm.acct_fail', { m: ((e && e.message) || '').slice(0, 60) }), 'error')); return; }
  // حساب مجهول (دخول باللينك من غير تسجيل) مالوش بروفايل: بنكمّل ببيانات فاضية بدل ما الصفحة تقع.
  if (!me) { const s0 = C.session() || {}; me = { id: s0.user_id || '', username: '', display_name: '' }; }
  clear(root);
  // مفتاح القناة من السيرفر: من غير حساب مسجل مفيش مفتاح، فمفيش دخول للروم.
  let access = ''; let roomKey = '';
  try { access = await C.accessToken(); roomKey = await C.rpc('room_token', { p_room: room }); }
  catch (e) { clear(root); root.append(notice(t('rm.need_account'), 'error'), h('a', { class: 'btn primary', href: '#/friends' }, t('rm.open_account'))); return; }
  if (!roomKey) { clear(root); root.append(notice(t('rm.open_fail', { m: 'no_room_key' }), 'error')); return; }

  // حاجز وقت على نداءات السيرفر: قفل الجلسة في العميل ممكن يعلّق النداء للأبد،
  // والزرار كان بيفضل معطّل والشاشة واقفة من غير أي رسالة. بعد ٨ ثواني بنقول الحقيقة.
  const rpcT = (fn, args, ms = 8000) => Promise.race([
    C.rpc(fn, args),
    new Promise((_, rej) => setTimeout(() => { const er = new Error('rpc_timeout'); er.code = 'rpc_timeout'; rej(er); }, ms)),
  ]);

  const startBtn = h('button', { class: 'btn primary big', onclick: async () => {
    if (startBtn.disabled) return;
    startBtn.disabled = true;
    const disp = (me.display_name || me.username || '') || (C.isGuest() ? t('rm.guest_name') : null);
    // الغرفة الشخصية كودها بيتولد على الجهاز ومش موجود على السيرفر: بنعمل صفها مرة واحدة (room_ensure)
    // وبعدها نعيد المحاولة. الدالة إضافية على السيرفر، وبتعيد استخدام قيود room_create.
    let resolved = room;
    const joinOnce = async () => {
      try { return await rpcT('room_join', { p_slug: room, p_display: disp }); }
      catch (e0) {
        const em = String((e0 && (e0.message || e0.msg)) || '');
        if (!(em.includes('room_not_found') && isPersonalCode(room))) throw e0;
        // الكود القصير بيتحوّل لسلَغ روم حقيقي (الدالة إضافية على السيرفر، وبتحترم حدود room_create).
        resolved = String(await rpcT('room_ensure', { p_code: room }) || room);
        return await rpcT('room_join', { p_slug: resolved, p_display: disp });
      }
    };
    try {
      let j = null;
      // محاولة تانية أوتوماتيك قبل ما نعرض أي رسالة فشل: نداء واحد بيفشل مش معناه إن الغرفة مقفولة.
      try { j = await joinOnce(); }
      catch (e1) { checkLine.textContent = t('rm.check_try'); await new Promise((r) => setTimeout(r, 1200)); j = await joinOnce(); }
      curSlug = resolved; curPublic = !!(j && j.is_public); curName = String((j && j.name) || '').trim(); if (j) { serverMembers = Array.isArray(j.members) ? j.members : []; myKey = String(j.my_key || ''); hostKey = String(j.host_key || '');
        try { myRole = String(j.role || ''); ownerId = String(j.owner_id || ''); if (j.perms) myPerms = { can_mic: j.perms.can_mic !== false, can_cam: !!j.perms.can_cam, can_chat: j.perms.can_chat !== false, can_vn: j.perms.can_vn !== false }; } catch { /* سيرفر قديم */ } try { sessionStorage.removeItem('kRoom'); } catch { /* مش مشكلة */ } } if (PERMS_UI) { try { await loadPerms(); } catch { /* السيرفر لسه من غير دوال الصلاحيات */ } } }
    catch (e) {
      const m = String((e && (e.message || e.msg)) || '');
      // كود غلط أو روم قفل: قبل كده كنا بنكمّل وندخل روم مش موجود على السيرفر خالص
      // (روم وهمي: مفيش سقف ولا صلاحية ولا حد تاني يقدر يدخله). دلوقتي بنقول الحقيقة.
      // كود الروم الشخصية ٥ حروف من أبجدية community.js ومالوش صف في الداتابيز خالص،
      // فـroom_not_found عليه مسار شرعي (قناة مباشرة بالكود) — لازم يكمّل زي الأول.
      if (m.includes('room_not_found') && !isPersonalCode(room)) {
        clear(root);
        root.append(
          h('div', { class: 'row between wrap' }, h('h1', {}, [icon('users'), ' ' + t('rm.title').trim()]),
            h('a', { class: 'btn', href: '#/friends' }, t('rm.back'))),
          notice(t('rm.no_such'), 'error'),
          h('div', { class: 'row gap wrap' }, h('a', { class: 'btn primary', href: '#/rooms' }, t('rm.new_room'))),
        );
        return;
      }
      // النداء ما ردّش في الوقت: رسالة مفهومة بدل زرار معطّل للأبد.
      const em2 = String((e && (e.code || e.message || e.msg)) || '');
      checkLine.textContent = em2.includes('rpc_timeout')
        ? 'السيرفر مش بيرد دلوقتي. اقفل الصفحة وافتحها تاني، ولو فضلت كده جرّب بعد شوية.'
        : joinErr(e);
      return;
    }
    finally { startBtn.disabled = false; } // الزرار بيرجع شغال في كل الحالات، حتى لو النداء رمى استثناء
    enter();
    startHb(() => { serverLeave(); location.hash = '#/rooms'; }, (r) => { try { if (hbHook) hbHook(r); } catch { /* ignore */ } },
      () => { serverLeave(); try { if (active) active.leave(); } catch { /* ignore */ } toast(t('rm.kicked'), 'error', 6000); location.hash = '#/rooms'; });
  } }, [icon('users'), ' ' + t('rm.enter').trim()]);
  const checkLine = h('p', { class: 'muted small', role: 'status' }, t('rm.check_idle'));
  const checkBtn = h('button', { class: 'btn', type: 'button' }, t('rm.check'));
  checkBtn.addEventListener('click', async () => {
    checkBtn.disabled = true; checkLine.textContent = t('rm.check_try');
    const r = await checkRoom({ room, me: me.id, token: access, roomKey });
    checkBtn.disabled = false;
    checkLine.textContent = r === 'ok' ? t('rm.check_ok') : r === 'no-ice' ? t('rm.check_noice') : r === 'unsupported' ? t('rm.no_webrtc') : t('rm.check_fail');
  });
  const gate = h('section', { class: 'card' },
    h('h2', { style: 'margin-top:0' }, t('rm.before')),
    h('ul', { class: 'room-warn', style: 'margin:.4rem 0 .8rem; padding-inline-start:1.1rem' },
      ...WARNINGS().map((w) => h('li', { style: 'margin:.35rem 0' }, w))),
    checkBtn, checkLine,
    startBtn,
    h('p', { class: 'muted small', style: 'margin-top:.6rem' }, t('rm.mic_ask')));
  root.append(
    h('div', { class: 'row between wrap' }, h('h1', {}, [icon('users'), ' ' + t('rm.title').trim()]),
      h('a', { class: 'btn', href: '#/friends' }, t('rm.back'))),
    gate,
  );

  let ctrl = null;
  // حالة الأعضاء من السيرفر لازم تكون في نطاق الصفحة: بتتظبط في هاندلر الانضمام قبل ما enter() تشتغل.
  let serverMembers = []; let myKey = ''; let hostKey = '';
  let hbHook = null; // enter() بتحط هنا مستهلك النبضة (تحديث الصلاحيات)
  let noMic = false;
  // الميكروفون لسه ما اتقررش (بنسأل المتصفح على الإذن): الشاشة ما تقولش «شغال» في اللحظة دي.
  let micPending = true;
  let memberPoll = null; // تحديث دوري لقايمة الأعضاء من السيرفر (مصدر الحقيقة)

  function enter() {
    clear(root);
    // شريط تنقل التطبيق تحت كان بيغطّي زراير الروم على الموبايل؛ الكلاس ده بيخفيه.
    try { document.body.classList.add('room-nonav'); } catch { /* ignore */ }
    // الحشوة العامة بتتشال بس بعد الدخول الفعلي، مش على شاشة التحذير.
    try { document.body.classList.add('room-page'); } catch { /* مش مشكلة */ }
    const myName = me.display_name || me.username || '';

    // ---------- حالة المشاركين ----------
    let lastPeers = [];
    const speaking = new Map(); // id -> bool
    const mutedMap = new Map(); // id -> bool
    const hands = new Map(); // id -> bool
    let myMuted = false;
    let myHand = false;
    // أعضاء الغرفة من السيرفر (وقت الانضمام الحقيقي + مين صاحب الروم)، مش من ساعة الجهاز.
    // ---------- الصلاحيات ----------
    // myRole فاضي = السيرفر لسه مافيهوش دوال الصلاحيات، فالشاشة ترجع للسلوك القديم بهدوء.
    let myRole = ''; let ownerId = '';
    let myPerms = { can_mic: true, can_cam: false, can_chat: true, can_vn: true };
    const permMap = new Map(); // member_key -> { can_mic, can_cam, can_chat, can_vn }
    const permsOn = () => PERMS_UI && !!myRole;
    const canManage = () => myRole === 'owner' || myRole === 'mod';
    // اسم العضو من مفتاحه: مفتاح السيرفر (hash) مش نفس معرّف الـpeer، فالجسر هو الاسم
    // (نفس اللي بيتعمله في isAdminPerson). لو الاسم مش موجود بنقول «حد في الغرفة».
    const nameOf = (key) => {
      if (key === myKey) return myName || t('rm.you');
      const m = serverMembers.find((x) => x && String(x.key) === String(key));
      return (m && m.name) || t('rm.someone');
    };
    // الكتم الحقيقي في اتجاه الاستقبال: صوت العضو الممنوع بيتقفل عند اللي بيسمع،
    // حتى لو جهازه ما التزمش. الجسر بالاسم لأن الـpeer معرّفه user id مش member key.
    const applyAudioPerms = () => {
      for (const [id, a] of AUDIO) {
        if (!a) continue;
        const p = lastPeers.find((x) => x && x.id === id);
        const m = p && p.name ? serverMembers.find((x) => x && (x.name || '') === p.name) : null;
        const cur = m ? permMap.get(String(m.key)) : null;
        a.muted = !!(cur && cur.can_mic === false);
      }
    };

    // قراءة الصلاحيات من السيرفر (room_perms_get): بتملا permMap وتحدد دوري (owner/mod/member).
    // مفيش أي تعديل على room_join؛ النداء ده إضافي وبيتقفل مع PERMS_UI.
    async function loadPerms() {
      if (!curSlug) return null;
      const pg = await C.rpc('room_perms_get', { p_slug: curSlug });
      if (!pg || !Array.isArray(pg.perms)) return null;
      permMap.clear();
      for (const row of pg.perms) {
        if (!row || !row.member_key) continue;
        permMap.set(String(row.member_key), {
          can_mic: row.can_mic !== false, can_cam: !!row.can_cam, can_chat: row.can_chat !== false, can_vn: row.can_vn !== false,
          role: String(row.role || 'member'),
        });
      }
      const hk = String(pg.host_key || hostKey || '');
      const mine = permMap.get(String(myKey)) || null;
      if (mine) myPerms = { can_mic: mine.can_mic, can_cam: mine.can_cam, can_chat: mine.can_chat, can_vn: mine.can_vn };
      myRole = myKey && hk && String(myKey) === hk ? 'owner' : (mine && mine.role === 'mod' ? 'mod' : 'member');
      ownerId = hk;
      try { enforceMine(); } catch { /* لسه ما اتبناش */ }
      try { applyAudioPerms(); } catch { /* ignore */ }
      try { syncPermsTab(); drawPeople(); drawPerms(); } catch { /* ignore */ }
      return pg;
    }

    // ---------- تحليل الصوت: الإطار بيتحرك مع الكلام ----------
    let AC = null;
    const an = new Map(); // id -> { src, node, data, stream }
    const attach = (id, stream) => {
      if (!stream) return;
      try {
        const old = an.get(id);
        // نفس الستريم: مفيش حاجة نعملها (الفحص بينادي كل شوية).
        if (old && old.stream === stream && old.node) return;
        // ستريم جديد (الميك اتفصل ورجع، أو زرار «جرّب الميكروفون»): نفك القديم ونربط الجديد،
        // وإلا المؤشر بيفضل واقف على ستريم ميت مهما اتكلمت.
        if (old) { try { old.src && old.src.disconnect(); } catch { /* اتفصل */ } try { old.node && old.node.disconnect(); } catch { /* اتفصل */ } an.delete(id); }
        if (!AC) AC = new (window.AudioContext || window.webkitAudioContext)();
        if (AC.state === 'suspended') AC.resume().catch(() => {});
        const src = AC.createMediaStreamSource(stream);
        const node = AC.createAnalyser();
        node.fftSize = 512;
        src.connect(node);
        an.set(id, { src, node, data: new Uint8Array(node.frequencyBinCount), stream });
      } catch { /* المتصفح مش مساعد */ }
    };
    const levelOf = (id) => {
      const rec = an.get(id);
      if (!rec) return 0;
      try { rec.node.getByteFrequencyData(rec.data); } catch { return 0; }
      let s = 0;
      for (let i = 0; i < rec.data.length; i++) s += rec.data[i];
      return s / rec.data.length / 255;
    };

    // ---------- شريط علوي ----------
    const topCount = h('span', { class: 'badge' }, t('rm.only_you'));
    const topAdmin = h('span', { class: 'badge' }, t('rm.admin') + ': —');
    const topType = h('span', { class: 'badge' }, t(curPublic === true ? 'rm.public' : 'rm.private'));
    const linkBtn = h('button', { class: 'btn', type: 'button', onclick: async () => { try { await navigator.clipboard.writeText(location.href); toast(t('rm.link_copied'), 'success'); } catch { prompt(t('rm.copy_prompt'), location.href); } } }, [icon('share'), ' ' + t('rm.link')]);
    const leaveBtnTop = h('button', { class: 'btn danger', type: 'button', onclick: () => leaveNow() }, t('rm.leave'));

    // ---------- شبكة المشاركين ----------
    const stage = h('div', { class: 'room-stage' });
    const statusLine = h('p', { class: 'room-status', role: 'status' }, t('rm.s_connecting'));
    // المتصفح ممكن يرفض تشغيل صوت المشاركين تلقائيًا. قبل كده كنا بنقول «دوس على الشاشة» ومفيش حاجة بتتغطس،
    // والصوت بيفضل واقف. دلوقتي فيه زرار حقيقي بيعيد تشغيل كل صوت ما اشتغلتش، من غير ما يغيّر الكتم.
    const blockedAudio = new Set();
    const audioBtn = h('button', { class: 'btn primary', type: 'button', style: 'display:none;margin:.4rem auto' }, t('rm.audio_btn'));
    const syncAudioBtn = () => { audioBtn.style.display = blockedAudio.size ? '' : 'none'; };
    // نتيجة play() بتتجاهل لو العنصر اتشال قبل ما الوعد يرجع (المشارك خرج وهو ممنوع).
    const tryPlay = (id, a) => a.play().then(() => { if (AUDIO.get(id) !== a) return; blockedAudio.delete(id); syncAudioBtn(); }).catch(() => { if (AUDIO.get(id) !== a) return; blockedAudio.add(id); syncAudioBtn(); });
    audioBtn.addEventListener('click', async () => {
      for (const [id, a] of AUDIO) {
        if (!a.paused) { blockedAudio.delete(id); continue; }
        try { await a.play(); blockedAudio.delete(id); } catch { blockedAudio.add(id); }
      }
      syncAudioBtn();
      if (blockedAudio.size) toast(t('rm.audio_still'), 'error');
    });
    // الحالة بتتحسب من حالة الاتصال الحقيقية (connectionState) مش من وجود اليوزر في الغرفة.
    let curStatus = 'connecting';
    let retryN = 1;      // رقم محاولة إعادة الاتصال الحالية
    let micErr = false;  // آخر حاجة حصلت للميكروفون كانت مشكلة
    let micState = '';   // mic-denied / mic-missing / mic-busy / mic-unsupported / mic-failed
    const retryBtn = h('button', { class: 'btn small', type: 'button', hidden: true, onclick: () => { try { active && active.retryNow(); } catch { /* ignore */ } curStatus = 'reconnecting'; paintStatus(); } }, t('rm.retry_now'));
    // إعادة طلب الميكروفون بعد ما المستخدم يسمح من المتصفح: من غير خروج ودخول.
    const micRetryBtn = h('button', { class: 'btn small', type: 'button', hidden: true }, t('rm.mic_retry'));
    micRetryBtn.addEventListener('click', async () => {
      micRetryBtn.disabled = true;
      let ok = false;
      try { ok = await (active && active.retryMic ? active.retryMic() : false); } catch { ok = false; }
      micRetryBtn.disabled = false;
      if (ok) { micErr = false; noMic = false; myMuted = false; mutedMap.set(me.id, false); setMicUi(); drawStage(); if (lastPeers.some((p) => p.state === 'connected')) curStatus = 'online'; }
      paintStatus();
    });
    const paintStatus = () => {
      const connected = lastPeers.some((p) => p.state === 'connected');
      const weak = lastPeers.some((p) => p.state === 'disconnected' || p.state === 'failed');
      // مشكلة الميكروفون بتتعرض الأول، لأنها اللي المستخدم لازم يعالجها، وبعدها حالة الاتصال.
      const micMsg = micPending && !micErr ? t('rm.s_mic_pending') : !micErr ? '' : micState === 'mic-blocked' ? t('rm.s_mic_blocked')
        : micState === 'mic-lost' ? t('rm.s_mic_lost')
        : micState === 'mic-slow' ? t('rm.s_mic_slow')
        : micState === 'mic-denied' ? t('rm.s_mic_denied')
        : micState === 'mic-missing' ? t('rm.s_mic_missing')
        : micState === 'mic-busy' ? t('rm.s_mic_busy')
        : micState === 'mic-insecure' ? t('rm.s_mic_https')
        : micState === 'mic-unsupported' ? t('rm.s_mic_unsupported')
        : t('rm.s_nomic');
      statusLine.textContent = micMsg ? (connected ? micMsg + ' ' + t('rm.only_listening') : micMsg)
        : curStatus === 'denied' ? t('rm.s_denied')
        : curStatus === 'dead' ? t('rm.reconnect_dead')
        : curStatus === 'reconnecting' ? (retryN > 1 ? t('rm.reconnecting_n', { n: retryN }) : t('rm.reconnecting'))
        : curStatus === 'back' ? t('rm.reconnected')
        : curStatus === 'error' ? t('rm.s_error')
        : curStatus === 'offline' || curStatus === 'ice-fail' ? t('rm.s_offline')
        : connected ? (noMic ? t('rm.s_online_nomic') : t('rm.s_online'))
        : weak ? t('rm.sound_weak')
        : lastPeers.length ? t('rm.connecting_peer')
        : t('rm.alone');
      try { retryBtn.hidden = curStatus !== 'dead'; } catch { /* ignore */ }
      try { micRetryBtn.hidden = !micErr; } catch { /* ignore */ }
    };

    // سطر المستخدم بخصوص الميكروفون بيطلع من نفس مصدر سطر الحالة. قبل كده كان كل واحد
    // بيتحسب لوحده، فكان ممكن سطر يقول «المتصفح ما ردّش» وسطر جنبه يقول «الميكروفون شغال».
    const myMicLabel = () => {
      if (micErr) return micState === 'mic-slow' ? t('rm.mic_wait_perm') : t('rm.mic_off');
      if (micPending) return t('rm.mic_pending');
      if (noMic) return t('rm.mic_off');
      if (mutedMap.get(me.id)) return t('rm.mic_off');
      return t('rm.mic_on');
    };

    // ---------- أرقام المكالمة على الشاشة ----------
    // بتظهر لوحدها بعد ٦٠ ثانية، أو بالضغط على سطر الحالة. كل رقم جنبه كلامه، والألوان
    // بتقول الرقم وحش ولا كويس، عشان المستخدم يقراها من موبايله من غير كونسول.
    const diag = h('div', { class: 'room-diag', style: 'display:none;max-width:34rem;margin:.5rem auto 0;font-size:.85rem;line-height:1.85' });
    const diagRows = {};
    const diagRow = (key, label) => {
      const v = h('span', { style: 'font-weight:700' }, t('rm.diag_none'));
      diagRows[key] = v;
      return h('div', { style: 'display:flex;justify-content:space-between;gap:.75rem;padding:.12rem 0;border-bottom:1px solid rgba(127,127,127,.18)' },
        h('span', { style: 'opacity:.75' }, label), v);
    };
    const tone = (ms, good, ok) => (ms == null ? 'inherit' : ms <= good ? '#1a7f37' : ms <= ok ? '#a15c00' : '#b42318');
    diag.append(
      diagRow('rtt', t('rm.diag_rtt')),
      diagRow('loss', t('rm.diag_loss')),
      diagRow('drops', t('rm.diag_drops')),
      diagRow('back', t('rm.diag_back')),
      h('div', { class: 'muted', style: 'font-size:.78rem;margin-top:.35rem' }, t('rm.diag_hint')),
    );
    let diagOn = false; let diagTimer = null; let diagPoll = null;
    const paintDiag = async () => {
      let st = null;
      try { st = await (active && active.stats ? active.stats() : null); } catch { st = null; }
      if (!st) { diagRows.rtt.textContent = t('rm.diag_wait'); return; }
      const peer = (st.peers || [])[0] || {};
      const rttMs = typeof peer.rtt === 'number' ? Math.round(peer.rtt * 1000) : null;
      const recv = typeof peer.recv === 'number' ? peer.recv : 0;
      const lost = typeof peer.lost === 'number' ? peer.lost : null;
      const lossPct = lost == null ? null : (lost + recv > 0 ? (lost / (lost + recv)) * 100 : 0);
      const drops = typeof st.drops === 'number' ? st.drops : 0;
      const back = (st.reconnectMs && st.reconnectMs.length) ? st.reconnectMs[st.reconnectMs.length - 1] : null;
      diagRows.rtt.textContent = rttMs == null ? t('rm.diag_none') : rttMs + ' ' + t('rm.ms');
      diagRows.rtt.style.color = tone(rttMs, 150, 300);
      diagRows.loss.textContent = lossPct == null ? t('rm.diag_none') : lossPct.toFixed(1) + '٪';
      diagRows.loss.style.color = lossPct == null ? 'inherit' : lossPct < 1 ? '#1a7f37' : lossPct < 3 ? '#a15c00' : '#b42318';
      diagRows.drops.textContent = String(drops);
      diagRows.drops.style.color = drops === 0 ? '#1a7f37' : drops <= 2 ? '#a15c00' : '#b42318';
      diagRows.back.textContent = back == null ? t('rm.diag_none') : Math.round(back) + ' ' + t('rm.ms');
      diagRows.back.style.color = tone(back, 3000, 8000);
    };
    const showDiag = (on) => {
      diagOn = on;
      diag.style.display = on ? 'block' : 'none';
      try { clearInterval(diagPoll); } catch { /* ignore */ }
      diagPoll = null;
      if (on) { paintDiag(); diagPoll = setInterval(paintDiag, 5000); }
    };
    statusLine.addEventListener('click', () => showDiag(!diagOn));
    statusLine.style.cursor = 'pointer';
    statusLine.title = t('rm.diag_hint');
    // لوحة الأرقام بتفتح بس لما المستخدم يدوس على سطر الحالة — ما تفتحش لوحدها وتزحم الشاشة.

    const tile = (p) => {
      const isMe = p.id === me.id;
      const sp = !!speaking.get(p.id);
      const mu = !!mutedMap.get(p.id);
      const hd = !!hands.get(p.id);
      const avatar = h('div', { class: 'room-avatar' + (sp ? ' speaking' : '') }, first(p.name));
      if (mu) avatar.append(h('span', { class: 'room-badge-mic', title: t('rm.muted_badge') }, icon('mic-off')));
      if (hd) avatar.append(h('span', { class: 'room-badge-hand', title: t('rm.hand') }, '✋'));
      return h('div', { class: 'room-person' + (isMe ? ' me' : '') },
        avatar,
        h('div', { class: 'room-pname' }, (p.name || t('rm.friend')) + (isMe ? ' · ' + t('rm.you') : '')),
        h('div', { class: 'room-pstate muted small' }, isMe
          ? (sp && !mu && !noMic && !micErr && !micPending ? t('rm.speaking_me') : myMicLabel())
          : (sp ? t('rm.speaking') : mu ? t('rm.muted_badge') : (p.state === 'connected' ? t('rm.connected') : t('rm.connecting_peer')))));
    };

    // الأدمن: صاحب الروم زي ما السيرفر قاله، وإلا أول واحد انضم (ترتيب السيرفر).
    const hostMember = () => serverMembers.find((m) => m && String(m.key) === hostKey) || serverMembers[0] || null;
    const hostName = () => { const hM = hostMember(); if (!hM) return ''; return String(hM.key) === myKey ? myName : (hM.name || ''); };
    const isAdminPerson = (p) => { const hM = hostMember(); if (!hM) return false; return p.id === me.id ? String(hM.key) === myKey : (!!hM.name && (p.name || '') === hM.name); };
    const drawStage = () => {
      clear(stage);
      const list = [{ id: me.id, name: myName, live: true, state: 'connected' }, ...lastPeers];
      // الأعضاء من السيرفر (room_join) هم المصدر: اللي داخل جديد ما بيوصلهش حضور اللي قبله،
      // فالقايمة كانت بتفضل «انت بس لسه». بنضيف من السيرفر أي حد مش في قناة الحضور.
      const seenNames = new Set(list.map((p) => (p.name || '').trim()));
      for (const m of serverMembers) {
        if (!m || !m.key || String(m.key) === myKey) continue;
        const nm = String(m.name || '').trim();
        if (nm && seenNames.has(nm)) continue;
        if (nm) seenNames.add(nm);
        list.push({ id: 'srv:' + String(m.key), name: nm || t('rm.someone'), live: false, state: 'new' });
      }
      for (const p of list) stage.append(tile(p));
      topCount.textContent = list.length > 1 ? t('rm.in_room', { n: list.length }) : t('rm.only_you');
      // الأدمن من بيانات السيرفر (صاحب الروم، وترتيب الانضمام بوقت السيرفر) مش من ساعة كل جهاز.
      topAdmin.textContent = t('rm.admin') + ': ' + (hostName() || '—');
      // الحالة: مفيش حد / الاتصال ضعيف / الصوت واصل
      paintStatus();
      drawPeople();
      for (const id of [...says.keys()]) paintSay(id);
    };

    // ---------- التابات: شات / اللي جوه ----------
    const tabChat = h('button', { class: 'room-tab active', type: 'button', role: 'tab', 'aria-selected': 'true' }, t('rm.chat'));
    const tabPeople = h('button', { class: 'room-tab', type: 'button', role: 'tab', 'aria-selected': 'false' }, t('rm.people'));
    const chatPanel = h('div', { class: 'card room-panel' });
    const peoplePanel = h('div', { class: 'card room-panel', hidden: true });
    // تاب الصلاحيات لصاحب الروم/المشرف بس، وبيظهر فقط لو السيرفر فيه دوال الصلاحيات.
    const permsPanel = h('div', { class: 'card room-panel', hidden: true });
    // التاب بتتبني قبل الدخول، ووقتها myRole لسه فاضي — فشرط الظهور بيتحسب بعد الدخول مش وقت البناء.
    // (قبل كده التاب ما كانتش بتظهر أبدًا لأن permsOn() كانت false وقت البناء.)
    const tabPerms = PERMS_UI ? h('button', { class: 'room-tab', type: 'button', role: 'tab', 'aria-selected': 'false', hidden: true }, t('rm.perms')) : null;
    // التابات نفسها لسه بتتبني لما الصلاحيات توصل في الدخول التلقائي، فبنستنى جاهزيتها قبل ما نغيّر التاب النشطة.
    let tabsReady = false;
    function syncPermsTab() { if (!tabPerms) return; const show = permsOn() && canManage(); tabPerms.hidden = !show; if (!show && tabsReady) showTab('chat'); }
    const showTab = (which) => {
      const isChat = which === 'chat'; const isPeople = which === 'people'; const isPerms = which === 'perms';
      tabChat.classList.toggle('active', isChat); tabPeople.classList.toggle('active', isPeople);
      tabChat.setAttribute('aria-selected', String(isChat)); tabPeople.setAttribute('aria-selected', String(isPeople));
      if (tabPerms) { tabPerms.classList.toggle('active', isPerms); tabPerms.setAttribute('aria-selected', String(isPerms)); }
      chatPanel.hidden = !isChat; peoplePanel.hidden = !isPeople; permsPanel.hidden = !isPerms;
      if (isPeople) drawPeople();
      if (isPerms) drawPerms();
    };
    tabChat.addEventListener('click', () => showTab('chat'));
    tabPeople.addEventListener('click', () => showTab('people'));
    if (tabPerms) tabPerms.addEventListener('click', () => showTab('perms'));
    tabsReady = true;
    try { syncPermsTab(); } catch { /* ignore */ }

    // ---------- الشات ----------
    const chatList = h('div', { class: 'room-chat', role: 'log', 'aria-live': 'polite' });
    const chatIn = h('textarea', { class: 'input', rows: '1', placeholder: t('rm.chat_ph'), 'aria-label': t('rm.chat_ph'), style: 'min-height:42px;resize:vertical' });
    const vnBtn = h('button', { class: 'btn', type: 'button' }, t('rm.vn_record'));
    const sendBtn = h('button', { class: 'btn primary', type: 'button', onclick: () => sendChat() }, t('rm.send'));
    // ---------- مساعد الغرفة ----------
    // بيستخدم نفس الـworker بتاع «اسأل» (Workers AI). مفيش مفتاح في الويب، والغرفة الخاصة المساعد فيها مقفول افتراضيًا.
    let aiOn = false;
    const aiChip = h('button', { class: 'room-ai-chip', type: 'button', 'aria-pressed': 'false' }, t('rm.ai_off_state'));
    const setAi = (on) => {
      aiOn = !!on;
      aiChip.classList.toggle('on', aiOn);
      aiChip.setAttribute('aria-pressed', String(aiOn));
      aiChip.textContent = aiOn ? t('rm.ai_on') : t('rm.ai_off_state');
    };
    aiChip.addEventListener('click', () => setAi(!aiOn));
    const aiBtn = h('button', { class: 'btn', type: 'button' }, t('rm.ai_ask'));
    async function askAssistant(q) {
      const b = h('div', { class: 'room-msg ai' }, h('span', { class: 'room-who' }, t('rm.ai_name')));
      const body = h('div', { dir: 'auto' }, t('rm.ai_thinking'));
      b.append(body); chatList.append(b); atBottom();
      try {
        let full = '';
        await askFree(q, { context: '', onToken: (piece, all) => { full = all; body.textContent = all; atBottom(); } });
        if (!String(full).trim()) body.textContent = t('rm.ai_down');
      } catch { body.textContent = t('rm.ai_down'); }
      atBottom();
    }
    aiBtn.addEventListener('click', () => {
      if (!aiOn) { toast(t('rm.ai_off'), 'info'); chatIn.focus(); return; }
      const q = String(chatIn.value || '').trim().replace(/^@ai\s*/i, '');
      if (!q) { chatIn.focus(); return; }
      chatIn.value = '';
      askAssistant(q);
    });
    // مربع الكتابة وأزراره مثبتين فوق شريط الروم، عشان ما يختفوش تحته مهما عملت سكرول.
    chatPanel.append(chatList, h('div', { class: 'room-compose' },
      h('div', { class: 'row gap wrap' }, aiChip, vnBtn, aiBtn),
      h('div', { class: 'row gap', style: 'margin-top:.35rem;align-items:flex-start' }, chatIn, sendBtn)));
    const atBottom = () => { try { chatList.scrollTop = chatList.scrollHeight; } catch { /* مش مشكلة */ } };
    const bubble = (who, mine) => h('div', { class: 'room-msg' + (mine ? ' mine' : '') }, h('span', { class: 'room-who' }, who || t('rm.friend')));
    function sendChat() {
      const text = String(chatIn.value || '').trim();
      if (!text) return;
      if (permsOn() && myPerms.can_chat === false) { toast(t('rm.perm_no_chat'), 'error'); return; }
      if (!ctrl) { toast(t('rm.send_offline'), 'error'); return; }
      // @ai في أول الرسالة = سؤال للمساعد، مش رسالة للغرفة.
      if (/^@ai(\s|$)/i.test(text)) {
        if (!aiOn) { toast(t('rm.ai_off'), 'info'); return; }
        const q = text.replace(/^@ai\s*/i, '').trim();
        if (!q) { chatIn.focus(); return; }
        chatIn.value = '';
        askAssistant(q);
        return;
      }
      // حد الرسالة: ٨٠٠ حرف. النص الأطول ما بيتبعتش خالص — قبل كده كان بيتقص في صمت
      // (أول ٨٠٠ بس يوصل، والخانة تتمسح، فآخر الرسالة يضيع من غير ما حد يعرف).
      if (text.length > CHAT_MAX) { toast(t('rm.msg_too_long', { n: CHAT_MAX }), 'error'); chatIn.focus(); return; }
      const id = 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
      // الإرسال الأول، والفقاعة بعد النجاح بس: قبل كده كانت الفقاعة بتظهر والنص بيتمسح
      // حتى لو السوكت كان مقفول والرسالة ما خرجتش من الجهاز أصلًا.
      const sent = ctrl.send({ t: 'chat', id, text, at: Date.now() });
      if (!sent) { toast(t('rm.send_failed'), 'error'); chatIn.focus(); return; }
      addText({ from: me.id, name: myName, text, at: Date.now() });
      chatIn.value = '';
    }
    function addText(m) {
      const b = bubble(m.name, m.from === me.id);
      b.append(h('div', { dir: 'auto' }, String(m.text || '').slice(0, 800)));
      chatList.append(b); atBottom();
      showSay(m.from, m.text);
    }
    function addVoice(m) {
      const b = bubble(m.name, m.from === me.id);
      const a = h('audio', { controls: true, preload: 'none' });
      a.src = 'data:' + (m.mime || 'audio/webm') + ';base64,' + m.data;
      b.append(a, h('div', { class: 'muted small' }, String(m.dur || 0) + 's'));
      chatList.append(b); atBottom();
    }
    // سطر نظام في الشات: قرار صلاحية أو طرد بيتكتب في الشات نفسه، مش في الهوا.
    const addSys = (text) => { if (!text) return; chatList.append(h('div', { class: 'room-msg sys' }, h('span', {}, text))); atBottom(); };
    const permLabel = (f) => t('rm.perm_' + String(f).replace('can_', ''));
    const permLine = (d) => {
      const what = permLabel(d.field);
      return t(d.value ? 'rm.sys_on' : 'rm.sys_off', { who: nameOf(d.key), what });
    };
    // تطبيق صلاحية على نفسي: المايك الممنوع بيتقفل فورًا، والشات/الصوتي بيتقفل زرهم.
    const enforceMine = () => {
      if (!permsOn()) return;
      if (myPerms.can_mic === false && !myMuted) { myMuted = true; mutedMap.set(me.id, true); try { ctrl && ctrl.mute(true); } catch { /* ignore */ } }
      try { setMicUi(); } catch { /* لسه ما اتبناش */ }
      try { vnBtn.disabled = myPerms.can_vn === false; } catch { /* ignore */ }
      try { sendBtn.disabled = myPerms.can_chat === false; } catch { /* ignore */ }
      try { drawStage(); } catch { /* ignore */ }
    };
    // تغيير صلاحية عضو: السيرفر الأول، ولو نجح بنبلّغ الغرفة عشان الكتم يبقى في الاتجاهين.
    const setPerm = async (key, field, value) => {
      try { await C.rpc('room_set_perm', { p_slug: curSlug, p_target: key, p_field: field, p_value: !!value }); }
      catch (e) {
        const m = String((e && (e.message || e.msg)) || '');
        toast(/function|not exist|schema|not found/i.test(m) ? t('rm.perm_off_server') : t('rm.perm_fail'), 'error');
        return false;
      }
      const cur = permMap.get(String(key)) || {}; cur[field] = !!value; permMap.set(String(key), cur);
      try { ctrl && ctrl.send({ t: 'perm', key: String(key), field, value: !!value }); } catch { /* ignore */ }
      if (String(key) === myKey) { myPerms[field] = !!value; enforceMine(); }
      applyAudioPerms(); addSys(permLine({ key: String(key), field, value: !!value }));
      try { drawPeople(); drawPerms(); } catch { /* ignore */ }
      return true;
    };
    const setAll = async (field, value) => {
      try { await C.rpc('room_set_perm_all', { p_slug: curSlug, p_field: field, p_value: !!value }); }
      catch (e) {
        const m = String((e && (e.message || e.msg)) || '');
        toast(/function|not exist|schema|not found/i.test(m) ? t('rm.perm_off_server') : t('rm.perm_fail'), 'error');
        return;
      }
      for (const p of lastPeers) {
        const m = serverMembers.find((x) => x && (x.name || '') === (p.name || ''));
        if (!m) continue;
        const cur = permMap.get(String(m.key)) || {}; cur[field] = !!value; permMap.set(String(m.key), cur);
        try { ctrl && ctrl.send({ t: 'perm', key: String(m.key), field, value: !!value }); } catch { /* ignore */ }
      }
      applyAudioPerms(); addSys(t(value ? 'rm.sys_all_on' : 'rm.sys_all_off', { what: permLabel(field) }));
      try { drawPeople(); drawPerms(); } catch { /* ignore */ }
    };
    const setRole = async (key, role, name) => {
      try { await C.rpc('room_set_role', { p_slug: curSlug, p_target: key, p_role: role }); }
      catch (e) {
        const m = String((e && (e.message || e.msg)) || '');
        toast(/function|not exist|schema|not found/i.test(m) ? t('rm.perm_off_server') : t('rm.perm_fail'), 'error');
        return;
      }
      const sm = serverMembers.find((x) => x && String(x.key) === String(key));
      if (sm) sm.role = role;
      addSys(t(role === 'mod' ? 'rm.sys_mod_on' : 'rm.sys_mod_off', { who: name || t('rm.friend') }));
      try { drawPerms(); drawPeople(); } catch { /* ignore */ }
    };
    // النبضة بترجّع الأعضاء بالأدوار والصلاحيات: بنحدّث وبنطبّق على نفسي.
    hbHook = (r) => {
      if (!PERMS_UI) return;
      if (!r || r.closed || !Array.isArray(r.members)) return;
      serverMembers = r.members;
      for (const m of r.members) {
        if (!m || !m.key) continue;
        const cur = permMap.get(String(m.key)) || {};
        if (typeof m.can_mic === 'boolean') cur.can_mic = m.can_mic;
        if (typeof m.can_cam === 'boolean') cur.can_cam = m.can_cam;
        if (typeof m.can_chat === 'boolean') cur.can_chat = m.can_chat;
        if (typeof m.can_vn === 'boolean') cur.can_vn = m.can_vn;
        permMap.set(String(m.key), cur);
        if (String(m.key) === myKey) {
          myPerms = { can_mic: cur.can_mic !== false, can_cam: !!cur.can_cam, can_chat: cur.can_chat !== false, can_vn: cur.can_vn !== false };
          enforceMine();
        }
      }
      applyAudioPerms();
      try { syncPermsTab(); drawPerms(); } catch { /* ignore */ }
    };
    // Enter وقت تركيب النص (IME) مش إرسال: المستخدم لسه بيركّب كلمة بلوحة المفاتيح.
    chatIn.addEventListener('keydown', (e) => { if (e.isComposing || e.keyCode === 229) return; if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendChat(); } });
    // لما الكيبورد يفتح الشريط الثابت بيطلع فوق القايمة، والقايمة مالهاش مكان تتحرك فيه.
    // بننزّل الصفحة لآخرها وقت الكتابة عشان آخر رسالة تفضل فوق الشريط مش تحته.
    const toBottom = () => { try { window.scrollTo(0, document.body.scrollHeight); } catch { /* ignore */ } };
    chatIn.addEventListener('focus', () => { setTimeout(toBottom, 120); setTimeout(toBottom, 400); });
    chatIn.addEventListener('input', toBottom);
    try {
      // --kb بيتغيّر على <html> لما الكيبورد يفتح/يقفل: بنتابع التغيير ده بدل ما نخمّن وقته.
      const kbWatch = new MutationObserver(() => { try { if (document.activeElement === chatIn) toBottom(); } catch { /* ignore */ } });
      kbWatch.observe(document.documentElement, { attributes: true, attributeFilter: ['style'] });
    } catch { /* مش مشكلة */ }

    // رسالة صوتية: من 1 لـ60 ثانية، بتتبعت على نفس القناة، ومفيش أي تسجيل بيتخزن عند حد.
    let recording = null;
    let roomEnded = false;
    const stopVoiceTracks = (stream) => stream?.getTracks().forEach((track) => track.stop());
    const cancelVoiceNote = () => {
      const note = recording;
      recording = null;
      if (!note) return;
      clearTimeout(note.timer);
      stopVoiceTracks(note.stream);
      if (note.recorder?.state === 'recording') {
        try { note.recorder.stop(); } catch { /* stopped */ }
      }
    };
    const toB64 = (blob) => new Promise((res) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result || '').split(',')[1] || ''); fr.onerror = () => res(''); fr.readAsDataURL(blob); });
    async function toggleRec() {
      if (roomEnded) return;
      if (recording?.recorder?.state === 'recording') { recording.recorder.stop(); return; }
      if (recording) return;
      if (permsOn() && myPerms.can_vn === false) { toast(t('rm.perm_no_vn'), 'error'); return; }
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !window.MediaRecorder) { toast(t('rm.vn_fail'), 'error'); return; }
      const note = { stream: null, recorder: null, timer: 0 };
      recording = note;
      vnBtn.disabled = true;
      try { note.stream = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch {
        if (recording === note) { recording = null; vnBtn.disabled = false; toast(t('rm.vn_denied'), 'error'); }
        return;
      }
      if (roomEnded || recording !== note) { stopVoiceTracks(note.stream); return; }
      const chunks = []; const recAt = Date.now(); let totalBytes = 0;
      try {
        try { note.recorder = new MediaRecorder(note.stream, { audioBitsPerSecond: 16000 }); }
        catch { note.recorder = new MediaRecorder(note.stream); }
        const rec = note.recorder;
        rec.ondataavailable = (e) => {
          if (recording !== note || !e.data?.size) return;
          chunks.push(e.data); totalBytes += e.data.size;
          if (totalBytes > VN_MAX_BYTES && rec.state === 'recording') rec.stop();
        };
        rec.onstop = async () => {
          clearTimeout(note.timer);
          stopVoiceTracks(note.stream);
          if (roomEnded || recording !== note) return;
          try {
            const secs = Math.max(1, Math.round((Date.now() - recAt) / 1000));
            const dur = Math.min(60, secs);
            const blob = new Blob(chunks, { type: rec.mimeType || 'audio/webm' });
            if (!blob.size) return;
            if (blob.size > VN_MAX_BYTES) { toast(t('rm.vn_too_long', { n: secs }), 'info', 5000); return; }
            const data = await toB64(blob);
            if (!data || roomEnded || recording !== note) return;
            if (!ctrl) { toast(t('rm.send_offline'), 'error'); return; }
            const id = 'v' + Date.now().toString(36);
            addVoice({ from: me.id, name: myName, dur, mime: blob.type, data, at: Date.now() });
            ctrl.send({ t: 'vn', id, dur, mime: blob.type, data, at: Date.now() });
          } finally {
            if (recording === note) { recording = null; vnBtn.textContent = t('rm.vn_record'); vnBtn.disabled = false; }
          }
        };
        rec.start(1000);
        vnBtn.textContent = t('rm.vn_stop'); vnBtn.disabled = false;
        note.timer = setTimeout(() => { if (recording === note && rec.state === 'recording') rec.stop(); }, 60000);
      } catch {
        cancelVoiceNote();
        vnBtn.disabled = false;
        toast(t('rm.vn_fail'), 'error');
      }
    }
    vnBtn.addEventListener('click', toggleRec);

    // ---------- تاب «اللي جوه» ----------
    const drawPeople = () => {
      clear(peoplePanel);
      const list = [{ id: me.id, name: myName, live: true }, ...lastPeers];
      for (const p of list) {
        const isAdmin = isAdminPerson(p);
        const mu = p.id === me.id ? myMuted : !!mutedMap.get(p.id);
        peoplePanel.append(h('div', { class: 'room-pline' },
          h('span', { class: 'room-pname' }, (p.name || t('rm.friend')) + (p.id === me.id ? ' · ' + t('rm.you') : '')),
          isAdmin ? h('span', { class: 'badge' }, t('rm.admin')) : null,
          h('span', { class: 'badge' }, mu ? t('rm.muted_badge') : t('rm.listening')),
          hands.get(p.id) ? h('span', { class: 'badge' }, '✋') : null,
          (PERMS_UI && p.id !== me.id && isAdminPerson({ id: me.id, name: myName }))
            ? h('button', { class: 'btn small', type: 'button', onclick: () => kickMember(p) }, t('rm.kick'))
            : null));
      }
      // طابور الكلمة: صاحب الروم بيشوف اللي رفعوا إيدهم ويسمح لواحد منهم.
      if (permsOn() && canManage()) {
        const up = [...hands.entries()].filter(([id, on]) => on && id !== me.id);
        if (up.length) {
          peoplePanel.append(h('div', { class: 'room-pline', style: 'flex-wrap:wrap;gap:.3rem' },
            h('span', { class: 'room-pname' }, t('rm.hand_queue'))));
          for (const [id] of up) {
            const p = lastPeers.find((x) => x && x.id === id);
            const m = p && p.name ? serverMembers.find((x) => x && (x.name || '') === p.name) : null;
            const btn = h('button', { class: 'btn small', type: 'button' }, t('rm.hand_allow'));
            btn.addEventListener('click', () => { if (m) setPerm(String(m.key), 'can_mic', true); else toast(t('rm.perm_fail'), 'error'); });
            peoplePanel.append(h('div', { class: 'room-pline' }, h('span', { class: 'room-pname' }, (p && p.name) || t('rm.friend')), btn));
          }
        }
      }
    };

    // طرد: السيرفر بيمنع العضو من الدخول تاني، والعميل بيفصله من الغرفة على طول.
    const kickMember = async (p) => {
      const m = serverMembers.find((x) => x && (x.name || '') === (p.name || ''));
      if (!m) { toast(t('rm.perm_fail'), 'error'); return; }
      try { await C.rpc('room_kick', { p_slug: curSlug, p_member_key: String(m.key), p_ban: true }); }
      catch (e) { toast(t('rm.perm_fail'), 'error'); return; }
      try { ctrl && ctrl.send({ t: 'kick', key: String(m.key) }); } catch { /* ignore */ }
      hands.delete(p.id); mutedMap.delete(p.id);
      addSys(t('rm.sys_kick', { who: p.name || t('rm.friend') }));
      drawPeople(); drawStage();
    };

    // ---------- تاب الصلاحيات ----------
    const drawPerms = () => {
      if (!PERMS_UI || !permsPanel) return;
      clear(permsPanel);
      if (!permsOn() || !canManage()) return;
      permsPanel.append(h('p', { class: 'muted small', style: 'margin:.2rem 0 .5rem' }, t('rm.perm_hint')));
      if (myRole === 'owner') {
        permsPanel.append(h('div', { class: 'row gap wrap', style: 'margin-bottom:.5rem' },
          h('button', { class: 'btn small', type: 'button', onclick: () => setAll('can_mic', true) }, t('rm.perm_all_on')),
          h('button', { class: 'btn small', type: 'button', onclick: () => setAll('can_mic', false) }, t('rm.perm_all_off'))));
      }
      for (const p of lastPeers) {
        const m = serverMembers.find((x) => x && (x.name || '') === (p.name || ''));
        if (!m) continue;
        const cur = permMap.get(String(m.key)) || {};
        const row = h('div', { class: 'room-pline', style: 'flex-wrap:wrap;gap:.3rem' },
          h('span', { class: 'room-pname' }, p.name || t('rm.friend')),
          m.role === 'mod' ? h('span', { class: 'badge' }, t('rm.role_mod')) : null);
        for (const f of ['can_mic', 'can_chat', 'can_vn']) {
          const on = cur[f] !== false;
          const b = h('button', { class: 'btn small', type: 'button', 'aria-pressed': String(on) }, permLabel(f));
          if (on) b.classList.add('on');
          b.addEventListener('click', () => setPerm(String(m.key), f, !on));
          row.append(b);
        }
        if (myRole === 'owner') {
          const isMod = m.role === 'mod';
          const mb = h('button', { class: 'btn small', type: 'button' }, t(isMod ? 'rm.mod_off' : 'rm.mod_on'));
          mb.addEventListener('click', () => setRole(String(m.key), isMod ? 'member' : 'mod', p.name));
          row.append(mb);
        }
        permsPanel.append(row);
      }
    };

    // ---------- الشريط السفلي ----------
    const micBtn = h('button', { class: 'room-act', type: 'button', 'aria-pressed': 'false' }, [icon('mic'), h('span', {}, t('rm.mute'))]);
    const setMicUi = () => {
      micBtn.classList.toggle('off', myMuted);
      micBtn.setAttribute('aria-pressed', String(myMuted));
      micBtn.replaceChildren(icon(myMuted ? 'mic-off' : 'mic'), h('span', {}, myMuted ? t('rm.unmute') : t('rm.mute')));
    };
    micBtn.addEventListener('click', async () => {
      // مفيش ميكروفون: الزرار بيطلب الإذن تاني بدل ما يبدّل كتم على صوت مش موجود.
      if (noMic) {
        const ok = await (ctrl && ctrl.retryMic ? ctrl.retryMic() : false);
        if (!ok) toast(t('rm.mic_need'), 'error');
        return;
      }
      myMuted = !myMuted;
      mutedMap.set(me.id, myMuted);
      if (ctrl) ctrl.mute(myMuted);
      ctrl && ctrl.send({ t: 'mute', on: myMuted });
      setMicUi(); drawStage();
    });
    const handBtn = h('button', { class: 'room-act', type: 'button', 'aria-pressed': 'false' }, ['✋', h('span', {}, t('rm.hand'))]);
    handBtn.addEventListener('click', () => {
      myHand = !myHand;
      hands.set(me.id, myHand);
      handBtn.classList.toggle('on', myHand);
      handBtn.setAttribute('aria-pressed', String(myHand));
      handBtn.replaceChildren('✋', h('span', {}, myHand ? t('rm.hand_down') : t('rm.hand')));
      ctrl && ctrl.send({ t: 'hand', up: myHand });
      drawStage();
    });
    const REACTS = ['👏', '❤️', '😄', '👍'];
    const reactRow = h('div', { class: 'room-reacts', hidden: true }, ...REACTS.map((e) => h('button', { class: 'btn', type: 'button', onclick: () => { reactRow.hidden = true; ctrl && ctrl.send({ t: 'react', e }); showReact(me.id, e); } }, e)));
    const reactBtn = h('button', { class: 'room-act', type: 'button', 'aria-expanded': 'false' }, ['✨', h('span', {}, t('rm.react'))]);
    reactBtn.addEventListener('click', () => { reactRow.hidden = !reactRow.hidden; reactBtn.setAttribute('aria-expanded', String(!reactRow.hidden)); });
    const leaveBtn = h('button', { class: 'room-act danger', type: 'button', onclick: () => leaveNow() }, [icon('x'), h('span', {}, t('rm.leave'))]);

    const showReact = (id, e) => {
      const el = [...stage.querySelectorAll('.room-person')][[me.id, ...lastPeers.map((p) => p.id)].indexOf(id)];
      if (!el) return;
      const b = h('div', { class: 'room-react-pop' }, e);
      el.append(b);
      setTimeout(() => { try { b.remove(); } catch { /* راح */ } }, 1600);
    };

    // ---------- الاختصارات والإيموجي فوق صورة اللي بعت (شبه Free4Talk) ----------
    // الاختصار نفسه بيظهر زي ما هو في شكل شيك متحرك، والإيموجي بتظهر زي ما هي في نفس المكان.
    // مفيش أي استبدال: نص الرسالة في الشات بيفضل زي ما المستخدم كتبه.
    const SAY_RE = /(\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic})*|\b(?:omfg|lmao|rofl|omg|wtf|lol)\b|<3|:-?\)|:-?\(|:-?d|;-?\)|:-?p|:-?o)/giu;
    const SAY_MS = 2400;
    const says = new Map(); // id -> { found, until }
    // بترسم الفقاعة فوق صورة صاحبها. بتتنادى كمان بعد كل إعادة بناء للشريط، عشان الحركة ماتتقصّش
    // لما حد يتكلم أو يكتم (كل واحدة من دول بتعيد بناء الشريط). التأخير السالب بيكمّل الأنميشن من مكانه.
    function paintSay(id) {
      const el = [...stage.querySelectorAll('.room-person')][[me.id, ...lastPeers.map((p) => p.id)].indexOf(id)];
      if (!el) return;
      try { el.querySelectorAll('.room-say').forEach((x) => x.remove()); } catch { /* مش مشكلة */ }
      const v = says.get(id);
      if (!v || Date.now() >= v.until) return;
      const elapsed = Math.max(0, SAY_MS - (v.until - Date.now()));
      const box = h('div', { class: 'room-say', style: 'animation-delay:-' + elapsed + 'ms' }, ...v.found.map((tok) => (/^\p{Extended_Pictographic}/u.test(tok)
        ? h('span', { class: 'room-say-emo' }, tok)
        : h('span', { class: 'room-say-code' }, tok))));
      el.append(box);
    }
    function showSay(id, text) {
      const s = String(text || '');
      if (!s) return;
      const found = [];
      SAY_RE.lastIndex = 0;
      let m;
      while ((m = SAY_RE.exec(s)) && found.length < 3) found.push(m[0]);
      if (!found.length) return;
      says.set(id, { found, until: Date.now() + SAY_MS });
      paintSay(id);
      setTimeout(() => { says.delete(id); paintSay(id); }, SAY_MS);
    }

    // ---------- المستند المشترك ----------
    const docTitle = h('div', { class: 'muted small' }, t('rm.shared_doc'));
    let docOrig = null; let readCancel = null; let recog = null;
    // نص المستند الحقيقي بس. رسائل «اختار مستند» و«بيفتح» والأخطاء عمرها ما تدخل هنا.
    let docText = '';
    const btnRead = h('button', { class: 'btn', type: 'button' }, t('rm.read_me'));
    const btnTogether = h('button', { class: 'btn', type: 'button' }, t('rm.read_together'));
    const btnMine = h('button', { class: 'btn', type: 'button' }, t('rm.read_mine'));
    const btnStop = h('button', { class: 'btn danger', type: 'button', hidden: true }, t('rm.read_stop'));
    const readBar = h('div', { class: 'row gap wrap', style: 'margin-top:.5rem' }, btnRead, btnTogether, btnMine, btnStop);
    const docBody = h('div', { style: 'white-space:pre-wrap; max-height:32vh; overflow:auto; margin-top:.5rem' }, h('span', { class: 'muted small' }, t('rm.pick_or_wait')));
    attachWordTools(docBody);
    const docPanel = h('details', { class: 'card', style: 'margin-top:.8rem' }, h('summary', {}, t('rm.shared_doc')), docTitle, docBody, readBar);
    // مفيش مستند فيه نص = مفيش نطق ومفيش طلب ميك.
    const hasDoc = () => !!String(docText || '').trim();
    function syncReadButtons() { const off = !hasDoc(); btnRead.disabled = off; btnTogether.disabled = off; btnMine.disabled = off; }
    syncReadButtons();

    // ---------- القراءة في المستند ----------
    function docSentences() {
      const txt = (docOrig !== null ? docOrig : docText).trim();
      return txt ? (txt.match(/[^.!?؟\n]+[.!?؟]?/g) || [txt]) : [];
    }
    function stopReading() {
      try { if (readCancel) readCancel(); } catch (e) { /* مفيش */ }
      readCancel = null;
      try { speechSynthesis.cancel(); } catch (e) { /* مفيش */ }
      const recognition = recog;
      recog = null;
      if (recognition) {
        recognition.onend = recognition.onresult = recognition.onerror = null;
        try { recognition.abort(); } catch { try { recognition.stop(); } catch { /* already stopped */ } }
      }
      btnStop.hidden = true; syncReadButtons();
      if (docOrig !== null) { docBody.textContent = docOrig; docOrig = null; }
    }
    function paintSentences(sents) {
      docBody.textContent = '';
      return sents.map((x) => { const el = h('span', { class: 'room-sent' }, x); docBody.append(el); return el; });
    }
    function startReading(together) {
      const sents = docSentences();
      if (!sents.length) { toast(t('rm.read_empty'), 'info'); return; }
      if (!('speechSynthesis' in window)) { toast(t('rm.read_unsupported'), 'error'); return; }
      const raw = docOrig !== null ? docOrig : docText;
      stopReading(); busStop();
      docOrig = raw;
      const spans = paintSentences(sents);
      let i = 0; let dead = false;
      readCancel = () => { dead = true; };
      btnStop.hidden = false; btnRead.disabled = true; btnTogether.disabled = true; btnMine.disabled = true;
      const step = () => {
        if (dead) return;
        spans.forEach((el) => el.classList.remove('reading'));
        if (i >= spans.length) { stopReading(); return; }
        const el = spans[i];
        el.classList.add('reading');
        try { el.scrollIntoView({ block: 'nearest' }); } catch (e) { /* مفيش */ }
        const u = new SpeechSynthesisUtterance(sents[i]);
        u.lang = /[\u0600-\u06FF]/.test(sents[i]) ? 'ar-EG' : 'en-US';
        u.rate = together ? 0.72 : 0.95;
        u.onend = () => { i += 1; setTimeout(step, together ? 650 : 120); };
        u.onerror = () => { i += 1; setTimeout(step, 200); };
        try { speechSynthesis.speak(u); } catch (e) { i += 1; setTimeout(step, 200); }
      };
      step();
    }
    function startMine() {
      if (roomEnded) return;
      const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (!SR) { toast(t('rm.read_unsupported'), 'error'); return; }
      const sents = docSentences();
      if (!sents.length) { toast(t('rm.read_empty'), 'info'); return; }
      const raw = docOrig !== null ? docOrig : docText;
      stopReading();
      docOrig = raw;
      const spans = paintSentences(sents);
      const norm = (x) => String(x || '').replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
      try {
        const recognition = new SR();
        recog = recognition;
        recog.lang = /[\u0600-\u06FF]/.test(raw) ? 'ar-EG' : 'en-US';
        recog.continuous = true; recog.interimResults = true;
        let said = '';
        recog.onresult = (ev) => {
          for (let k = ev.resultIndex; k < ev.results.length; k++) said += ' ' + ev.results[k][0].transcript;
          const spoken = norm(said);
          let best = 0;
          spans.forEach((el, idx) => { const head = norm(sents[idx]).split(' ').slice(0, 3).join(' '); if (head && spoken.indexOf(head) > -1) best = idx; });
          spans.forEach((el, idx) => el.classList.toggle('reading', idx === best));
          try { spans[best].scrollIntoView({ block: 'nearest' }); } catch (e) { /* مفيش */ }
        };
        recog.onend = () => { if (!roomEnded && recog === recognition) { try { recognition.start(); } catch { /* انتهى */ } } };
        recog.onerror = () => { toast(t('rm.read_unsupported'), 'error'); };
        recog.start();
        btnStop.hidden = false; btnRead.disabled = true; btnTogether.disabled = true; btnMine.disabled = true;
      } catch (e) { toast(t('rm.read_unsupported'), 'error'); }
    }
    btnRead.addEventListener('click', () => startReading(false));
    btnTogether.addEventListener('click', () => startReading(true));
    btnMine.addEventListener('click', startMine);
    btnStop.addEventListener('click', stopReading);

    let applyingRemote = false;
    let lastSent = 0;

    // ---------- كارت الغرفة العامة ----------
    let pub = null;
    const pubWarn = h('div', { class: 'notice', hidden: true }, t('rm.pub_warn'));
    const pubLine = h('p', { class: 'muted small', role: 'status' }, t('rm.pub_hint'));
    const pubBtn = h('button', { class: 'btn', type: 'button' }, t('rm.pub_make'));
    const stopPub = () => {
      if (pub) { try { pub.stop(); } catch { /* اتقفل */ } pub = null; }
      pubStop = null; pubWarn.hidden = true;
      pubBtn.textContent = t('rm.pub_make'); pubBtn.classList.remove('danger');
      pubLine.textContent = t('rm.pub_hint');
      topType.textContent = t('rm.private');
      setAi(false);
    };
    pubBtn.addEventListener('click', async () => {
      if (pub) { stopPub(); return; }
      // مفتاح قناة lobby غير مفتاح الغرفة نفسها — كل واحدة ليها توكنها.
      let lk = '';
      try { lk = await C.rpc('room_token', { p_room: 'lobby' }); } catch { pubLine.textContent = t('rm.pub_fail'); return; }
      pub = openLobby({
        token: access,
        roomKey: lk,
        room: { slug: room, name: curName || t('rm.pub_name', { n: myName || t('rm.friend') }), owner: myName || '', count: lastPeers.length + 1 },
        onStatus: (s) => {
          // حالة الإعلان الحقيقية: متصل / بيعيد المحاولة / وقف.
          if (s === 'denied' || s === 'fail' || s === 'dead') { stopPub(); pubLine.textContent = t('rm.pub_fail'); topType.textContent = t('rm.private'); return; }
          if (s === 'reconnecting') { pubLine.textContent = t('rm.pub_retry'); return; }
          if (s === 'ok') pubLine.textContent = t('rm.pub_on');
        },
      });
      pubStop = stopPub;
      pubWarn.hidden = false;
      pubBtn.textContent = t('rm.pub_stop');
      pubBtn.classList.add('danger');
      pubLine.textContent = t('rm.pub_on');
      topType.textContent = t('rm.public');
      setAi(true);
    });
    const publicPanel = h('div', { class: 'card', style: 'margin-top:.8rem' },
      h('strong', {}, t('rm.pub_title')), pubLine,
      h('div', { class: 'row gap wrap', style: 'margin-top:.4rem' }, pubBtn, h('a', { class: 'btn', href: '#/rooms' }, t('rm.pub_browse'))),
      pubWarn);

    let pubStop = null; // بتتظبط لما الغرفة تبقى عامة، عشان الإعلان يتشال مع الخروج
    let speakPoll = null; // مؤقت مؤشر «بيتكلم»: بيتخزن عشان يتلغي مع الخروج، مش يفضل شغال كل مرة
    const hang = () => {
      if (roomEnded) return;
      roomEnded = true;
      cancelVoiceNote();
      stopReading();
      hbHook = null; // مفيش تحديث صلاحيات لشاشة اتقفلت
      try { document.body.classList.remove('room-nonav'); } catch { /* ignore */ }
      try { clearTimeout(diagTimer); clearInterval(diagPoll); } catch { /* ignore */ }
      try { if (speakPoll) clearInterval(speakPoll); } catch { /* ignore */ }
      speakPoll = null;
      try { if (memberPoll) clearInterval(memberPoll); } catch { /* ignore */ }
      memberPoll = null;
      try { if (pubStop) pubStop(); } catch { /* اتقفل */ }
      try { if (ctrl) ctrl.leave(); } catch { /* اتقفل */ }
      try { if (AC && AC.state !== 'closed') AC.close(); } catch { /* اتقفل */ }
      active = null; cleanUp();
    };
    const leaveNow = () => { serverLeave(); hang(); location.hash = '#/friends'; };

    const live = h('section', { class: 'room-live' },
      h('header', { class: 'room-top' },
        h('div', { class: 'room-top-main' },
          h('h1', { class: 'room-name' }, [icon('users'), ' ' + (curName || t('rm.title').trim())]),
          h('div', { class: 'room-meta' }, topCount, topType, topAdmin)),
        h('div', { class: 'row gap wrap' }, linkBtn, leaveBtnTop)),
      stage,
      statusLine,
      audioBtn,
      diag,
      h('div', { class: 'row gap', style: 'justify-content:center' }, retryBtn, micRetryBtn),
      h('div', { class: 'room-tabs', role: 'tablist' }, tabChat, tabPeople, ...(tabPerms ? [tabPerms] : [])),
      chatPanel,
      peoplePanel,
      permsPanel,
      docPanel,
      publicPanel,
      reactRow,
      h('div', { class: 'room-bar' }, micBtn, handBtn, reactBtn, leaveBtn),
    );
    root.append(live);
    drawStage();
    // قايمة الأعضاء مصدرها السيرفر: تحديث خفيف كل ١٠ ثواني. لو النداء فشل بنسيب القايمة القديمة بهدوء.
    memberPoll = setInterval(async () => {
      if (roomEnded || !curSlug) return;
      try {
        const r = await rpcT('room_join', { p_slug: curSlug, p_display: myName }, 8000);
        if (r && Array.isArray(r.members)) { serverMembers = r.members; drawStage(); }
      } catch { /* نسيب القايمة القديمة */ }
    }, 10000);
    try { enforceMine(); if (permsOn()) drawPerms(); } catch { /* ignore */ }


    const onGone = () => { serverLeave(); hang(); };
    window.addEventListener('pagehide', onGone);
    window.addEventListener('hashchange', onGone, { once: true });

    // الاتصال المباشر مش ممكن على الشبكة دي: رسالة صريحة، مش سطر صغير.
    let iceShown = false;
    const showIceFail = (detail) => {
      if (iceShown) return; iceShown = true;
      const reason = (detail && detail.reason) || 'no-path';
      try {
        root.insertBefore(iceFailNotice(reason, () => {
          iceShown = false; curStatus = 'reconnecting'; retryN = 1;
          try { active && active.retryNow(); } catch { /* ignore */ }
          paintStatus();
        }), root.firstChild);
      } catch { /* ignore */ }
      curStatus = 'ice-fail'; paintStatus();
    };

    // إذن مقفول من إعدادات الموقع: المتصفح مش هيسأل تاني، فبنقول للمستخدم يفتحه من عنده
    // بدل ما نفضل نقول «جرّب تاني» وهو مش هينفع.
    try {
      if (navigator.permissions && navigator.permissions.query) {
        navigator.permissions.query({ name: 'microphone' }).then((st) => {
          if (st.state === 'denied' && !micErr) { micPending = false; micErr = true; micState = 'mic-blocked'; noMic = true; myMuted = true; mutedMap.set(me.id, true); setMicUi(); drawStage(); paintStatus(); }
        }).catch(() => { /* المتصفح مش بيدعم السؤال */ });
      }
    } catch { /* مش مشكلة */ }
    // لو المتصفح ما ردّش على طلب الميكروفون في ١٠ ثواني، بنقول للمستخدم إننا مستنيين
    // وبنوريه زرار المحاولة بدل ما الشاشة تفضل «بيطلب الإذن…» للأبد.
    setTimeout(() => { if (micPending) { micPending = false; micErr = true; micState = 'mic-slow'; drawStage(); paintStatus(); } }, 10000);
    try {
      ctrl = joinVoiceRoom({
        room,
        me: me.id,
        name: myName,
        token: access,
        roomKey,
        onPeers: (list) => {
          lastPeers = list; drawStage();
          // المشارك اللي خرج: عنصره الصوتي وحالته في blockedAudio بيتشالوا، وإلا زرار
          // «شغّل صوت الغرفة» يفضل ظاهر ومفيش صوت يتشغّل.
          try {
            const alive = new Set((list || []).map((p) => p && p.id));
            let dropped = false;
            for (const [id, a] of [...AUDIO]) {
              if (alive.has(id)) continue;
              AUDIO.delete(id); blockedAudio.delete(id); dropped = true;
              try { a.srcObject = null; a.remove(); } catch { /* راح */ }
            }
            if (dropped) syncAudioBtn();
          } catch { /* مش مشكلة */ }
          // العدد المعلن في اللوبي لازم يتحدّث فعلاً لما حد يدخل أو يخرج، مش يفضل ثابت.
          try { if (pub && pub.update) pub.update({ count: list.length + 1, cap: CAP_ROOM }); } catch { /* ignore */ }
        },
        onStatus: (s, detail) => {
          // حالات الميكروفون بقت مفصّلة: رفض، مفيش جهاز، مشغول، أو الرابط مش https.
          if (s === 'no-mic' || s.indexOf('mic-') === 0) {
            micPending = false;
            if (s === 'mic-ok') { micErr = false; micState = ''; noMic = false; myMuted = false; mutedMap.set(me.id, false); setMicUi(); drawStage(); paintStatus(); return; }
            micErr = true; micState = s; noMic = true; myMuted = true; mutedMap.set(me.id, true); setMicUi(); drawStage();
            paintStatus(); return;
          }
          if (s === 'ice-fail') showIceFail(detail);
          if (s === 'reconnecting') retryN = typeof detail === 'number' ? detail : retryN + 1;
          if (s !== 'peer-ok' && s !== 'ice-fail') curStatus = s;
          paintStatus();
          // «رجعنا» بتفضل ٤ ثواني وبعدها الحالة العادية.
          if (s === 'back') setTimeout(() => { if (curStatus === 'back') { curStatus = 'online'; paintStatus(); } }, 4000);
        },
        onData: (d) => {
          if (d.t === 'doc' && d.id) {
            // وقف القراءة الجارية قبل تغيير العنوان والنص: كانت بتكمل تقرا المستند القديم
            // والعنوان بيبقى للمستند الجديد، و«وقف» بيرجّع نص القديم تحت عنوان الجديد.
            stopReading();
            docTitle.textContent = t('rm.shared_doc_t', { t: d.title || '' });
            // المحتوى بييجي مع الرسالة نفسها، عشان الطرف التاني مش عضو في المستند
            // وسياسة القراءة على السيرفر بتمنعه يقرأه لوحده.
            if (typeof d.body === 'string') { docText = d.body || ''; docBody.textContent = d.body || t('rm.doc_empty'); syncReadButtons(); } else showDoc(d.id);
            try { toast(t('rm.shared_toast', { who: d.name || t('rm.someone') }), 'info'); } catch { /* التنبيه مش أساسي */ }
          }
          if (d.t === 'chat' && typeof d.text === 'string') addText(d);
          if (d.t === 'vn' && typeof d.data === 'string') addVoice(d);
          if (d.t === 'mute' && d.from) { mutedMap.set(d.from, !!d.on); drawStage(); }
          if (d.t === 'hand' && d.from) { hands.set(d.from, !!d.up); drawStage(); }
          if (PERMS_UI && d.t === 'kick' && String(d.key) === myKey) {
            addSys(t('rm.kicked'));
            try { serverLeave(); } catch { /* ignore */ }
            try { hang(); } catch { /* ignore */ }
            toast(t('rm.kicked'), 'error', 6000);
            location.hash = '#/rooms';
            return;
          }
          if (PERMS_UI && d.t === 'perm' && d.key) {
            const cur = permMap.get(String(d.key)) || {}; cur[d.field] = !!d.value; permMap.set(String(d.key), cur);
            applyAudioPerms();
            if (String(d.key) === myKey) { if (d.field in myPerms) myPerms[d.field] = !!d.value; enforceMine(); paintStatus(); }
            addSys(permLine({ key: String(d.key), field: d.field, value: !!d.value }));
            try { drawPeople(); drawPerms(); } catch { /* ignore */ }
          }
          if (d.t === 'speak' && d.from) { speaking.set(d.from, !!d.on); drawStage(); }
          if (d.t === 'react' && d.e) showReact(d.from, d.e);
          if (d.t === 'pos' && typeof d.r === 'number') {
            const max = docBody.scrollHeight - docBody.clientHeight;
            if (max > 0) { applyingRemote = true; docBody.scrollTop = Math.max(0, Math.min(1, d.r)) * max; setTimeout(() => { applyingRemote = false; }, 150); }
          }
        },
        onRemoteStream: (id, stream) => {
          let a = AUDIO.get(id);
          if (!a) { a = h('audio', { autoplay: true, playsinline: true }); a.style.display = 'none'; document.body.append(a); AUDIO.set(id, a); }
          a.srcObject = stream;
          tryPlay(id, a);
          attach(id, stream);
        },
      });
      active = ctrl;
      // مقبض للتشخيص والقياس (window.__roomCtrl.stats())، زي window.__rtcDebug بالظبط.
      try { window.__roomCtrl = ctrl; } catch { /* ignore */ }
    } catch (e) { statusLine.textContent = t('rm.open_fail', { m: ((e && e.message) || '').slice(0, 60) }); return; }

    // الصوت بتاعي كمان بيتحلّل، عشان دايرتي تتحرك لما أتكلم.
    try { const ls = ctrl.localStream && ctrl.localStream(); if (ls) attach(me.id, ls); } catch { /* مفيش مايك */ }
    let lastSpeakSent = null, lastSpeakAt = 0;
    speakPoll = setInterval(() => {
      // الغرفة اتقفلت: الفحص بيرجع فورًا بدل ما يفضل شغال على شاشة ميتة.
      if (roomEnded || !curSlug) return;
      // المايك بيتفتح بعد ما القناة تتوصل، وبيتغير لما الميك يتفصل ويرجع: بنربط تحليل الصوت
      // على الستريم الحالي طول ما هو مختلف عن اللي عندنا — مش أول مرة بس.
      try { if (ctrl && ctrl.localStream) { const ls = ctrl.localStream(); const rec = an.get(me.id); if (ls && (!rec || rec.stream !== ls)) attach(me.id, ls); } } catch { /* مفيش مايك */ }
      try { if (AC && AC.state === 'suspended') AC.resume(); } catch { /* مش مسموح */ }
      let changed = false;
      for (const id of an.keys()) {
        if (id !== me.id) continue;   // كل جهاز بيحلل صوته هو ويبعت حالته
        const v = !myMuted && levelOf(id) > 0.055;
        if (!!speaking.get(id) !== v) { speaking.set(id, v); changed = true; }
      }
      if (changed) drawStage();
      // بنبعت حالتي (قيمة واحدة بس، من غير أي صوت) كل ما تتغير، بحد أقصى كل نص ثانية تقريبًا
      const mySpeak = !!speaking.get(me.id);
      if (mySpeak !== lastSpeakSent && Date.now() - lastSpeakAt > 450) {
        lastSpeakSent = mySpeak; lastSpeakAt = Date.now();
        try { active && active.send({ t: 'speak', on: mySpeak }); } catch { /* القناة قافلة */ }
      }
    }, 220);

    // المستند المشترك: أي حد يعرض مستند، الكل يشوفه، والسكرول بيمشي مع اللي بيحركه.
    async function showDoc(id) {
      // نفس الترتيب لما المستخدم يفتح مستند بنفسه: وقف القراءة الأول وبعدين بدّل النص.
      stopReading();
      docText = ''; syncReadButtons();
      docBody.textContent = t('rm.opening');
      try {
        const rows = await C.rest('GET', 'docs?select=id,title,body&id=eq.' + encodeURIComponent(id));
        const d = rows && rows[0];
        if (!d) { docText = ''; syncReadButtons(); docBody.textContent = t('rm.doc_missing'); return; }
        docTitle.textContent = t('rm.shared_doc_t', { t: d.title });
        docText = d.body || ''; syncReadButtons();
        docBody.textContent = d.body || t('rm.doc_empty');
      } catch { docText = ''; syncReadButtons(); docBody.textContent = t('rm.doc_fail'); }
    }

    docBody.addEventListener('scroll', () => {
      if (applyingRemote) return;
      const now = Date.now();
      if (now - lastSent < 400) return;
      lastSent = now;
      const max = docBody.scrollHeight - docBody.clientHeight;
      if (max > 40) ctrl.send({ t: 'pos', r: docBody.scrollTop / max });
    });

    C.myDocs().then((docs) => {
      if (!docs.length) { docPanel.append(h('p', { class: 'muted small' }, t('rm.no_docs'))); return; }
      const sel = h('select', { class: 'input' }, h('option', { value: '' }, t('rm.pick_doc')), ...docs.map((d) => h('option', { value: d.id }, d.title)));
      const shareBtn = h('button', { class: 'btn primary', onclick: async () => {
        const id = sel.value;
        if (!id) { toast(t('rm.pick_first'), 'info'); return; }
        let body = '';
        try { const rows = await C.rest('GET', 'docs?select=body&id=eq.' + encodeURIComponent(id)); body = (rows && rows[0] && rows[0].body) || ''; } catch { /* هنبعت الاسم بس */ }
        ctrl.send({ t: 'doc', id, title: sel.options[sel.selectedIndex].textContent, body });
        showDoc(id);
      } }, t('rm.share'));
      docPanel.append(h('div', { class: 'row gap', style: 'margin-top:.5rem' }, sel, shareBtn), docBody);
    }).catch(() => docPanel.append(h('p', { class: 'muted small' }, t('rm.docs_fail'))));
  }
        }
