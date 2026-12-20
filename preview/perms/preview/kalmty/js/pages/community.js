import { arNum, arDays, arWords, withTimeout, isTimeout, clip, docTitle } from '../utils.js';
// Friends: accounts, follow, feed, shared lists, shared texts. Arabic-first. Optional: the rest of the app never needs it.
import { icon } from '../../components/icons.js';
import { h, clear, notice, spinner } from '../dom.js';
import * as C from '../../services/community.js';
import * as P from '../../services/push.js';
import { createList, addTermsToList, getLists, getAllStates, getStats, kvGet, kvSet } from '../store.js';
import { toast } from '../../components/toast.js';
import { promptDialog, confirmDialog, choiceDialog } from '../../components/modal.js';
import { attachWordTools } from '../../components/wordTap.js';
import { t as tr, num, uiDir, uiLang, fmtDate, fmtTime, fullTranslationsReady } from '../i18n.js';
import { pendingCount, refreshPending } from '../navBadge.js';

const ERR = { bad_username: 'cm.err_username', 'User already registered': 'cm.err_taken', 'Invalid login credentials': 'cm.err_login', 'too many lookups': 'cm.err_lookups', 'Password should be at least 8 characters.': 'cm.err_pw_short',
  'New password should be different from the old password.': 'cm.err_pw_same',
  'New password should be different from the old password': 'cm.err_pw_same',
  'Password is too short': 'cm.err_pw_short2',
  'Email not confirmed': 'cm.err_email',
  'User not found': 'cm.err_no_user',
  'Signups not allowed for this instance': 'cm.err_signup_off',
  'Failed to fetch': 'cm.err_net',
  'NetworkError when attempting to fetch resource.': 'cm.err_net',
  'JWT expired': 'cm.err_session',
};
const msg = (e) => { const k = ERR[e.message]; if (!k && e?.status !== 429 && navigator.onLine !== false) rawLog(e); return k ? tr(k) : (e.status === 429 ? tr('cm.err_too_many') : (navigator.onLine === false ? tr('cm.err_offline') : tr('err.generic'))); };
// The raw text stays in the console for debugging; the screen is Arabic only.
const rawLog = (e) => { try { if (e && e.message) console.warn('[community]', e.message); } catch { /* ignore */ } };
const inviteLink = (u) => location.origin + location.pathname + '#/friends?add=' + u;
// الشبكة علّقت: رسالة واضحة وزرار يعيد المحاولة، بدل صفحة فاضية أو «بحمّل…» للأبد.
function slowNet(root, retry) {
  root.append(notice(tr('net.slow'), 'error'), h('button', { class: 'btn primary', style: 'margin-top:.6rem', onclick: retry }, tr('net.retry')));
}

// ---------- الغرفة الصوتية: كود ثابت على الجهاز، ولينك جاهز يتبعت لصاحبك ----------
const ROOM_KEY = 'kalima-room-code';
const ROOM_ABC = 'abcdefghjkmnpqrstuvwxyz23456789'; // من غير حروف بتتلغبط (i/l/o/0/1)
export function myRoomCode() { try { return localStorage.getItem(ROOM_KEY) || ''; } catch { return ''; } }
export function makeRoomCode() {
  const buf = new Uint8Array(5);
  try { crypto.getRandomValues(buf); } catch { for (let i = 0; i < buf.length; i++) buf[i] = Math.floor(Math.random() * 256); }
  const code = [...buf].map((x) => ROOM_ABC[x % ROOM_ABC.length]).join('');
  try { localStorage.setItem(ROOM_KEY, code); } catch { /* مش مشكلة، هيتعمل واحد تاني */ }
  return code;
}
export const roomLink = (code) => location.origin + location.pathname + '#/room?r=' + code;
let roomRedraw = null, followersN = null; // followersN: null = not known yet
function roomCard() {
  const box = h('div', { class: 'card k-room' });
  const draw = () => {
    const c = myRoomCode(); clear(box);
    // حساب جديد من غير متابعين: الغرفة مالهاش لازمة لسه، فالزرار الأساسي هو لينك الدعوة.
    if (followersN === 0 && meUsername) {
      box.append(
        h('h2', { style: 'margin:0 0 .4rem' }, [icon('users'), ' ' + tr('cm.invite_first_title')]),
        h('p', { class: 'muted small', style: 'margin:0 0 .6rem' }, tr('cm.invite_first_lead')),
        h('div', { class: 'row gap wrap k-room-actions' },
          h('button', { class: 'btn primary', style: 'flex:1 1 0;min-width:0', onclick: () => copy(inviteLink(meUsername), tr('cm.invite_copied')) }, [icon('share'), ' ' + tr('cm.copy_invite2')]),
          h('a', { class: 'btn', style: 'flex:1 1 0;min-width:0;text-align:center', href: '#/ask' }, [icon('chat'), ' ' + tr('as.title')])),
        h('p', { class: 'muted small', style: 'margin:.6rem 0 0' }, tr('cm.invite_first_room')));
      return;
    }
    const enter = () => { location.hash = '#/room?r=' + (c || makeRoomCode()); };
    box.append(
      h('h2', { style: 'margin:0 0 .4rem' }, [icon('users'), ' ' + tr('cm.room_title')]),
      // صف واحد فيه الاتنين بنفس المقاس: الغرفة والسؤال. السؤال كان جوه كارت الغرفة فمكانش بيتشاف.
      h('div', { class: 'row gap wrap k-room-actions' },
        h('button', { class: 'btn primary', style: 'flex:1 1 0;min-width:0', onclick: enter }, [icon('users'), ' ' + (c ? tr('cm.room_enter') : tr('cm.room_make'))]),
        h('a', { class: 'btn', style: 'flex:1 1 0;min-width:0;text-align:center', href: '#/ask' }, [icon('chat'), ' ' + tr('as.title')])),
      h('p', { class: 'muted small', style: 'margin:.6rem 0 .4rem' }, tr('cm.room_lead')),
      c ? h('div', { class: 'row gap wrap', style: 'align-items:center' }, h('span', { class: 'badge', dir: 'ltr' }, c), h('button', { class: 'btn', onclick: () => copy(roomLink(c), tr('cm.room_copied')) }, [icon('share'), ' ' + tr('cm.room_copy')])) : null,
      h('div', { class: 'row gap wrap', style: 'margin:.5rem 0 0' }, h('a', { class: 'btn', href: '#/rooms' }, [icon('users'), ' ' + tr('rm.pub_browse')])),
      h('p', { class: 'muted small', style: 'margin:.5rem 0 0' }, tr('cm.room_note')));
  };
  draw(); roomRedraw = draw;
  return box;
}
async function copy(t, ok = tr('scan.copied')) { try { await navigator.clipboard.writeText(t); toast(ok, 'success'); } catch { prompt(tr('cm.copy_prompt'), t); } }
const ago = (iso) => { const m = Math.round((Date.now() - new Date(iso)) / 60000); return m < 1 ? tr('cm.now') : m < 60 ? tr('cm.ago_min', { n: m }) : m < 1440 ? tr('cm.ago_hour', { n: Math.round(m / 60) }) : tr('cm.ago_day', { n: Math.round(m / 1440) }); };
// وقت مختصر زي باقي التطبيق: النهاردة → ١٤:٣٠، إمبارح → أمس، والسنة دي → ٣ ديسمبر، وأقدم → ٣ ديسمبر ٢٠٢٥.
const chatTime = (iso) => {
  const d = new Date(iso); if (!d || isNaN(d.getTime())) return '';
  const now = new Date();
  if (d.toDateString() === now.toDateString()) return fmtTime(d);
  const y = new Date(now.getTime() - 864e5);
  if (d.toDateString() === y.toDateString()) return tr('cm.yesterday');
  if (d.getFullYear() === now.getFullYear()) return fmtDate(d);
  return fmtDate(d, { day: 'numeric', month: 'short', year: 'numeric' });
};
const av = (p, big, uid) => h('span', { class: 'k-av' + (big ? ' big' : '') }, (p?.avatar_img && !C.isImageHiddenFor('avatar', p.id || uid)) ? h('img', { src: p.avatar_img, alt: '', style: 'width:100%;height:100%;border-radius:50%;object-fit:cover' }) : (p?.avatar || '🙂'));
const nm = (p) => p?.display_name || p?.username || tr('cm.unknown_name');
// عربي سليم للأعداد: واحد / اتنين / ٣-١٠ / ١١+ (بدل «١ متابِع» و«٢ متابِع»).

// أعداد المتابعين: أي قيمة ناقصة (صف مش راجع من follow_counts) تتحسب صفر،
// بدل ما النص يطلع من غير رقم خالص.
const cnt = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const followTxt = (fl, fo) => tr('cm.followers_n', { n: cnt(fl) }) + ' · ' + tr('cm.following_n', { n: cnt(fo) });
// My own follower/following numbers in the card at the top: they used to stay stale until a reload.
let meCountsEl = null, meId = null, meUsername = '';
// The numbers come from the same queries that feed the two lists, so the card and the lists agree.
async function refreshMeCounts() {
  if (!meCountsEl) return;
  try { const [fo, fl] = await Promise.all([C.following(), C.followers()]); meCountsEl.textContent = followTxt(fl.length, fo.length); const was = followersN; followersN = fl.length; if (was !== followersN && roomRedraw) roomRedraw(); } catch { /* offline */ }
}
// A blocked profile is not readable for everyone (the profile policy only shows people you follow),
// so keep the name and avatar we already had at the moment of blocking.
async function rememberBlocked(p) {
  if (!p?.id) return;
  try { const m = (await kvGet('blockedNames')) || {}; m[p.id] = { username: p.username || '', display_name: p.display_name || '', avatar: p.avatar || '', avatar_img: p.avatar_img || '' }; await kvSet('blockedNames', m); } catch { /* storage full or blocked */ }
}

export async function render(host, { params }) {
  // لو فتح رابط روم قبل ما يسجل، بنرجّعه للروم بعد التسجيل.
  try { const r = sessionStorage.getItem('kRoom'); if (r && C.signedIn()) { sessionStorage.removeItem('kRoom'); location.hash = '#/room?r=' + r; return; } } catch { /* مش مشكلة */ }
  const root = h('div', { class: 'community', dir: uiDir(), lang: uiLang() }); host.append(root);
  if (params.add) sessionStorage.setItem('kAdd', String(params.add).toLowerCase().slice(0, 20));
  if (!C.signedIn()) return await authView(root);
  // السبينر قبل أي انتظار: لو الشبكة علّقت، المستخدم يشوف إن فيه حاجة بتحصل مش شاشة فاضية.
  root.append(spinner(tr('cm.loading')));
  try { await withTimeout(C.loadHiddenImages(), 10000); }
  catch (e) { if (isTimeout(e)) { clear(root); return slowNet(root, () => render(clear(host), { params })); } }
  let me;
  try { me = await withTimeout(C.myProfile(), 10000); }
  catch (e) {
    clear(root);
    if (isTimeout(e)) return slowNet(root, () => render(clear(host), { params }));
    root.append(notice(msg(e), 'error'), h('button', { class: 'btn', onclick: () => { C.signOut(); render(clear(host), { params }); } }, tr('cm.signout')));
    return;
  }
  if (!me && (C.isGoogleSession() || C.isEmailSession())) return googleUsernameView(clear(root));
  if (!me) { C.signOut(); return await authView(clear(root)); }
  clear(root); mainView(root, me, host);
}

// صفحة الدخول فيها نصوص من القاموس الكامل (cm.*) — بنستنى وصوله قبل الرسم بدل ما المفاتيح الخام تلمع ثانية.
async function authView(root, startMode = 'up') {
  await fullTranslationsReady(2000);
  let mode = startMode; const box = h('div', {});
  const draw = () => {
    clear(box); const u = h('input', { class: 'input', placeholder: tr('cm.ph_username'), autocapitalize: 'none', autocomplete: 'username', 'aria-label': tr('cm.username'), dir: 'ltr' });
    const p = h('input', { class: 'input', type: 'password', placeholder: tr('cm.ph_password'), autocomplete: mode === 'up' ? 'new-password' : 'current-password', 'aria-label': tr('cm.password'), dir: 'ltr' });
    const d = h('input', { class: 'input', placeholder: tr('cm.ph_name'), maxlength: 40, 'aria-label': tr('cm.name') });
    const err = h('div', {}); const go = h('button', { class: 'btn primary wide big', type: 'submit' }, mode === 'up' ? tr('cm.signup') : tr('scan.signin'));
    const form = h('form', { onsubmit: async (e) => {
      e.preventDefault(); clear(err); go.disabled = true;
      try {
        if (mode === 'up') { if (p.value.length < 8) throw new Error('الباسورد قصير'); const code = await C.signUp(u.value, p.value, d.value); return codeView(root, code); }
        await C.signIn(u.value, p.value); location.reload();
      } catch (x) { err.append(notice(x.message === 'الباسورد قصير' ? tr('cm.err_pw_short') : msg(x), 'error')); go.disabled = false; }
    } }, u, mode === 'up' ? d : null, p, go, err);
    // جوجل: بيفتح صفحة جوجل الحقيقية عبر Supabase ويرجع على نفس الصفحة بجلسة.
    const gbtn = h('button', { class: 'btn wide big', type: 'button', style: 'margin-top:8px' }, [h('span', { 'aria-hidden': 'true', style: 'font-weight:800;margin-inline-end:.5rem;color:#4285f4' }, 'G'), tr('cm.google_signin')]);
    gbtn.onclick = async () => { gbtn.disabled = true; try { await C.googleStart(); } catch { gbtn.disabled = false; } };
    // دخول بلينك على الإيميل: إيميل -> لينك في الرسالة -> اللينك يرجّع للتطبيق بجلسة.
    const em = h('input', { class: 'input', type: 'email', placeholder: tr('cm.ph_email'), autocomplete: 'email', inputmode: 'email', autocapitalize: 'none', 'aria-label': tr('cm.ph_email'), dir: 'ltr' });
    const oerr = h('div', {});
    const sendB = h('button', { class: 'btn primary wide big', type: 'button' }, tr('cm.link_send'));
    sendB.onclick = async () => {
      clear(oerr); sendB.disabled = true;
      try { await C.emailOtpStart(em.value); oerr.append(notice(tr('cm.link_sent'), 'success')); sendB.textContent = tr('cm.link_send'); sendB.disabled = false; }
      catch (x) { oerr.append(notice(msg(x), 'error')); sendB.disabled = false; }
    };
    const linkBox = h('div', { class: 'card', style: 'margin-top:12px' }, h('h3', {}, tr('cm.otp_title')), h('p', { class: 'muted small' }, tr('cm.otp_lead')), em, sendB, oerr);
    box.append(form, gbtn, linkBox, h('p', { class: 'center' }, h('button', { class: 'link-btn', type: 'button', onclick: () => { mode = mode === 'up' ? 'in' : 'up'; draw(); } }, mode === 'up' ? tr('cm.have_account') : tr('cm.no_account')),
      mode === 'in' ? [' · ', h('button', { class: 'link-btn', type: 'button', onclick: () => recoverView(root) }, tr('cm.forgot'))] : null));
  };
  root.append(h('div', { class: 'card k-hero' }, h('div', { class: 'k-hero-ico' }, icon('users')), h('h1', {}, tr('cm.hero_title')),
    h('p', { class: 'muted' }, tr('cm.hero_lead')), box,
    h('p', { class: 'muted small' }, tr('cm.terms_lead'), h('a', { href: './terms.html', target: '_blank', rel: 'noopener' }, tr('cm.terms')), tr('cm.and'), h('a', { href: './privacy.html', target: '_blank', rel: 'noopener' }, tr('st.privacy')), '.'),
    sessionStorage.getItem('kAdd') ? h('p', { class: 'muted small' }, tr('cm.joined_note', { u: sessionStorage.getItem('kAdd') })) : null));
  draw();
}
function googleUsernameView(root) {
  const u = h('input', { class: 'input', placeholder: tr('cm.ph_username2'), autocapitalize: 'none', maxlength: 20, 'aria-label': tr('cm.username'), dir: 'ltr' });
  const d = h('input', { class: 'input', placeholder: tr('cm.ph_name'), maxlength: 40, 'aria-label': tr('cm.name') });
  const err = h('div', {}); const go = h('button', { class: 'btn primary wide big', type: 'submit' }, tr('cm.continue'));
  root.append(h('div', { class: 'card' }, h('h2', {}, tr('cm.pick_name_title')), h('p', { class: 'muted' }, tr('cm.pick_name_lead')),
    h('form', { onsubmit: async (e) => { e.preventDefault(); clear(err); go.disabled = true; try { await C.createProfileForSession(u.value, d.value); location.reload(); } catch (x) { err.append(notice(msg(x), 'error')); go.disabled = false; } } }, u, d, go, err),
    h('p', { class: 'center' }, h('button', { class: 'link-btn', type: 'button', onclick: () => { C.signOut(); location.reload(); } }, tr('cm.signout')))));
}
function codeView(root, code) {
  clear(root); root.append(h('div', { class: 'card' }, h('h2', {}, tr('cm.created')), h('p', {}, tr('cm.recovery_lead')),
    h('div', { class: 'k-code', dir: 'ltr' }, code), h('div', { class: 'row gap wrap' }, h('button', { class: 'btn', onclick: () => copy(code, tr('cm.code_copied')) }, tr('cm.copy_code')), h('button', { class: 'btn primary', onclick: () => location.reload() }, tr('cm.saved_continue')))));
}
function recoverView(root) {
  clear(root); const u = h('input', { class: 'input', placeholder: tr('cm.username'), dir: 'ltr', autocapitalize: 'none' }); const c = h('input', { class: 'input', placeholder: tr('cm.recovery_code'), dir: 'ltr' }); const p = h('input', { class: 'input', type: 'password', placeholder: tr('cm.ph_new_pw'), dir: 'ltr' }); const out = h('div', {});
  root.append(h('div', { class: 'card' }, h('h2', {}, tr('cm.recover_title')), u, c, p, h('button', { class: 'btn primary wide', onclick: async () => {
    clear(out); try { const ok = await C.recover(u.value.toLowerCase().trim(), c.value, p.value); if (!ok) throw new Error(tr('cm.err_code')); await C.signIn(u.value, p.value); location.reload(); } catch (e) { out.append(notice(e.message === tr('cm.err_code') ? e.message : msg(e), 'error')); } } }, tr('cm.change_pw')), out, h('button', { class: 'link-btn', onclick: () => location.reload() }, tr('cm.back'))));
}

// صف واضح لتفعيل الإشعارات: بيختفي أول ما تتفعّل، ومش بيظهر لو المتصفح رافض الإذن.
async function pushCta(box) {
  if (!P.pushSupported()) return;
  try { if (await P.pushEnabled()) return; } catch { return; }
  if (typeof Notification !== 'undefined' && Notification.permission === 'denied') return;
  const card = h('div', { class: 'card k-pushcta' },
    h('div', { class: 'grow' }, h('strong', {}, tr('cm.push_cta_title')), h('p', { class: 'muted small', style: 'margin:.2rem 0 0' }, tr('cm.push_cta_body'))),
    h('button', { class: 'btn primary', type: 'button', onclick: async (ev) => { const b = ev.currentTarget; b.disabled = true; try { await P.enablePush(); card.remove(); toast(tr('st.notif_push_on'), 'success'); } catch (e) { b.disabled = false; toast(tr('st.notif_push_fail'), 'error'); } } }, tr('cm.push_cta_btn')));
  box.append(card);
}
function mainView(root, me, host) {
  let body = h('div', {}); let tab = 'feed';
  const tabs = h('div', { class: 'k-tabs', role: 'tablist' }); const names = { feed: tr('home.64'), people: tr('cm.tab_people'), lists: tr('cm.tab_lists'), docs: tr('cm.tab_docs'), chat: tr('cm.tab_chat') };
  const draw = () => {
    clear(tabs); for (const k of Object.keys(names)) tabs.append(h('button', { class: 'k-tab', role: 'tab', 'aria-selected': k === tab, onclick: () => { tab = k; draw(); } }, names[k], (k === 'people' && pendingCount() > 0) ? h('span', { class: 'k-count', 'aria-label': tr('cm.pending_aria', { n: pendingCount() }) }, arNum(pendingCount())) : null));
    // A fresh body each draw: a slower tab that finishes late writes into a detached node instead of on top of the new one.
    const fresh = h('div', {}); body.replaceWith(fresh); body = fresh;
    ({ feed: feedTab, people: peopleTab, lists: listsTab, docs: docsTab, chat: chatTab })[tab](body, me, draw);
  };
  window.addEventListener('kalima-pending', () => { if (!tabs.isConnected) return; const t0 = tabs.querySelectorAll('.k-tab')[1]; if (!t0) return; const old0 = t0.querySelector('.k-count'); if (old0) old0.remove(); if (pendingCount() > 0) t0.append(h('span', { class: 'k-count' }, arNum(pendingCount()))); });
  refreshPending();
  const cnt = h('div', { class: 'muted small' }); meCountsEl = cnt; meId = me.id; meUsername = me.username || ''; followersN = null; refreshMeCounts();
  // The action buttons live in their own row: five icons next to the name squeezed the name and the
  // follower counts into a column a few characters wide on a phone.
  const head = h('div', { class: 'card k-me' }, av(me, true), h('div', { class: 'grow k-me-info' }, h('div', { class: 'k-name' }, nm(me)), h('div', { class: 'muted small k-me-user', dir: 'ltr' }, '@' + me.username), cnt),
    h('div', { class: 'k-me-actions' },
      h('button', { class: 'icon-btn', 'aria-label': tr('cm.copy_invite'), onclick: () => copy(inviteLink(me.username), tr('cm.invite_copied')) }, icon('share')),
      ...photoBtn(me),
      h('button', { class: 'icon-btn', 'aria-label': tr('cm.edit_profile'), onclick: () => editProfile(me, host) }, icon('edit')),
      h('button', { class: 'icon-btn', 'aria-label': tr('title.account'), onclick: () => accountDialog(me) }, icon('settings')),
      h('button', { class: 'icon-btn', 'aria-label': tr('cm.signout'), onclick: async () => { if (await confirmDialog(tr('cm.signout_q'), tr('cm.signout_help'), tr('cm.signout'), false)) { C.signOut(); location.reload(); } } }, icon('x'))));
  const cta = h('div', {}); root.append(head, roomCard(), tabs, cta, body); draw(); syncStats(me); pushCta(cta);
  const kd = sessionStorage.getItem('kDoc'); if (kd) { sessionStorage.removeItem('kDoc'); location.hash = '#/doc/' + kd; return; }
  const pending = sessionStorage.getItem('kAdd'); if (pending && pending !== me.username) { sessionStorage.removeItem('kAdd'); addByName(pending, () => { tab = 'people'; draw(); }); } else sessionStorage.removeItem('kAdd');
}
async function editProfile(me, host) {
  // «إلغاء» في أي خطوة = سيب القيمة زي ما هي وكمّل، مش وقّف التعديل كله.
  // قبل كده، حساب من غير نبذة كان بيوقف التعديل عند خطوة النبذة والباقي ما بيظهرش خالص.
  const name = await promptDialog(tr('cm.name_title'), tr('cm.name_help'), me.display_name || '');
  const bio = await promptDialog(tr('cm.bio_title'), tr('cm.bio_help'), me.bio || '');
  const emoji = await promptDialog(tr('cm.emoji_title'), tr('cm.emoji_help'), me.avatar || '🙂'); const stats = await confirmDialog(tr('cm.stats_title'), tr('cm.stats_help'), tr('cm.yes'), false);
  const keep = (v, cur) => (v === null || v === undefined ? cur : v);
  // الخصوصية هنا كمان، مش في إعدادات الحساب بس: السلوك الافتراضي بيختلف حسب الحساب،
  // فلازم يبقى واضح في نفس الشاشة اللي بيعدّل فيها ملفه.
  const privNow = me.is_private !== false;
  const privSwitch = await confirmDialog(tr('cm.priv_title'), tr(privNow ? 'cm.priv_q_on' : 'cm.priv_q_off'), tr(privNow ? 'cm.priv_to_public' : 'cm.priv_to_private'), false);
  const wantPrivate = privSwitch ? !privNow : privNow;
  const patch = { display_name: (keep(name, '') || me.username).slice(0, 40), bio: String(keep(bio, me.bio || '') || '').slice(0, 160) || null, avatar: [...(keep(emoji, me.avatar || '🙂') || '🙂')].slice(0, 2).join(''), show_stats: stats };
  if (me.avatar_img && await confirmDialog(tr('cm.photo_title'), tr('cm.photo_help'), tr('cm.remove_it'), true)) patch.avatar_img = null;
  try { await C.updateProfile(patch); if (wantPrivate !== privNow) await C.setPrivate(wantPrivate); location.reload(); } catch (e) { toast(msg(e), 'error'); }
}
function photoBtn(me) {
  const f = h('input', { type: 'file', accept: 'image/*', hidden: true });
  f.addEventListener('change', async () => { const file = f.files[0]; f.value = ''; if (!file) return; try { await C.updateProfile({ avatar_img: await C.avatarFromFile(file) }); location.reload(); } catch (e) { toast(msg(e), 'error'); } });
  return [h('button', { class: 'icon-btn', 'aria-label': tr('cm.photo_aria'), onclick: () => f.click() }, icon('image')), f];
}
async function syncStats(me) { try { if (!me.show_stats) return; const st = await getStats(); const words = (st.learning || 0) + (st.learned || 0); if (me.stat_words !== words || me.stat_streak !== st.streak) await C.updateProfile({ stat_words: words, stat_streak: st.streak }); } catch { /* optional */ } }
async function showProfile(p, redraw) {
  const dlg = h('dialog', { class: 'card profile-dialog', dir: uiDir() });
  document.body.append(dlg); dlg.addEventListener('close', () => dlg.remove());
  dlg.append(spinner(tr('cm.loading'))); dlg.showModal();
  let me = null, fo = [], fl = [];
  try { me = await C.myProfile(); } catch { /* offline */ }
  try { [fo, fl] = await Promise.all([C.following(), C.followers()]); } catch { /* offline */ }
  const isMe = !!(me && me.id === p.id);
  const iFollow = fo.some((x) => x.followee === p.id);
  const followsMe = fl.some((x) => x.follower === p.id);
  try {
    const [f, cm] = await Promise.all([C.profileOf(p.id), C.followCounts([p.id])]);
    const c = cm[p.id];
    clear(dlg);
    const act = h('div', { class: 'row gap wrap', style: 'justify-content:center;margin:.6rem 0' });
    if (isMe) {
      act.append(h('a', { class: 'btn primary', href: '#/account', onclick: () => dlg.close() }, [icon('user'), tr('cm.account_settings')]));
    } else {
      act.append(iFollow
        ? h('button', { class: 'btn', onclick: async () => { try { await C.unfollow(p.id); toast(tr('cm.unfollowed'), 'success'); dlg.close(); redraw?.(); } catch (e) { toast(msg(e), 'error'); } } }, tr('cm.unfollow'))
        : h('button', { class: 'btn primary', onclick: async () => { try { const st = await C.follow(p.id); toast(st === 'pending' ? tr('cm.follow_pending') : tr('cm.now_following'), 'success'); dlg.close(); redraw?.(); } catch (e) { const bl = await C.blockedIds().catch(() => []); if (bl.includes(p.id)) toast(tr('cm.blocked_cant_follow'), 'error'); else toast(msg(e), 'error'); } } }, [icon('user'), ' ' + tr('cm.follow_btn')]));
      if (followsMe && !iFollow) act.append(h('button', { class: 'btn', onclick: async () => { try { const st = await C.follow(p.id); toast(st === 'pending' ? tr('cm.follow_pending') : tr('cm.mutual'), 'success'); dlg.close(); redraw?.(); } catch (e) { const bl = await C.blockedIds().catch(() => []); if (bl.includes(p.id)) toast(tr('cm.blocked_cant_follow'), 'error'); else toast(msg(e), 'error'); } } }, tr('cm.follow_back')));
      act.append(h('button', { class: 'btn', onclick: async () => { const r = await promptDialog(tr('cm.report'), tr('cm.report_why', { u: f.username })); if (r) { await C.report(f.username, r).then(() => toast(tr('cm.report_sent'), 'success')).catch((e) => toast(msg(e), 'error')); } } }, tr('cm.report')));
      if (f.avatar_img && !C.isImageHiddenFor('avatar', p.id)) act.append(h('button', { class: 'btn', onclick: () => reportImageFlow('avatar', p.id, 0, () => { dlg.close(); redraw?.(); }) }, tr('cm.report_photo')));
      act.append(h('button', { class: 'btn danger-outline', onclick: async () => { if (await confirmDialog(tr('cm.block'), tr('cm.block_q', { u: f.username }), tr('cm.block'), true)) { await C.block(p.id); toast(tr('cm.blocked_done'), 'success'); await refreshMeCounts(); dlg.close(); redraw?.(); } } }, tr('cm.block')));
    }
    dlg.append(
      h('div', { style: 'text-align:center' }, av(f, true), h('div', { class: 'k-name' }, nm(f)),
        h('div', { class: 'muted small', dir: 'ltr' }, '@' + f.username), f.bio ? h('p', {}, f.bio) : null,
        (isMe ? h('p', { class: 'muted small' }, followTxt(fl.length, fo.length)) : (c ? h('p', { class: 'muted small' }, followTxt(c.followers, c.following)) : null)),
        f.show_stats ? h('p', {}, tr('cm.stats_line', { w: num(f.stat_words || 0), d: num(f.stat_streak || 0) })) : null),
      act,
      h('div', { class: 'row gap wrap', style: 'justify-content:center' },
        h('button', { class: 'btn small', onclick: () => { dlg.close(); location.hash = '#/friends'; toast(tr('cm.lists_tab_hint'), 'info'); } }, [icon('star'), tr('cm.his_lists')]),
        h('button', { class: 'btn small', onclick: () => dlg.close() }, tr('cm.close'))));
  } catch (e) { clear(dlg); dlg.append(notice(msg(e), 'error'), h('button', { class: 'btn', onclick: () => dlg.close() }, tr('cm.close'))); }
}
const imgReasons = () => [tr('cm.r_sexual'), tr('cm.r_violence'), tr('cm.r_hate'), tr('cm.r_impersonate'), tr('cm.r_other')];
async function reportImageFlow(kind, uid, mid, after) {
  const r = await choiceDialog(tr('cm.report_photo'), tr('cm.report_photo_lead'), imgReasons());
  if (!r) return;
  try { await C.reportImage(kind, uid, mid, r); toast(tr('cm.report_photo_done'), 'success'); after?.(); } catch (e) { toast(msg(e), 'error'); }
}
async function addByName(u, done, say) {
  let p = null;
  try { p = await C.findUser(u); if (!p) { if (say) say(tr('cm.no_such_user')); toast(tr('cm.no_such_user'), 'error'); return; }
    if (say) say('');
    if (!(await confirmDialog(tr('cm.follow_title'), tr('cm.follow_q', { name: p.display_name || p.username, u: p.username }), tr('cm.follow_btn'), false))) return;
    const st = await C.follow(p.id); toast(st === 'pending' ? tr('cm.follow_pending') : tr('cm.now_following'), 'success'); done?.(); } catch (e) { const bl = await C.blockedIds().catch(() => []); if (bl.includes(p.id)) toast(tr('cm.blocked_cant_follow'), 'error'); else toast(e.status === 409 ? tr('cm.already_following') : msg(e), 'error'); }
}

async function feedTab(box, me) {
  box.append(spinner(tr('cm.loading_feed')));
  let ev, fr; try { [ev, fr] = await Promise.all([C.feedPage({ limit: 20 }), C.following()]); } catch (e) { clear(box); box.append(notice(msg(e), 'error')); return; }
  clear(box); postWeekly(me);
  // رجوع للتاب = الفيد يتحدّث من غير reload: لو حد قفل «نشاطك» أو بقى خاص، كروته تختفي.
  if (!box.__feedWired) {
    box.__feedWired = true;
    let lastAt = Date.now();
    const onBack = () => {
      if (document.visibilityState !== 'visible') return;
      if (!box.isConnected) { document.removeEventListener('visibilitychange', onBack); window.removeEventListener('focus', onBack); return; }
      if (Date.now() - lastAt < 8000) return;
      lastAt = Date.now(); feedTab(box, me);
    };
    document.addEventListener('visibilitychange', onBack);
    window.addEventListener('focus', onBack);
  }
  // Drop repeated events for the same action (same user, kind and payload within a minute).
  const seen = new Set();
  ev = ev.filter((e) => {
    const key = [e.user_id, e.kind, JSON.stringify(e.payload || {}), Math.floor(new Date(e.created_at).getTime() / 60000)].join('|');
    if (seen.has(key)) return false;
    seen.add(key); return true;
  });
  const week = Date.now() - 7 * 864e5; const best = new Map();
  for (const e of ev) if (e.kind === 'challenge' && new Date(e.created_at) >= week) { const k = e.user_id; const s = e.payload?.score || 0; if (!best.has(k) || s > best.get(k).s) best.set(k, { s, p: e.profile }); }
  if (best.size > 1) box.append(h('div', { class: 'card' }, h('h3', {}, tr('cm.week_rank')), [...best.values()].sort((a, b) => b.s - a.s).slice(0, 5).map((x, i) => h('div', { class: 'k-row' }, h('span', { class: 'k-rank' }, arNum(i + 1)), av(x.p), h('span', { class: 'grow' }, nm(x.p)), h('strong', {}, tr('cm.rank_score', { n: x.s }))))));
  if (!fr.length && !ev.length) { box.append(h('div', { class: 'card empty' }, h('h3', {}, tr('cm.no_feed')), h('p', { class: 'muted' }, tr('cm.no_feed_lead')), h('button', { class: 'btn primary', onclick: () => copy(inviteLink(me.username), tr('cm.invite_copied2')) }, [icon('share'), tr('cm.copy_invite2')]))); return; }
  const card = (e) => {
    const t = e.kind === 'challenge' && e.payload.vs ? tr('cm.ev_challenge_vs', { s: num(e.payload.score), v: num(e.payload.vsScore), who: String(e.payload.vs) })
      : e.kind === 'challenge' ? tr('cm.ev_challenge', { score: num(e.payload.score), total: num(e.payload.total || 5), sec: num(e.payload.sec) })
      : e.kind === 'learned' ? tr('cm.ev_learned', { n: e.payload.n })
      : e.kind === 'list' ? tr('cm.ev_list', { name: clip(String(e.payload.name || ''), 60), n: e.payload.n })
      : tr('cm.ev_new');
    const mine = (e.cheers || []).some((c) => c.user_id === me.id); let n = (e.cheers || []).length; let on = mine; const cnt = h('span', {}, n || '');
    const btn = h('button', { class: 'k-cheer', 'aria-pressed': on, 'aria-label': tr('cm.cheer'), onclick: async () => { try { on ? await C.uncheer(e.id) : await C.cheer(e.id); on = !on; n += on ? 1 : -1; btn.setAttribute('aria-pressed', on); cnt.textContent = n || ''; } catch (x) { toast(msg(x), 'error'); } } }, icon('heart'), cnt);
    return h('div', { class: 'card k-ev' }, av(e.profile, false, e.user_id), h('div', { class: 'grow' }, h('div', {}, h('strong', {}, e.user_id === me.id ? tr('cm.you') : nm(e.profile)), ' ', t), h('div', { class: 'muted small' }, ago(e.created_at))), btn);
  };
  const list = h('div', {});
  for (const e of ev) list.append(card(e));
  box.append(list);
  // تحميل تدريجي: صفحة ٢٠ عنصر، والباقي لما المستخدم ينزل لتحت أو يدوس «المزيد».
  let oldest = ev.length ? ev[ev.length - 1].created_at : null;
  let busy = false, done = ev.length < 20;
  const more = h('button', { class: 'btn wide', type: 'button' }, tr('cm.more'));
  const loadMore = async () => {
    if (busy || done || !oldest) return;
    busy = true; more.disabled = true; more.textContent = tr('cm.loading_feed');
    try {
      const next = await C.feedPage({ before: oldest, limit: 20 });
      const fresh = next.filter((e) => { const k = e.id; if (seen.has(k)) return false; seen.add(k); return true; });
      for (const e of fresh) list.append(card(e));
      if (next.length) oldest = next[next.length - 1].created_at;
      if (next.length < 20) { done = true; more.remove(); }
    } catch (e) { toast(msg(e), 'error'); }
    finally { busy = false; if (!done && more.isConnected) { more.disabled = false; more.textContent = tr('cm.more'); } }
  };
  if (done) return;
  more.addEventListener('click', loadMore);
  box.append(more);
  try { const io = new IntersectionObserver((ents) => { if (ents.some((x) => x.isIntersecting)) loadMore(); }, { rootMargin: '300px' }); io.observe(more); } catch { /* مش مدعوم */ }
}
async function postWeekly(me) {
  try { const last = await kvGet('kWeeklyPost'); if (last && Date.now() - last < 864e5) return; const wk = Date.now() - 7 * 864e5; const n = (await getAllStates()).filter((s) => s.status === 'learned' && s.learnedAt >= wk).length; if (n > 0 && (await C.postEvent('learned', { n }))) await kvSet('kWeeklyPost', Date.now()); } catch { /* ignore */ }
}
async function peopleTab(box, me, redraw) {
  const input = h('input', { class: 'input', placeholder: tr('cm.ph_friend'), dir: 'ltr', autocapitalize: 'none', 'aria-label': tr('cm.friend_username') });
  const msgEl = h('p', { class: 'small', role: 'alert', style: 'color:var(--danger,#c0392b);margin:.3rem 0', hidden: true });
  const say = (m) => { msgEl.textContent = m || ''; msgEl.hidden = !m; };
  const goBtn = h('button', { class: 'btn primary', type: 'submit' }, tr('cm.follow_btn'));
  input.addEventListener('input', () => say(''));
  box.append(h('form', { class: 'row gap bar', onsubmit: async (e) => {
    e.preventDefault(); const u = input.value.trim().toLowerCase().replace(/^@/, '');
    if (!u) { say(tr('cm.enter_username')); return; }
    if (goBtn.disabled) return;
    goBtn.disabled = true; goBtn.textContent = tr('cm.searching');
    try { await addByName(u, redraw, say); } finally { goBtn.disabled = false; goBtn.textContent = tr('cm.follow_btn'); }
  } }, input, goBtn), msgEl,
    h('p', { class: 'muted small' }, tr('cm.no_stranger_search')));
  const list = h('div', {}, spinner(tr('cm.loading'))); box.append(list);
  try {
    const [fo, fl, pin, pout] = await Promise.all([C.following(), C.followers(), C.pendingIn(), C.pendingOut()]); clear(list); const mineIds = new Set(fo.map((x) => x.followee)); const poutIds = new Set(pout.map((x) => x.followee)); const cm = await C.followCounts([...new Set([...fo.map((x) => x.followee), ...fl.map((x) => x.follower)])]).catch(() => ({}));
    if (pin.length) list.append(h('h3', {}, tr('cm.sec_requests', { n: pin.length })), pin.map((x) => h('div', { class: 'card k-row' }, av(x.profile), h('div', { class: 'grow', style: 'cursor:pointer', onclick: () => showProfile(x.profile, redraw) }, h('div', { class: 'person-name' }, nm(x.profile)), h('div', { class: 'muted small', dir: 'ltr' }, '@' + x.profile.username)),
      h('button', { class: 'btn primary', onclick: async () => { try { await C.respondFollow(x.follower, true); await refreshMeCounts(); refreshPending(); redraw(); } catch (e) { toast(msg(e), 'error'); } } }, tr('cm.accept')), h('button', { class: 'btn', onclick: async () => { try { await C.respondFollow(x.follower, false); await refreshMeCounts(); refreshPending(); redraw(); } catch (e) { toast(msg(e), 'error'); } } }, tr('cm.decline')))));
    if (pout.length) list.append(h('h3', {}, tr('cm.sec_pending_out', { n: pout.length })), pout.map((x) => h('div', { class: 'card k-row' }, av(x.profile), h('div', { class: 'grow' }, h('div', {}, nm(x.profile)), h('div', { class: 'muted small', dir: 'ltr' }, '@' + x.profile.username)), h('button', { class: 'btn', onclick: async () => { await C.unfollow(x.followee); redraw(); } }, tr('cm.cancel_request')))));
    const bl = await C.blockedList().catch(() => []);
    if (bl.length) {
      const remembered = (await kvGet('blockedNames')) || {};
      list.append(h('h3', {}, tr('cm.sec_blocked', { n: bl.length })), bl.map((x) => {
        const pr = x.profile || remembered[x.blocked] || null;
        return h('div', { class: 'card k-row' }, av(pr), h('div', { class: 'grow' }, h('div', { class: 'person-name' }, nm(pr)), h('div', { class: 'muted small', dir: 'ltr' }, pr?.username ? '@' + pr.username : '')),
          h('button', { class: 'btn', onclick: async () => { try { await C.unblock(x.blocked); toast(tr('cm.unblocked'), 'success'); await refreshMeCounts(); redraw(); } catch (e) { toast(msg(e), 'error'); } } }, tr('cm.unblock')));
      }));
    }
    list.append(h('h3', {}, tr('cm.sec_following', { n: fo.length })), fo.length ? fo.map((x) => personRow(x.profile, redraw, true, false, cm[x.followee])) : h('p', { class: 'muted' }, tr('cm.not_following_any')),
      h('h3', {}, tr('cm.sec_followers', { n: fl.length })), fl.length ? fl.map((x) => personRow(x.profile, redraw, mineIds.has(x.follower), false, cm[x.follower], poutIds.has(x.follower))) : h('p', { class: 'muted' }, tr('cm.no_followers')));
  } catch (e) { clear(list); list.append(notice(msg(e), 'error')); }
}
function personRow(p, redraw, isFollowing, alreadyFollow, c, pendingOut = false) {
  const followBtn = h('button', { class: 'btn primary', onclick: async () => { try { const st = await C.follow(p.id); toast(st === 'pending' ? tr('cm.follow_pending') : tr('cm.now_following'), 'success'); await refreshMeCounts(); redraw(); } catch (e) { const bl = await C.blockedIds().catch(() => []); if (bl.includes(p.id)) toast(tr('cm.blocked_cant_follow'), 'error'); else toast(msg(e), 'error'); } } }, tr('cm.follow_row'));
  const act = isFollowing ? h('button', { class: 'btn', onclick: async () => { await C.unfollow(p.id); await refreshMeCounts(); redraw(); } }, tr('cm.unfollow'))
    : (pendingOut ? h('button', { class: 'btn', onclick: async () => { try { await C.unfollow(p.id); toast(tr('cm.request_cancelled'), 'success'); await refreshMeCounts(); redraw(); } catch (e) { toast(msg(e), 'error'); } } }, tr('cm.cancel_request'))
      : (alreadyFollow ? h('span', { class: 'badge' }, tr('cm.following_badge')) : followBtn));
  const menu = h('details', { class: 'more-menu' }, h('summary', { class: 'btn', 'aria-label': tr('cm.more') }, icon('more')), h('div', { class: 'menu' },
    h('button', { type: 'button', onclick: async () => { const r = await promptDialog(tr('cm.report'), tr('cm.report_why', { u: p.username })); if (r) { await C.report(p.username, r).then(() => toast(tr('cm.report_sent'), 'success')).catch((e) => toast(msg(e), 'error')); } } }, tr('cm.report')),
    h('button', { type: 'button', class: 'danger', onclick: async () => { if (await confirmDialog(tr('cm.block'), tr('cm.block_q2', { u: p.username }), tr('cm.block'), true)) { await C.block(p.id); await rememberBlocked(p); await refreshMeCounts(); redraw(); } } }, tr('cm.block'))));
  return h('div', { class: 'card k-row k-person' }, h('span', { style: 'cursor:pointer', onclick: () => showProfile(p, redraw) }, av(p)),
    h('div', { class: 'grow', style: 'cursor:pointer', onclick: () => showProfile(p, redraw) }, h('div', { class: 'person-name' }, nm(p)), h('div', { class: 'muted small', dir: 'ltr' }, '@' + p.username), c ? h('div', { class: 'muted small' }, followTxt(c.followers, c.following)) : null),
    h('button', { class: 'icon-btn', 'aria-label': tr('cm.profile'), onclick: () => showProfile(p, redraw) }, icon('user')), act, menu);
}
async function listsTab(box, me) {
  box.append(h('p', { class: 'muted small' }, tr('cm.share_list_lead')), h('a', { class: 'btn', href: '#/lists' }, tr('nav.lists')));
  const list = h('div', {}, spinner(tr('cm.loading'))); box.append(list);
  try {
    const raw = await C.friendLists(); clear(list);
    // نفس القايمة كانت بتتنشر أكتر من مرة، فبتظهر مكررة. بنعرض نسخة واحدة لكل (صاحب + اسم)، بأحدث نسخة وأكتر كلمات.
    const seen = new Map();
    for (const r of raw) { const k = r.owner + '|' + String(r.name || '').trim().toLowerCase(); const prev = seen.get(k); if (!prev || (r.terms || []).length >= (prev.terms || []).length) seen.set(k, r); }
    const rows = [...seen.values()];
    if (!rows.length) { list.append(h('p', { class: 'muted' }, tr('cm.no_shared_lists'))); return; }
    for (const r of rows) list.append(h('div', { class: 'card' }, h('div', { class: 'k-row' }, av(r.profile), h('div', { class: 'grow' }, h('strong', {}, r.name), h('div', { class: 'muted small' }, `${r.owner === me.id ? tr('cm.you') : nm(r.profile)} · ${tr('cm.words_n', { n: r.terms.length })}`))),
      h('p', { class: 'muted small', dir: 'ltr' }, r.terms.slice(0, 12).join(', ') + (r.terms.length > 12 ? '…' : '')),
      h('div', { class: 'row gap wrap' }, r.owner === me.id ? h('button', { class: 'btn', onclick: async () => { await C.deleteSharedList(r.id); toast(tr('cm.removed'), 'success'); listsTab(clear(box), me); } }, tr('cm.unpublish')) :
        h('button', { class: 'btn primary', onclick: async (e) => {
          const btn = e.currentTarget; btn.disabled = true;
          try {
            const l = await createList(r.name);
            const added = Number(await addTermsToList(l.id, r.terms)) || 0;
            if (added && added < r.terms.length) toast(tr('err.partial_add', { n: num(added), m: num(r.terms.length) }), 'error', 6000);
            else if (!added) toast(tr('err.add_failed'), 'error', 6000);
            else toast(tr('cm.added_to_lists'), 'success');
          } catch { toast(tr('err.add_failed'), 'error', 6000); btn.disabled = false; }
        } }, tr('cm.add_to_my_lists')))));
  } catch (e) { clear(list); list.append(notice(msg(e), 'error')); }
}
async function docsTab(box, me) {
  box.append(h('p', { class: 'muted small' }, tr('cm.docs_lead')), h('a', { class: 'btn primary', href: '#/scan' }, [icon('doc'), tr('cm.new_text')]));
  const list = h('div', {}, spinner(tr('cm.loading'))); box.append(list);
  try {
    const rows = await C.myDocs(); clear(list); if (!rows.length) { list.append(h('p', { class: 'muted' }, tr('cm.no_docs'))); return; }
    for (const r of rows) list.append(h('div', { class: 'card k-row' }, av(r.profile), h('div', { class: 'grow' }, h('a', { href: '#/doc/' + r.id }, h('strong', { dir: 'auto' }, docTitle(r.title))), h('div', { class: 'muted small' }, `${r.owner === me.id ? tr('cm.you') : nm(r.profile)} · ${ago(r.created_at)}`)),
      h('button', { class: 'icon-btn', 'aria-label': tr('cm.copy_link'), onclick: () => copy(location.origin + location.pathname + '#/doc/' + r.id, tr('cm.link_copied')) }, icon('share')),
      h('button', { class: 'icon-btn', 'aria-label': tr('lists.remove'), onclick: async () => { if (await confirmDialog(tr('cm.delete_doc_q'), r.owner === me.id ? tr('cm.delete_doc_all') : tr('cm.delete_doc_me'), tr('lists.remove'), true)) { await (r.owner === me.id ? C.deleteDoc(r.id) : C.leaveDoc(r.id)); docsTab(clear(box), me); } } }, icon('trash'))));
  } catch (e) { clear(list); list.append(notice(msg(e), 'error')); }
}

// Used by Document: share the current text.
export async function shareText(text, redraw) {
  if (!C.signedIn()) { if (await confirmDialog(tr('cm.need_account'), tr('cm.need_account_share'), tr('cm.yes'), false)) location.hash = '#/friends'; return; }
  const t = String(text || '').trim(); if (t.length < 5) { toast(tr('cm.type_first'), 'info'); return; }
  // العنوان المقترح بيتقص عند كلمة كاملة وبـ«…» بدل ما يتقطع في نص كلمة (كان بيطلع «…vital sig»).
  const title = await promptDialog(tr('cm.doc_title'), tr('cm.doc_title_help'), clip(t.replace(/\s+/g, ' '), 40)); if (!title) return;
  try { const d = await C.createDoc(title, t); const link = location.origin + location.pathname + '#/doc/' + d.id; const sub = await promptDialog(tr('cm.share'), tr('cm.share_with_help'), '');
    if (sub) { const p = await C.findUser(sub.replace(/^@/, '')); if (p) { await C.shareDocWith(d.id, p.id); toast(tr('cm.shared_with', { u: p.username }), 'success'); } else toast(tr('cm.no_such_user'), 'error'); }
    try { if (navigator.share) { await navigator.share({ title, text: tr('cm.read_with_me'), url: link }); return; } } catch (e) { if (e && e.name === 'AbortError') return; }
    await copy(link, tr('cm.link_copied2')); } catch (e) { toast(msg(e), 'error'); }
}
export async function publishListById(id) {
  if (!C.signedIn()) { if (await confirmDialog(tr('cm.need_account'), tr('cm.need_account_publish'), tr('cm.yes'), false)) location.hash = '#/friends'; return; }
  const l = (await getLists()).find((x) => x.id === id); if (!l || !l.terms.length) { toast(tr('cm.list_empty'), 'info'); return; }
  try { await C.publishList(l.name, l.terms); toast(tr('cm.list_published'), 'success'); } catch (e) { toast(msg(e), 'error'); }
}
export { C };

let chatTimer;
async function chatTab(box, me, redraw) {
  clearInterval(chatTimer);
  kvGet('lastPurge').then((t) => { if (t && Date.now() - t < 864e5) return; kvSet('lastPurge', Date.now()); C.purgeChat().catch(() => {}); C.purgeOwnMedia().catch(() => {}); });
  const list = h('div', {}, spinner(tr('cm.loading'))); box.append(h('p', { class: 'muted small' }, tr('cm.chat_mutual_only')), list);
  try {
    const [fo, fl, un, rec] = await Promise.all([C.following(), C.followers(), C.unreadCounts().catch(() => ({})), C.recentMessages().catch(() => [])]);
    const flIds = new Set(fl.map((x) => x.follower)); const mutual = fo.filter((x) => flIds.has(x.followee)).map((x) => x.profile);
    // آخر رسالة لكل صاحب: الرسايل جاية الأحدث الأول، فأول واحدة تقابلنا لكل واحد هي آخر واحدة.
    const lastBy = {};
    for (const m of rec || []) { const other = m.sender === me.id ? m.recipient : m.sender; if (!lastBy[other]) lastBy[other] = m; }
    clear(list);
    if (!mutual.length) { list.append(h('p', { class: 'muted' }, tr('cm.chat_no_mutual'))); return; }
    for (const p of mutual) {
      const lm = lastBy[p.id];
      const prev = lm ? (lm.media_path ? tr(lm.media_kind === 'image' ? 'cm.preview_image' : 'cm.preview_audio') : clip(String(lm.body || ''), 70)) : tr('cm.chat_start');
      list.append(h('button', { class: 'card k-row k-conv', style: 'width:100%;text-align:inherit;cursor:pointer', onclick: () => openChat(box, me, p, redraw) }, av(p),
        h('div', { class: 'grow k-conv-main' },
          h('div', { class: 'row between gap' }, h('strong', { class: 'k-conv-name' }, nm(p)), lm ? h('time', { class: 'k-conv-time', datetime: lm.created_at || '' }, chatTime(lm.created_at)) : null),
          h('div', { class: 'row between gap' }, h('div', { class: 'muted small k-conv-preview', dir: 'auto' }, (lm && lm.sender === me.id ? tr('cm.you') + ': ' : '') + prev),
            un[p.id] ? h('span', { class: 'k-unread', 'aria-label': tr('cm.unread_n', { n: un[p.id] }) }, arNum(un[p.id])) : null))));
    }
  } catch (e) { clear(list); list.append(notice(msg(e), 'error')); }
}
function openChat(box, me, p, redraw) {
  clear(box); try { window.scrollTo(0, 0); } catch { /* ignore */ } let last = 0; const log = h('div', { class: 'k-chat', role: 'log' }); const input = h('input', { class: 'input grow', placeholder: tr('cm.ph_message'), maxlength: 1000, 'aria-label': tr('cm.message') });
  const back = h('button', { class: 'btn', onclick: () => { clearInterval(chatTimer); redraw(); } }, tr('cm.back'));
  const seen = new Set(); let pulling = false;
  // كل رسالة جوه صف فيه وقتها تحتها — كان الشات كله من غير أي وقت.
  const rowOf = (bub, m) => h('div', { class: 'k-msg-row' + (m.sender === me.id ? ' me' : '') }, bub, h('time', { class: 'k-msg-time', datetime: m.created_at || '', title: m.created_at ? fmtDate(m.created_at, { day: 'numeric', month: 'long', year: 'numeric' }) + ' · ' + fmtTime(m.created_at) : '' }, chatTime(m.created_at)));
  const add = (m) => { if (seen.has(m.id)) return; seen.add(m.id); last = Math.max(last, m.id); const bub = h('div', { class: 'k-msg' + (m.sender === me.id ? ' me' : ''), dir: 'auto' }, m.body || '');
    if (!m.media_path) attachWordTools(bub);
    if (m.media_path && m.media_kind === 'image' && C.isImageHiddenFor('chat', m.sender, m.id)) { bub.append(h('em', { class: 'muted small' }, tr('cm.image_hidden'))); log.append(rowOf(bub, m)); return; }
    if (m.media_path) { bub.append(h('span', { class: 'muted small' }, '…')); C.mediaUrl(m.media_path).then((u) => { clear(bub); bub.append(m.media_kind === 'image' ? h('img', { src: u, alt: tr('cm.image'), loading: 'lazy', style: 'max-width:100%;max-height:min(320px,40vh);width:auto;height:auto;object-fit:contain;border-radius:10px;display:block' }) : h('audio', { src: u, controls: true, style: 'max-width:100%' })); if (m.media_kind === 'image' && m.sender !== me.id) bub.append(h('button', { type: 'button', class: 'btn small', style: 'margin-top:6px', onclick: () => reportImageFlow('chat', m.sender, m.id, () => { clear(bub); bub.append(h('em', { class: 'muted small' }, tr('cm.image_hidden'))); }) }, tr('cm.report_photo'))); log.scrollTop = log.scrollHeight; }).catch(() => { clear(bub); bub.append(tr('cm.media_failed')); }); }
    log.append(rowOf(bub, m)); log.scrollTop = log.scrollHeight; };
  // One pull at a time: the send handler and the 4s timer could both fetch the same new row and show it twice.
  const pull = async () => { if (pulling) return; pulling = true; try { const ms = await C.chatHistory(p.id, last); const atEnd = log.scrollHeight - log.scrollTop - log.clientHeight < 60; const first = last === 0; ms.forEach(add); if (ms.length) { if (first || atEnd || last === ms[ms.length - 1].id) log.scrollTop = log.scrollHeight; if (ms.some((m) => m.sender !== me.id)) C.markRead(p.id).catch(() => {}); } } catch (e) { if (!log.querySelector('.notice')) log.append(notice(tr('cm.chat_closed'), 'warn')); clearInterval(chatTimer); } finally { pulling = false; } };
  const send = async (e) => { e.preventDefault(); const t = input.value.trim(); if (!t) return; input.value = ''; try { await C.sendChat(p.id, t); await pull(); } catch (err) { input.value = t; toast(tr('cm.send_failed'), 'error'); } };
  const pic = h('input', { type: 'file', accept: 'image/*', hidden: true }); pic.addEventListener('change', async () => { const f = pic.files[0]; pic.value = ''; if (!f) return; try { toast(tr('cm.uploading'), 'info', 1500); await C.sendMedia(p.id, await C.shrinkImage(f), 'image', 'jpg'); await pull(); } catch { toast(tr('cm.image_failed'), 'error'); } });
  let rec = null, chunks = [];
  const mic = h('button', { class: 'btn', type: 'button', 'aria-label': tr('cm.voice_record') }, icon('mic') || '🎤');
  mic.addEventListener('click', async () => {
    if (rec) { rec.stop(); return; }
    try { const st = await navigator.mediaDevices.getUserMedia({ audio: true }); rec = new MediaRecorder(st); chunks = []; rec.ondataavailable = (e) => chunks.push(e.data); mic.classList.add('primary'); toast(tr('cm.recording'), 'info', 2000);
      rec.onstop = async () => { st.getTracks().forEach((t) => t.stop()); mic.classList.remove('primary'); const type = rec.mimeType || 'audio/webm'; rec = null; const blob = new Blob(chunks, { type }); if (blob.size > 3.5e6) { toast(tr('cm.rec_too_big'), 'error'); return; } try { await C.sendMedia(p.id, blob, 'audio', type.includes('mp4') ? 'm4a' : type.includes('ogg') ? 'ogg' : 'webm'); await pull(); } catch { toast(tr('cm.rec_failed'), 'error'); } };
    } catch { toast(tr('cm.mic_permission'), 'error'); }
  });
  const picBtn = h('button', { class: 'btn', type: 'button', 'aria-label': tr('cm.image'), onclick: () => pic.click() }, icon('image'));
  // The chat owns the screen: the tab chips above it would sit on top of its header, so they hide while it is open.
  document.body.classList.add('k-chat-open');
  box.append(h('div', { class: 'k-chatpage' }, h('div', { class: 'card k-row' }, back, av(p), h('div', { class: 'k-name grow' }, nm(p))), log, h('form', { class: 'row gap k-send', onsubmit: send }, picBtn, mic, pic, input, h('button', { class: 'btn primary', type: 'submit' }, tr('common.send')))));
  pull(); chatTimer = setInterval(() => { if (!document.body.contains(log)) { clearInterval(chatTimer); return; } pull(); }, 4000);
}

async function accountDialog(me) {
  const pushOn = P.pushSupported() ? await P.pushEnabled() : null;
  const dlg = h('dialog', { class: 'card acc-dialog', dir: uiDir() }); document.body.append(dlg); dlg.addEventListener('close', () => dlg.remove());
  const out = h('div', {});
  // Close the sheet before opening any sub-dialog, so nothing stacks or hides behind it.
  const row = (label, help, fn, cls = 'btn') => h('div', { style: 'margin:.7rem 0' }, h('button', { class: cls, type: 'button', style: 'width:100%', onclick: async () => { try { dlg.close(); } catch { /* already closed */ } await fn(); } }, label), help ? h('p', { class: 'muted small' }, help) : null);
  dlg.append(h('h2', {}, tr('title.account')),
    row(tr('cm.new_recovery'), tr('cm.new_recovery_help'), async () => { if (!(await confirmDialog(tr('cm.new_code'), tr('cm.new_code_q'), tr('cm.continue'), false))) return; try { const code = await C.newRecoveryCode(); clear(out); out.append(h('div', { class: 'k-code', dir: 'ltr' }, code), h('button', { class: 'btn', onclick: () => copy(code, tr('cm.code_copied')) }, tr('scan.copy')), h('p', { class: 'muted small' }, tr('cm.save_now'))); } catch (e) { toast(msg(e), 'error'); } }),
    row(me.is_private === false ? tr('cm.priv_off_row') : tr('cm.priv_on_row'), tr('cm.priv_help'), async () => { const to = me.is_private === false; if (!to && !(await confirmDialog(tr('cm.public_title'), tr('cm.public_q'), tr('cm.continue'), true))) return; try { await C.setPrivate(to); toast(to ? tr('cm.now_private') : tr('cm.now_public'), 'success'); setTimeout(() => location.reload(), 600); } catch (e) { toast(msg(e), 'error'); } }),
    row(pushOn === null ? tr('cm.push_unsupported_row') : pushOn ? tr('cm.push_on_row') : tr('cm.push_off_row'), tr('cm.push_help'), async () => { if (pushOn === null) return; try { if (pushOn) { await P.disablePush(); toast(tr('cm.push_off'), 'success'); } else { await P.enablePush(); toast(tr('cm.push_on'), 'success'); } setTimeout(() => location.reload(), 600); } catch (e) { toast(e.message === 'denied' ? tr('cm.push_denied') : e.message === 'no_push' ? tr('cm.push_no_support') : msg(e), 'error'); } }),
    pushOn ? row(tr('cm.push_test'), tr('cm.push_test_help'), async () => { try { await C.testPush(); toast(tr('cm.push_test_sent'), 'info', 4000); } catch (e) { toast(msg(e), 'error'); } }) : null,
    row(tr('cm.change_pw_title'), tr('cm.pw_help'), async () => { const pw = await promptDialog(tr('cm.new_pw_title'), tr('cm.pw_help2'), ''); if (!pw) return; try { await C.changePassword(pw); toast(tr('cm.pw_changed'), 'success'); } catch (e) { toast(msg(e), 'error'); } }),
    row(tr('cm.delete_account'), tr('cm.delete_help'), async () => { const t = await promptDialog(tr('cm.delete_title'), tr('cm.confirm_delete_help', { u: me.username }), ''); if (t !== me.username) { if (t) toast(tr('cm.username_mismatch'), 'error'); return; } try { await C.deleteAccount(); location.reload(); } catch (e) { toast(msg(e), 'error'); } }, 'btn danger-outline'),
    row(tr('cm.signout_row'), tr('cm.signout_row_help'), async () => { if (!(await confirmDialog(tr('cm.signout_q'), tr('cm.signout_q2'), tr('cm.signout'), false))) return; C.signOut(); location.reload(); }, 'btn'),
    out, h('button', { class: 'btn', style: 'width:100%;margin-top:.5rem', onclick: () => dlg.close() }, tr('cm.close')));
  dlg.showModal();
}

// Standalone #/account page: a real door to the account controls that used to be buried in Friends.
export async function renderAccount(host) {
  host.append(h('h1', { dir: uiDir() }, [icon('user'), tr('cm.account')]));
  const box = h('div', { dir: uiDir() });
  host.append(box);
  // مش داخل؟ نعرض فورم الدخول على طول بدل إشعار بيودّي لصفحة تانية.
  if (!C.signedIn()) { await authView(box, 'in'); return; }
  let me = null;
  box.append(spinner(tr('cm.loading')));
  try { me = await withTimeout(C.myProfile(), 10000); }
  catch (e) { clear(box); if (isTimeout(e)) return slowNet(box, () => renderAccount(clear(host))); box.append(notice(msg(e), 'error')); return; }
  clear(box);
  if (!me) { box.append(notice(tr('cm.no_account_data')), h('a', { class: 'btn primary', href: '#/friends' }, tr('cm.friends_page'))); return; }
  box.append(
    h('div', { class: 'card' },
      h('p', {}, tr('cm.account_lead')),
      h('button', { class: 'btn primary wide', type: 'button', onclick: async () => { try { await accountDialog(me); } catch (e) { toast(tr('cm.account_open_fail') + (e.message || ''), 'error'); } } }, [icon('settings'), tr('cm.open_account_settings')])),
    h('div', { class: 'row gap wrap', style: 'margin-top:.6rem' }, h('a', { class: 'btn', href: '#/settings' }, tr('cm.app_settings')),
      h('button', { class: 'btn', type: 'button', onclick: async () => { if (!(await confirmDialog(tr('cm.signout_q'), tr('cm.signout_q2'), tr('cm.signout'), false))) return; C.signOut(); location.reload(); } }, tr('cm.signout_row'))));
}
