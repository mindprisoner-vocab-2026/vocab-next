import { arNum, arDays, arWords } from '../utils.js';
// Friends: accounts, follow, feed, shared lists, shared texts. Arabic-first. Optional: the rest of the app never needs it.
import { icon } from '../../components/icons.js';
import { h, clear, notice, spinner } from '../dom.js';
import * as C from '../../services/community.js';
import * as P from '../../services/push.js';
import { createList, addTermsToList, getLists, getAllStates, getStats, kvGet, kvSet } from '../store.js';
import { toast } from '../../components/toast.js';
import { promptDialog, confirmDialog, choiceDialog } from '../../components/modal.js';
import { attachWordTools } from '../../components/wordTap.js';

const ERR = { bad_username: 'اليوزرنيم 3 إلى 20 حرف إنجليزي صغير أو أرقام أو _', 'User already registered': 'اليوزرنيم ده مأخوذ. جرب غيره.', 'Invalid login credentials': 'اليوزرنيم أو الباسورد غلط.', 'too many lookups': 'دوّرت على يوزرنيمات كتير. استنى شوية وجرب تاني.', 'Password should be at least 8 characters.': 'الباسورد لازم 8 حروف على الأقل.',
  'New password should be different from the old password.': 'الباسورد الجديد لازم يختلف عن القديم.',
  'New password should be different from the old password': 'الباسورد الجديد لازم يختلف عن القديم.',
  'Password is too short': 'الباسورد قصير.',
  'Email not confirmed': 'الإيميل لسه ما اتأكدش.',
  'User not found': 'مفيش حساب بالاسم ده.',
  'Signups not allowed for this instance': 'التسجيل مقفول دلوقتي.',
  'Failed to fetch': 'مش قادر أوصل للسيرفر. اتأكد من النت وجرب تاني.',
  'NetworkError when attempting to fetch resource.': 'مش قادر أوصل للسيرفر. اتأكد من النت وجرب تاني.',
  'JWT expired': 'الجلسة خلصت. سجّل دخول تاني.',
};
const msg = (e) => { if (!ERR[e.message] && e?.status !== 429 && navigator.onLine !== false) rawLog(e); return ERR[e.message] || (e.status === 429 ? 'محاولات كتير. استنى شوية وجرب تاني.' : (navigator.onLine === false ? 'مفيش إنترنت.' : 'حصلت مشكلة. جرب تاني بعد شوية.')); };
// The raw text stays in the console for debugging; the screen is Arabic only.
const rawLog = (e) => { try { if (e && e.message) console.warn('[community]', e.message); } catch { /* ignore */ } };
const inviteLink = (u) => location.origin + location.pathname + '#/friends?add=' + u;
async function copy(t, ok = 'اتنسخ.') { try { await navigator.clipboard.writeText(t); toast(ok, 'success'); } catch { prompt('انسخ:', t); } }
const ago = (iso) => { const m = Math.round((Date.now() - new Date(iso)) / 60000); return m < 1 ? 'دلوقتي' : m < 60 ? `من ${arNum(m)} دقيقة` : m < 1440 ? `من ${arNum(Math.round(m / 60))} ساعة` : `من ${arDays(Math.round(m / 1440))}`; };
const av = (p, big, uid) => h('span', { class: 'k-av' + (big ? ' big' : '') }, (p?.avatar_img && !C.isImageHiddenFor('avatar', p.id || uid)) ? h('img', { src: p.avatar_img, alt: '', style: 'width:100%;height:100%;border-radius:50%;object-fit:cover' }) : (p?.avatar || '🙂'));
const nm = (p) => p?.display_name || p?.username || '؟';
// عربي سليم للأعداد: واحد / اتنين / ٣-١٠ / ١١+ (بدل «١ متابِع» و«٢ متابِع»).
const arCount = (n, f) => (n === 1 ? f.one : n === 2 ? f.two : `${arNum(n)} ${n <= 10 ? f.few : f.many}`);
const followTxt = (fl, fo) => `${arCount(fl, { one: 'متابع واحد', two: 'متابعين', few: 'متابعين', many: 'متابع' })} · بيتابع ${arNum(fo)}`;
// My own follower/following numbers in the card at the top: they used to stay stale until a reload.
let meCountsEl = null, meId = null;
// The numbers come from the same queries that feed the two lists, so the card and the lists agree.
async function refreshMeCounts() {
  if (!meCountsEl) return;
  try { const [fo, fl] = await Promise.all([C.following(), C.followers()]); meCountsEl.textContent = followTxt(fl.length, fo.length); } catch { /* offline */ }
}
// A blocked profile is not readable for everyone (the profile policy only shows people you follow),
// so keep the name and avatar we already had at the moment of blocking.
async function rememberBlocked(p) {
  if (!p?.id) return;
  try { const m = (await kvGet('blockedNames')) || {}; m[p.id] = { username: p.username || '', display_name: p.display_name || '', avatar: p.avatar || '', avatar_img: p.avatar_img || '' }; await kvSet('blockedNames', m); } catch { /* storage full or blocked */ }
}

export async function render(host, { params }) {
  const root = h('div', { class: 'community', dir: 'rtl', lang: 'ar' }); host.append(root);
  if (params.add) sessionStorage.setItem('kAdd', String(params.add).toLowerCase().slice(0, 20));
  if (!C.signedIn()) return authView(root);
  await C.loadHiddenImages();
  root.append(spinner('بحمّل…'));
  let me; try { me = await C.myProfile(); } catch (e) { clear(root); root.append(notice(msg(e), 'error'), h('button', { class: 'btn', onclick: () => { C.signOut(); render(clear(host), { params }); } }, 'خروج')); return; }
  if (!me && C.isGoogleSession()) return googleUsernameView(clear(root));
  if (!me) { C.signOut(); return authView(clear(root)); }
  clear(root); mainView(root, me, host);
}

function authView(root) {
  let mode = 'up'; const box = h('div', {});
  const draw = () => {
    clear(box); const u = h('input', { class: 'input', placeholder: 'اليوزرنيم (إنجليزي)', autocapitalize: 'none', autocomplete: 'username', 'aria-label': 'اليوزرنيم', dir: 'ltr' });
    const p = h('input', { class: 'input', type: 'password', placeholder: 'الباسورد (8 حروف على الأقل)', autocomplete: mode === 'up' ? 'new-password' : 'current-password', 'aria-label': 'الباسورد', dir: 'ltr' });
    const d = h('input', { class: 'input', placeholder: 'اسمك اللي يظهر لأصحابك', maxlength: 40, 'aria-label': 'الاسم' });
    const err = h('div', {}); const go = h('button', { class: 'btn primary wide big', type: 'submit' }, mode === 'up' ? 'اعمل حساب' : 'دخول');
    const form = h('form', { onsubmit: async (e) => {
      e.preventDefault(); clear(err); go.disabled = true;
      try {
        if (mode === 'up') { if (p.value.length < 8) throw new Error('الباسورد قصير'); const code = await C.signUp(u.value, p.value, d.value); return codeView(root, code); }
        await C.signIn(u.value, p.value); location.reload();
      } catch (x) { err.append(notice(x.message === 'الباسورد قصير' ? 'الباسورد لازم 8 حروف على الأقل.' : msg(x), 'error')); go.disabled = false; }
    } }, u, mode === 'up' ? d : null, p, go, err);
    const gbtn = h('button', { class: 'btn wide big', type: 'button', hidden: true, style: 'margin-top:8px;display:none', onclick: () => C.googleStart() }, [h('span', { 'aria-hidden': 'true', style: 'font-weight:800;margin-inline-end:.5rem;color:#4285f4' }, 'G'), 'كمّل بحساب جوجل']);
    C.googleEnabled().then((ok) => { if (ok) { gbtn.hidden = false; gbtn.style.display = ''; } });
    box.append(form, gbtn, h('p', { class: 'center' }, h('button', { class: 'link-btn', type: 'button', onclick: () => { mode = mode === 'up' ? 'in' : 'up'; draw(); } }, mode === 'up' ? 'عندي حساب. دخول' : 'معنديش حساب. اعمل واحد'),
      mode === 'in' ? [' · ', h('button', { class: 'link-btn', type: 'button', onclick: () => recoverView(root) }, 'نسيت الباسورد')] : null));
  };
  root.append(h('div', { class: 'card k-hero' }, h('div', { class: 'k-hero-ico' }, icon('users')), h('h1', {}, 'أصحابك في كلمة'),
    h('p', { class: 'muted' }, 'اعمل حساب علشان تتابع أصحابك، تشوف نشاطهم، تتحداهم، وتشارك قوايم ونصوص تقروها سوا. التطبيق كله شغال من غير حساب. ده اختياري.'), box,
    h('p', { class: 'muted small' }, 'باستخدامك الحساب انت موافق على ', h('a', { href: './terms.html', target: '_blank', rel: 'noopener' }, 'الشروط'), ' و', h('a', { href: './privacy.html', target: '_blank', rel: 'noopener' }, 'سياسة الخصوصية'), '.'),
    sessionStorage.getItem('kAdd') ? h('p', { class: 'muted small' }, `هتتابع @${sessionStorage.getItem('kAdd')} بعد ما تدخل.`) : null));
  draw();
}
function googleUsernameView(root) {
  const u = h('input', { class: 'input', placeholder: 'اليوزرنيم (إنجليزي صغير وأرقام)', autocapitalize: 'none', maxlength: 20, 'aria-label': 'اليوزرنيم', dir: 'ltr' });
  const d = h('input', { class: 'input', placeholder: 'اسمك اللي يظهر لأصحابك', maxlength: 40, 'aria-label': 'الاسم' });
  const err = h('div', {}); const go = h('button', { class: 'btn primary wide big', type: 'submit' }, 'كمّل');
  root.append(h('div', { class: 'card' }, h('h2', {}, 'اختار اسمك في كلمة'), h('p', { class: 'muted' }, 'دخلت بجوجل. اختار يوزرنيم يعرفك بيه أصحابك. إيميل جوجل بتاعك مش بيظهر لحد.'),
    h('form', { onsubmit: async (e) => { e.preventDefault(); clear(err); go.disabled = true; try { await C.createProfileForSession(u.value, d.value); location.reload(); } catch (x) { err.append(notice(msg(x), 'error')); go.disabled = false; } } }, u, d, go, err),
    h('p', { class: 'center' }, h('button', { class: 'link-btn', type: 'button', onclick: () => { C.signOut(); location.reload(); } }, 'خروج'))));
}
function codeView(root, code) {
  clear(root); root.append(h('div', { class: 'card' }, h('h2', {}, 'حسابك اتعمل 🎉'), h('p', {}, 'ده كود الاسترجاع. لو نسيت الباسورد هو الطريقة الوحيدة ترجع بيها لحسابك. احفظه في مكان آمن. مش هيظهر تاني.'),
    h('div', { class: 'k-code', dir: 'ltr' }, code), h('div', { class: 'row gap wrap' }, h('button', { class: 'btn', onclick: () => copy(code, 'الكود اتنسخ.') }, 'انسخ الكود'), h('button', { class: 'btn primary', onclick: () => location.reload() }, 'حفظته، كمّل'))));
}
function recoverView(root) {
  clear(root); const u = h('input', { class: 'input', placeholder: 'اليوزرنيم', dir: 'ltr', autocapitalize: 'none' }); const c = h('input', { class: 'input', placeholder: 'كود الاسترجاع', dir: 'ltr' }); const p = h('input', { class: 'input', type: 'password', placeholder: 'باسورد جديد (8 حروف)', dir: 'ltr' }); const out = h('div', {});
  root.append(h('div', { class: 'card' }, h('h2', {}, 'استرجاع الحساب'), u, c, p, h('button', { class: 'btn primary wide', onclick: async () => {
    clear(out); try { const ok = await C.recover(u.value.toLowerCase().trim(), c.value, p.value); if (!ok) throw new Error('الكود أو اليوزرنيم غلط'); await C.signIn(u.value, p.value); location.reload(); } catch (e) { out.append(notice(e.message === 'الكود أو اليوزرنيم غلط' ? e.message : msg(e), 'error')); } } }, 'غيّر الباسورد'), out, h('button', { class: 'link-btn', onclick: () => location.reload() }, 'رجوع')));
}

function mainView(root, me, host) {
  let body = h('div', {}); let tab = 'feed';
  const tabs = h('div', { class: 'k-tabs', role: 'tablist' }); const names = { feed: 'النشاط', people: 'الناس', lists: 'قوايم', docs: 'نصوص', chat: 'شات' };
  const draw = () => {
    clear(tabs); for (const k of Object.keys(names)) tabs.append(h('button', { class: 'k-tab', role: 'tab', 'aria-selected': k === tab, onclick: () => { tab = k; draw(); } }, names[k]));
    // A fresh body each draw: a slower tab that finishes late writes into a detached node instead of on top of the new one.
    const fresh = h('div', {}); body.replaceWith(fresh); body = fresh;
    ({ feed: feedTab, people: peopleTab, lists: listsTab, docs: docsTab, chat: chatTab })[tab](body, me, draw);
  };
  const cnt = h('div', { class: 'muted small' }); meCountsEl = cnt; meId = me.id; refreshMeCounts();
  // The action buttons live in their own row: five icons next to the name squeezed the name and the
  // follower counts into a column a few characters wide on a phone.
  const head = h('div', { class: 'card k-me' }, av(me, true), h('div', { class: 'grow k-me-info' }, h('div', { class: 'k-name' }, nm(me)), h('div', { class: 'muted small k-me-user', dir: 'ltr' }, '@' + me.username), cnt),
    h('div', { class: 'k-me-actions' },
      h('button', { class: 'icon-btn', 'aria-label': 'نسخ لينك الدعوة', onclick: () => copy(inviteLink(me.username), 'لينك الدعوة اتنسخ. ابعته لصاحبك.') }, icon('share')),
      ...photoBtn(me),
      h('button', { class: 'icon-btn', 'aria-label': 'تعديل الملف', onclick: () => editProfile(me, host) }, icon('edit')),
      h('button', { class: 'icon-btn', 'aria-label': 'حسابي', onclick: () => accountDialog(me) }, icon('settings')),
      h('button', { class: 'icon-btn', 'aria-label': 'خروج', onclick: async () => { if (await confirmDialog('خروج؟', 'تقدر تدخل تاني في أي وقت.', 'خروج', false)) { C.signOut(); location.reload(); } } }, icon('x'))));
  root.append(head, tabs, body); draw(); syncStats(me);
  const kd = sessionStorage.getItem('kDoc'); if (kd) { sessionStorage.removeItem('kDoc'); location.hash = '#/doc/' + kd; return; }
  const pending = sessionStorage.getItem('kAdd'); if (pending && pending !== me.username) { sessionStorage.removeItem('kAdd'); addByName(pending, () => { tab = 'people'; draw(); }); } else sessionStorage.removeItem('kAdd');
}
async function editProfile(me, host) {
  const name = await promptDialog('اسمك', 'الاسم اللي يظهر لأصحابك', me.display_name || ''); if (name === null || name === undefined) return;
  const bio = await promptDialog('نبذة عنك', 'جملة قصيرة (اختياري، 160 حرف)', me.bio || ''); if (bio === null || bio === undefined) return;
  const emoji = await promptDialog('إيموجي', 'إيموجي واحد (بيظهر لو مفيش صورة)', me.avatar || '🙂'); const stats = await confirmDialog('نشاطك', 'تخلي أصحابك يشوفوا نتايجك وعدد كلماتك؟', 'أيوه', false);
  const patch = { display_name: (name || me.username).slice(0, 40), bio: (bio || '').slice(0, 160) || null, avatar: [...(emoji || '🙂')].slice(0, 2).join(''), show_stats: stats };
  if (me.avatar_img && await confirmDialog('الصورة', 'تشيل صورتك؟', 'شيلها', true)) patch.avatar_img = null;
  try { await C.updateProfile(patch); location.reload(); } catch (e) { toast(msg(e), 'error'); }
}
function photoBtn(me) {
  const f = h('input', { type: 'file', accept: 'image/*', hidden: true });
  f.addEventListener('change', async () => { const file = f.files[0]; f.value = ''; if (!file) return; try { await C.updateProfile({ avatar_img: await C.avatarFromFile(file) }); location.reload(); } catch (e) { toast(msg(e), 'error'); } });
  return [h('button', { class: 'icon-btn', 'aria-label': 'صورة الملف', onclick: () => f.click() }, icon('image')), f];
}
async function syncStats(me) { try { if (!me.show_stats) return; const st = await getStats(); const words = (st.learning || 0) + (st.learned || 0); if (me.stat_words !== words || me.stat_streak !== st.streak) await C.updateProfile({ stat_words: words, stat_streak: st.streak }); } catch { /* optional */ } }
async function showProfile(p, redraw) {
  const dlg = h('dialog', { class: 'card', dir: 'rtl', style: 'max-width:380px;width:92%;border:1px solid var(--border);border-radius:16px' });
  document.body.append(dlg); dlg.addEventListener('close', () => dlg.remove());
  dlg.append(spinner('بحمّل…')); dlg.showModal();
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
      act.append(h('a', { class: 'btn primary', href: '#/account', onclick: () => dlg.close() }, [icon('user'), ' إعدادات حسابي']));
    } else {
      act.append(iFollow
        ? h('button', { class: 'btn', onclick: async () => { try { await C.unfollow(p.id); toast('اتلغت المتابعة.', 'success'); dlg.close(); redraw?.(); } catch (e) { toast(msg(e), 'error'); } } }, 'إلغاء المتابعة')
        : h('button', { class: 'btn primary', onclick: async () => { try { const st = await C.follow(p.id); toast(st === 'pending' ? 'اتبعت طلب المتابعة. مستني موافقته.' : 'بقيت بتتابعه.', 'success'); dlg.close(); redraw?.(); } catch (e) { const bl = await C.blockedIds().catch(() => []); if (bl.includes(p.id)) toast('انت حاجز الشخص ده. ارفع الحظر الأول علشان تتابعه.', 'error'); else toast(msg(e), 'error'); } } }, [icon('user'), ' تابع']));
      if (followsMe && !iFollow) act.append(h('button', { class: 'btn', onclick: async () => { try { const st = await C.follow(p.id); toast(st === 'pending' ? 'اتبعت طلب المتابعة. مستني موافقته.' : 'بقيتوا بتتابعوا بعض.', 'success'); dlg.close(); redraw?.(); } catch (e) { const bl = await C.blockedIds().catch(() => []); if (bl.includes(p.id)) toast('انت حاجز الشخص ده. ارفع الحظر الأول علشان تتابعه.', 'error'); else toast(msg(e), 'error'); } } }, 'تابعه بالمثل'));
      act.append(h('button', { class: 'btn', onclick: async () => { const r = await promptDialog('بلاغ', 'ليه بتبلغ عن @' + f.username + '؟'); if (r) { await C.report(f.username, r).then(() => toast('اتبعت البلاغ. شكرا.', 'success')).catch((e) => toast(msg(e), 'error')); } } }, 'بلاغ'));
      if (f.avatar_img && !C.isImageHiddenFor('avatar', p.id)) act.append(h('button', { class: 'btn', onclick: () => reportImageFlow('avatar', p.id, 0, () => { dlg.close(); redraw?.(); }) }, 'بلّغ عن الصورة'));
      act.append(h('button', { class: 'btn danger-outline', onclick: async () => { if (await confirmDialog('حظر', 'تحظر @' + f.username + '؟ مش هيقدر يتابعك ولا تبعتلك رسايل.', 'حظر', true)) { await C.block(p.id); toast('اتحظر.', 'success'); await refreshMeCounts(); dlg.close(); redraw?.(); } } }, 'حظر'));
    }
    dlg.append(
      h('div', { style: 'text-align:center' }, av(f, true), h('div', { class: 'k-name' }, nm(f)),
        h('div', { class: 'muted small', dir: 'ltr' }, '@' + f.username), f.bio ? h('p', {}, f.bio) : null,
        (isMe ? h('p', { class: 'muted small' }, followTxt(fl.length, fo.length)) : (c ? h('p', { class: 'muted small' }, followTxt(c.followers, c.following)) : null)),
        f.show_stats ? h('p', {}, `📚 ${arNum(f.stat_words || 0)} كلمة · 🔥 ${arNum(f.stat_streak || 0)} يوم متتالي`) : null),
      act,
      h('div', { class: 'row gap wrap', style: 'justify-content:center' },
        h('button', { class: 'btn small', onclick: () => { dlg.close(); location.hash = '#/friends'; toast('القوايم المنشورة في تاب «قوايم».', 'info'); } }, [icon('star'), ' قوايمه المنشورة']),
        h('button', { class: 'btn small', onclick: () => dlg.close() }, 'قفل')));
  } catch (e) { clear(dlg); dlg.append(notice(msg(e), 'error'), h('button', { class: 'btn', onclick: () => dlg.close() }, 'قفل')); }
}
const IMG_REASONS = ['صورة جنسية أو مش لايقة', 'عنف أو دم', 'إساءة أو كراهية', 'بتنتحل شخصية حد', 'سبب تاني'];
async function reportImageFlow(kind, uid, mid, after) {
  const r = await choiceDialog('بلّغ عن الصورة', 'الصورة هتتخبى عندك على طول، والبلاغ بيتبعت للمراجعة. لو 3 ناس بلّغوا عنها بتتخبى عند الكل.', IMG_REASONS);
  if (!r) return;
  try { await C.reportImage(kind, uid, mid, r); toast('اتبعت البلاغ والصورة اتخبّت عندك. شكرا.', 'success'); after?.(); } catch (e) { toast(msg(e), 'error'); }
}
async function addByName(u, done) {
  let p = null;
  try { p = await C.findUser(u); if (!p) { toast('مفيش حد بالاسم ده.', 'error'); return; }
    if (!(await confirmDialog('متابعة', `تتابع ${p.display_name || p.username} (@${p.username})؟`, 'تابع', false))) return;
    const st = await C.follow(p.id); toast(st === 'pending' ? 'اتبعت طلب المتابعة. مستني موافقته.' : 'بقيت بتتابعه.', 'success'); done?.(); } catch (e) { const bl = await C.blockedIds().catch(() => []); if (bl.includes(p.id)) toast('انت حاجز الشخص ده. ارفع الحظر الأول علشان تتابعه.', 'error'); else toast(e.status === 409 ? 'انت بتتابعه أصلا.' : msg(e), 'error'); }
}

async function feedTab(box, me) {
  box.append(spinner('بحمّل النشاط…'));
  let ev, fr; try { [ev, fr] = await Promise.all([C.feed(), C.following()]); } catch (e) { clear(box); box.append(notice(msg(e), 'error')); return; }
  clear(box); postWeekly(me);
  // Drop repeated events for the same action (same user, kind and payload within a minute).
  const seen = new Set();
  ev = ev.filter((e) => {
    const key = [e.user_id, e.kind, JSON.stringify(e.payload || {}), Math.floor(new Date(e.created_at).getTime() / 60000)].join('|');
    if (seen.has(key)) return false;
    seen.add(key); return true;
  });
  const week = Date.now() - 7 * 864e5; const best = new Map();
  for (const e of ev) if (e.kind === 'challenge' && new Date(e.created_at) >= week) { const k = e.user_id; const s = e.payload?.score || 0; if (!best.has(k) || s > best.get(k).s) best.set(k, { s, p: e.profile }); }
  if (best.size > 1) box.append(h('div', { class: 'card' }, h('h3', {}, '🏆 ترتيب التحدي الأسبوع ده'), [...best.values()].sort((a, b) => b.s - a.s).slice(0, 5).map((x, i) => h('div', { class: 'k-row' }, h('span', { class: 'k-rank' }, arNum(i + 1)), av(x.p), h('span', { class: 'grow' }, nm(x.p)), h('strong', {}, arNum(x.s) + '/٥')))));
  if (!fr.length && !ev.length) { box.append(h('div', { class: 'card empty' }, h('h3', {}, 'لسه مفيش نشاط'), h('p', { class: 'muted' }, 'تابع أصحابك علشان تشوف نشاطهم هنا. ابعتلهم لينك الدعوة بتاعك.'), h('button', { class: 'btn primary', onclick: () => copy(inviteLink(me.username), 'لينك الدعوة اتنسخ.') }, [icon('share'), 'انسخ لينك الدعوة']))); return; }
  for (const e of ev) {
    const t = e.kind === 'challenge' ? `جاب ${arNum(e.payload.score)}/${arNum(e.payload.total || 5)} في تحدي الكلمات (${arNum(e.payload.sec)} ثانية)` : e.kind === 'learned' ? `اتعلم ${arWords(e.payload.n)} الأسبوع ده` : e.kind === 'list' ? `شارك قايمة «${String(e.payload.name || '').slice(0, 60)}» (${arWords(e.payload.n)})` : 'نشاط جديد';
    const mine = (e.cheers || []).some((c) => c.user_id === me.id); let n = (e.cheers || []).length; let on = mine; const cnt = h('span', {}, n || '');
    const btn = h('button', { class: 'k-cheer', 'aria-pressed': on, 'aria-label': 'إعجاب', onclick: async () => { try { on ? await C.uncheer(e.id) : await C.cheer(e.id); on = !on; n += on ? 1 : -1; btn.setAttribute('aria-pressed', on); cnt.textContent = n || ''; } catch (x) { toast(msg(x), 'error'); } } }, icon('heart'), cnt);
    box.append(h('div', { class: 'card k-ev' }, av(e.profile, false, e.user_id), h('div', { class: 'grow' }, h('div', {}, h('strong', {}, e.user_id === me.id ? 'انت' : nm(e.profile)), ' ', t), h('div', { class: 'muted small' }, ago(e.created_at))), btn));
  }
}
async function postWeekly(me) {
  try { const last = await kvGet('kWeeklyPost'); if (last && Date.now() - last < 864e5) return; const wk = Date.now() - 7 * 864e5; const n = (await getAllStates()).filter((s) => s.status === 'learned' && s.learnedAt >= wk).length; if (n > 0 && (await C.postEvent('learned', { n }))) await kvSet('kWeeklyPost', Date.now()); } catch { /* ignore */ }
}
async function peopleTab(box, me, redraw) {
  const input = h('input', { class: 'input', placeholder: 'يوزرنيم صاحبك بالظبط', dir: 'ltr', autocapitalize: 'none', 'aria-label': 'يوزرنيم صاحبك' });
  box.append(h('form', { class: 'row gap bar', onsubmit: (e) => { e.preventDefault(); const u = input.value.trim().toLowerCase().replace(/^@/, ''); if (u) addByName(u, redraw); } }, input, h('button', { class: 'btn primary', type: 'submit' }, 'تابع')),
    h('p', { class: 'muted small' }, 'مفيش بحث عن غرباء. تلاقي صاحبك بيوزرنيمه أو بلينك الدعوة.'));
  const list = h('div', {}, spinner('بحمّل…')); box.append(list);
  try {
    const [fo, fl, pin, pout] = await Promise.all([C.following(), C.followers(), C.pendingIn(), C.pendingOut()]); clear(list); const mineIds = new Set(fo.map((x) => x.followee)); const poutIds = new Set(pout.map((x) => x.followee)); const cm = await C.followCounts([...new Set([...fo.map((x) => x.followee), ...fl.map((x) => x.follower)])]).catch(() => ({}));
    if (pin.length) list.append(h('h3', {}, `طلبات متابعة (${arNum(pin.length)})`), pin.map((x) => h('div', { class: 'card k-row' }, av(x.profile), h('div', { class: 'grow', style: 'cursor:pointer', onclick: () => showProfile(x.profile, redraw) }, h('div', { class: 'person-name' }, nm(x.profile)), h('div', { class: 'muted small', dir: 'ltr' }, '@' + x.profile.username)),
      h('button', { class: 'btn primary', onclick: async () => { try { await C.respondFollow(x.follower, true); await refreshMeCounts(); redraw(); } catch (e) { toast(msg(e), 'error'); } } }, 'قبول'), h('button', { class: 'btn', onclick: async () => { try { await C.respondFollow(x.follower, false); await refreshMeCounts(); redraw(); } catch (e) { toast(msg(e), 'error'); } } }, 'رفض'))));
    if (pout.length) list.append(h('h3', {}, `بانتظار موافقتهم (${arNum(pout.length)})`), pout.map((x) => h('div', { class: 'card k-row' }, av(x.profile), h('div', { class: 'grow' }, h('div', {}, nm(x.profile)), h('div', { class: 'muted small', dir: 'ltr' }, '@' + x.profile.username)), h('button', { class: 'btn', onclick: async () => { await C.unfollow(x.followee); redraw(); } }, 'إلغاء الطلب'))));
    const bl = await C.blockedList().catch(() => []);
    if (bl.length) {
      const remembered = (await kvGet('blockedNames')) || {};
      list.append(h('h3', {}, `محظورين (${arNum(bl.length)})`), bl.map((x) => {
        const pr = x.profile || remembered[x.blocked] || null;
        return h('div', { class: 'card k-row' }, av(pr), h('div', { class: 'grow' }, h('div', { class: 'person-name' }, nm(pr)), h('div', { class: 'muted small', dir: 'ltr' }, pr?.username ? '@' + pr.username : '')),
          h('button', { class: 'btn', onclick: async () => { try { await C.unblock(x.blocked); toast('اتشال الحظر.', 'success'); await refreshMeCounts(); redraw(); } catch (e) { toast(msg(e), 'error'); } } }, 'إلغاء الحظر'));
      }));
    }
    list.append(h('h3', {}, `بتتابعهم (${arNum(fo.length)})`), fo.length ? fo.map((x) => personRow(x.profile, redraw, true, false, cm[x.followee])) : h('p', { class: 'muted' }, 'لسه مش بتتابع حد.'),
      h('h3', {}, `بيتابعوك (${arNum(fl.length)})`), fl.length ? fl.map((x) => personRow(x.profile, redraw, mineIds.has(x.follower), false, cm[x.follower], poutIds.has(x.follower))) : h('p', { class: 'muted' }, 'لسه محدش.'));
  } catch (e) { clear(list); list.append(notice(msg(e), 'error')); }
}
function personRow(p, redraw, isFollowing, alreadyFollow, c, pendingOut = false) {
  const followBtn = h('button', { class: 'btn primary', onclick: async () => { try { const st = await C.follow(p.id); toast(st === 'pending' ? 'اتبعت طلب المتابعة. مستني موافقته.' : 'بقيت بتتابعه.', 'success'); await refreshMeCounts(); redraw(); } catch (e) { const bl = await C.blockedIds().catch(() => []); if (bl.includes(p.id)) toast('انت حاجز الشخص ده. ارفع الحظر الأول علشان تتابعه.', 'error'); else toast(msg(e), 'error'); } } }, 'تابعه');
  const act = isFollowing ? h('button', { class: 'btn', onclick: async () => { await C.unfollow(p.id); await refreshMeCounts(); redraw(); } }, 'إلغاء المتابعة')
    : (pendingOut ? h('button', { class: 'btn', onclick: async () => { try { await C.unfollow(p.id); toast('اتلغى الطلب.', 'success'); await refreshMeCounts(); redraw(); } catch (e) { toast(msg(e), 'error'); } } }, 'إلغاء الطلب')
      : (alreadyFollow ? h('span', { class: 'badge' }, 'بتتابعه') : followBtn));
  const menu = h('details', { class: 'more-menu' }, h('summary', { class: 'btn', 'aria-label': 'المزيد' }, icon('more')), h('div', { class: 'menu' },
    h('button', { type: 'button', onclick: async () => { const r = await promptDialog('بلاغ', 'ليه بتبلغ عن @' + p.username + '؟'); if (r) { await C.report(p.username, r).then(() => toast('اتبعت البلاغ. شكرا.', 'success')).catch((e) => toast(msg(e), 'error')); } } }, 'بلاغ'),
    h('button', { type: 'button', class: 'danger', onclick: async () => { if (await confirmDialog('حظر', `تحظر @${p.username}؟ مش هيقدر يتابعك.`, 'حظر', true)) { await C.block(p.id); await rememberBlocked(p); await refreshMeCounts(); redraw(); } } }, 'حظر')));
  return h('div', { class: 'card k-row k-person' }, h('span', { style: 'cursor:pointer', onclick: () => showProfile(p, redraw) }, av(p)),
    h('div', { class: 'grow', style: 'cursor:pointer', onclick: () => showProfile(p, redraw) }, h('div', { class: 'person-name' }, nm(p)), h('div', { class: 'muted small', dir: 'ltr' }, '@' + p.username), c ? h('div', { class: 'muted small' }, followTxt(c.followers, c.following)) : null),
    h('button', { class: 'icon-btn', 'aria-label': 'الملف الشخصي', onclick: () => showProfile(p, redraw) }, icon('user')), act, menu);
}
async function listsTab(box, me) {
  box.append(h('p', { class: 'muted small' }, 'علشان تشارك قايمة: من «قوايمي»، قايمة، ⋯، «انشر لأصحابك».'), h('a', { class: 'btn', href: '#/lists' }, 'قوايمي'));
  const list = h('div', {}, spinner('بحمّل…')); box.append(list);
  try {
    const rows = await C.friendLists(); clear(list); if (!rows.length) { list.append(h('p', { class: 'muted' }, 'مفيش قوايم منشورة لسه.')); return; }
    for (const r of rows) list.append(h('div', { class: 'card' }, h('div', { class: 'k-row' }, av(r.profile), h('div', { class: 'grow' }, h('strong', {}, r.name), h('div', { class: 'muted small' }, `${r.owner === me.id ? 'انت' : nm(r.profile)} · ${r.terms.length} كلمة`))),
      h('p', { class: 'muted small', dir: 'ltr' }, r.terms.slice(0, 12).join(', ') + (r.terms.length > 12 ? '…' : '')),
      h('div', { class: 'row gap wrap' }, r.owner === me.id ? h('button', { class: 'btn', onclick: async () => { await C.deleteSharedList(r.id); toast('اتشالت.', 'success'); listsTab(clear(box), me); } }, 'شيل النشر') :
        h('button', { class: 'btn primary', onclick: async (e) => { e.currentTarget.disabled = true; const l = await createList(r.name); await addTermsToList(l.id, r.terms); toast('اتضافت لقوايمك.', 'success'); } }, 'ضيفها لقوايمي'))));
  } catch (e) { clear(list); list.append(notice(msg(e), 'error')); }
}
async function docsTab(box, me) {
  box.append(h('p', { class: 'muted small' }, 'افتح «الدوكيومنت»، الصق أو اكتب نص، واضغط «شارك النص». أي حد يفتح اللينك يقرأ نفس النص ويدوس على أي كلمة يترجمها ويحفظها في قايمته.'), h('a', { class: 'btn primary', href: '#/scan' }, [icon('doc'), 'نص جديد']));
  const list = h('div', {}, spinner('بحمّل…')); box.append(list);
  try {
    const rows = await C.myDocs(); clear(list); if (!rows.length) { list.append(h('p', { class: 'muted' }, 'مفيش نصوص مشتركة لسه.')); return; }
    for (const r of rows) list.append(h('div', { class: 'card k-row' }, av(r.profile), h('div', { class: 'grow' }, h('a', { href: '#/doc/' + r.id }, h('strong', {}, r.title)), h('div', { class: 'muted small' }, `${r.owner === me.id ? 'انت' : nm(r.profile)} · ${ago(r.created_at)}`)),
      h('button', { class: 'icon-btn', 'aria-label': 'نسخ اللينك', onclick: () => copy(location.origin + location.pathname + '#/doc/' + r.id, 'لينك النص اتنسخ.') }, icon('share')),
      h('button', { class: 'icon-btn', 'aria-label': 'شيل', onclick: async () => { if (await confirmDialog('شيل النص؟', r.owner === me.id ? 'هيتشال من عند الكل.' : 'هيتشال من عندك بس.', 'شيل', true)) { await (r.owner === me.id ? C.deleteDoc(r.id) : C.leaveDoc(r.id)); docsTab(clear(box), me); } } }, icon('trash'))));
  } catch (e) { clear(list); list.append(notice(msg(e), 'error')); }
}

// Used by Document: share the current text.
export async function shareText(text, redraw) {
  if (!C.signedIn()) { if (await confirmDialog('محتاج حساب', 'علشان تشارك نص لازم تعمل حساب (مجاني). تفتح صفحة الأصحاب؟', 'أيوه', false)) location.hash = '#/friends'; return; }
  const t = String(text || '').trim(); if (t.length < 5) { toast('اكتب أو الصق نص الأول.', 'info'); return; }
  const title = await promptDialog('عنوان النص', 'عنوان قصير', t.replace(/\s+/g, ' ').slice(0, 40)); if (!title) return;
  try { const d = await C.createDoc(title, t); const link = location.origin + location.pathname + '#/doc/' + d.id; const sub = await promptDialog('مشاركة', 'يوزرنيم صاحب تضيفه (أو سيبه فاضي وخد اللينك بس)', '');
    if (sub) { const p = await C.findUser(sub.replace(/^@/, '')); if (p) { await C.shareDocWith(d.id, p.id); toast('اتشارك مع @' + p.username, 'success'); } else toast('مفيش حد بالاسم ده.', 'error'); }
    try { if (navigator.share) { await navigator.share({ title, text: 'اقرأ النص ده معايا في كلمة', url: link }); return; } } catch (e) { if (e && e.name === 'AbortError') return; }
    await copy(link, 'لينك النص اتنسخ. ابعته لأي حد عنده حساب.'); } catch (e) { toast(msg(e), 'error'); }
}
export async function publishListById(id) {
  if (!C.signedIn()) { if (await confirmDialog('محتاج حساب', 'علشان تنشر قايمة لأصحابك لازم تعمل حساب (مجاني). تفتح صفحة الأصحاب؟', 'أيوه', false)) location.hash = '#/friends'; return; }
  const l = (await getLists()).find((x) => x.id === id); if (!l || !l.terms.length) { toast('القايمة فاضية.', 'info'); return; }
  try { await C.publishList(l.name, l.terms); toast('القايمة اتنشرت لأصحابك.', 'success'); } catch (e) { toast(msg(e), 'error'); }
}
export { C };

let chatTimer;
async function chatTab(box, me, redraw) {
  clearInterval(chatTimer);
  kvGet('lastPurge').then((t) => { if (t && Date.now() - t < 864e5) return; kvSet('lastPurge', Date.now()); C.purgeChat().catch(() => {}); C.purgeOwnMedia().catch(() => {}); });
  const list = h('div', {}, spinner('بحمّل…')); box.append(h('p', { class: 'muted small' }, 'الشات بين الأصحاب بس: لازم الاتنين يتابعوا بعض.'), list);
  try {
    const [fo, fl, un] = await Promise.all([C.following(), C.followers(), C.unreadCounts().catch(() => ({}))]);
    const flIds = new Set(fl.map((x) => x.follower)); const mutual = fo.filter((x) => flIds.has(x.followee)).map((x) => x.profile);
    clear(list);
    if (!mutual.length) { list.append(h('p', { class: 'muted' }, 'لسه مفيش أصحاب متبادلين. لما صاحبك يتابعك وانت تتابعه، الشات يفتح.')); return; }
    for (const p of mutual) list.append(h('button', { class: 'card k-row', style: 'width:100%;text-align:inherit;cursor:pointer', onclick: () => openChat(box, me, p, redraw) }, av(p), h('div', { class: 'grow' }, h('div', {}, nm(p)), h('div', { class: 'muted small', dir: 'ltr' }, '@' + p.username)), un[p.id] ? h('span', { class: 'badge' }, String(un[p.id])) : null));
  } catch (e) { clear(list); list.append(notice(msg(e), 'error')); }
}
function openChat(box, me, p, redraw) {
  clear(box); try { window.scrollTo(0, 0); } catch { /* ignore */ } let last = 0; const log = h('div', { class: 'k-chat', role: 'log' }); const input = h('input', { class: 'input grow', placeholder: 'اكتب رسالة…', maxlength: 1000, 'aria-label': 'رسالة' });
  const back = h('button', { class: 'btn', onclick: () => { clearInterval(chatTimer); redraw(); } }, 'رجوع');
  const seen = new Set(); let pulling = false;
  const add = (m) => { if (seen.has(m.id)) return; seen.add(m.id); last = Math.max(last, m.id); const bub = h('div', { class: 'k-msg' + (m.sender === me.id ? ' me' : ''), dir: 'auto' }, m.body || '');
    if (!m.media_path) attachWordTools(bub);
    if (m.media_path && m.media_kind === 'image' && C.isImageHiddenFor('chat', m.sender, m.id)) { bub.append(h('em', { class: 'muted small' }, 'صورة مخفية (اتبلّغ عنها)')); log.append(bub); return; }
    if (m.media_path) { bub.append(h('span', { class: 'muted small' }, '…')); C.mediaUrl(m.media_path).then((u) => { clear(bub); bub.append(m.media_kind === 'image' ? h('img', { src: u, alt: 'صورة', loading: 'lazy', style: 'max-width:100%;max-height:min(320px,40vh);width:auto;height:auto;object-fit:contain;border-radius:10px;display:block' }) : h('audio', { src: u, controls: true, style: 'max-width:100%' })); if (m.media_kind === 'image' && m.sender !== me.id) bub.append(h('button', { type: 'button', class: 'btn small', style: 'margin-top:6px', onclick: () => reportImageFlow('chat', m.sender, m.id, () => { clear(bub); bub.append(h('em', { class: 'muted small' }, 'صورة مخفية (اتبلّغ عنها)')); }) }, 'بلّغ عن الصورة')); log.scrollTop = log.scrollHeight; }).catch(() => { clear(bub); bub.append('تعذر تحميل الملف'); }); }
    log.append(bub); log.scrollTop = log.scrollHeight; };
  // One pull at a time: the send handler and the 4s timer could both fetch the same new row and show it twice.
  const pull = async () => { if (pulling) return; pulling = true; try { const ms = await C.chatHistory(p.id, last); const atEnd = log.scrollHeight - log.scrollTop - log.clientHeight < 60; const first = last === 0; ms.forEach(add); if (ms.length) { if (first || atEnd || last === ms[ms.length - 1].id) log.scrollTop = log.scrollHeight; if (ms.some((m) => m.sender !== me.id)) C.markRead(p.id).catch(() => {}); } } catch (e) { if (!log.querySelector('.notice')) log.append(notice('الشات مقفول. لازم الاتنين يتابعوا بعض.', 'warn')); clearInterval(chatTimer); } finally { pulling = false; } };
  const send = async (e) => { e.preventDefault(); const t = input.value.trim(); if (!t) return; input.value = ''; try { await C.sendChat(p.id, t); await pull(); } catch (err) { input.value = t; toast('معرفتش أبعت. الشات ممكن يكون اتقفل.', 'error'); } };
  const pic = h('input', { type: 'file', accept: 'image/*', hidden: true }); pic.addEventListener('change', async () => { const f = pic.files[0]; pic.value = ''; if (!f) return; try { toast('برفع الصورة…', 'info', 1500); await C.sendMedia(p.id, await C.shrinkImage(f), 'image', 'jpg'); await pull(); } catch { toast('معرفتش أبعت الصورة.', 'error'); } });
  let rec = null, chunks = [];
  const mic = h('button', { class: 'btn', type: 'button', 'aria-label': 'تسجيل صوت' }, icon('mic') || '🎤');
  mic.addEventListener('click', async () => {
    if (rec) { rec.stop(); return; }
    try { const st = await navigator.mediaDevices.getUserMedia({ audio: true }); rec = new MediaRecorder(st); chunks = []; rec.ondataavailable = (e) => chunks.push(e.data); mic.classList.add('primary'); toast('بسجل… اضغط تاني للإرسال', 'info', 2000);
      rec.onstop = async () => { st.getTracks().forEach((t) => t.stop()); mic.classList.remove('primary'); const type = rec.mimeType || 'audio/webm'; rec = null; const blob = new Blob(chunks, { type }); if (blob.size > 3.5e6) { toast('التسجيل كبير. خليه أقصر.', 'error'); return; } try { await C.sendMedia(p.id, blob, 'audio', type.includes('mp4') ? 'm4a' : type.includes('ogg') ? 'ogg' : 'webm'); await pull(); } catch { toast('معرفتش أبعت التسجيل.', 'error'); } };
    } catch { toast('لازم تسمح للميكروفون.', 'error'); }
  });
  const picBtn = h('button', { class: 'btn', type: 'button', 'aria-label': 'صورة', onclick: () => pic.click() }, icon('image'));
  // The chat owns the screen: the tab chips above it would sit on top of its header, so they hide while it is open.
  document.body.classList.add('k-chat-open');
  box.append(h('div', { class: 'k-chatpage' }, h('div', { class: 'card k-row' }, back, av(p), h('div', { class: 'k-name grow' }, nm(p))), log, h('form', { class: 'row gap k-send', onsubmit: send }, picBtn, mic, pic, input, h('button', { class: 'btn primary', type: 'submit' }, 'ابعت'))));
  pull(); chatTimer = setInterval(() => { if (!document.body.contains(log)) { clearInterval(chatTimer); return; } pull(); }, 4000);
}

async function accountDialog(me) {
  const pushOn = P.pushSupported() ? await P.pushEnabled() : null;
  const dlg = h('dialog', { class: 'card', dir: 'rtl', style: 'max-width:380px;width:92%;border:1px solid var(--border);border-radius:16px' }); document.body.append(dlg); dlg.addEventListener('close', () => dlg.remove());
  const out = h('div', {});
  // Close the sheet before opening any sub-dialog, so nothing stacks or hides behind it.
  const row = (label, help, fn, cls = 'btn') => h('div', { style: 'margin:.7rem 0' }, h('button', { class: cls, type: 'button', style: 'width:100%', onclick: async () => { try { dlg.close(); } catch { /* already closed */ } await fn(); } }, label), help ? h('p', { class: 'muted small' }, help) : null);
  dlg.append(h('h2', {}, 'حسابي'),
    row('كود استرجاع جديد', 'لو ضاع منك الكود القديم. الكود القديم بيبطل. ده الطريق الوحيد لاسترجاع الحساب لو نسيت الباسورد.', async () => { if (!(await confirmDialog('كود جديد', 'الكود القديم هيبطل. تكمّل؟', 'كمّل', false))) return; try { const code = await C.newRecoveryCode(); clear(out); out.append(h('div', { class: 'k-code', dir: 'ltr' }, code), h('button', { class: 'btn', onclick: () => copy(code, 'الكود اتنسخ.') }, 'انسخ'), h('p', { class: 'muted small' }, 'احفظه دلوقتي، مش هيظهر تاني.')); } catch (e) { toast(msg(e), 'error'); } }),
    row(me.is_private === false ? 'حسابي عام (أي حد يتابعني على طول). اضغط يبقى خاص' : 'حسابي خاص (بوافق على كل متابع). اضغط يبقى عام', 'في الخاص: اللي يتابعك بيستنى موافقتك، ومحدش بيشوف بروفايلك ونشاطك قبلها. لو بقى عام، كل الطلبات المعلقة بتتقبل.', async () => { const to = me.is_private === false; if (!to && !(await confirmDialog('حساب عام', 'أي حد يعرف يوزرنيمك هيتابعك ويشوف نشاطك. وكل الطلبات المعلقة هتتقبل. تكمّل؟', 'كمّل', true))) return; try { await C.setPrivate(to); toast(to ? 'حسابك بقى خاص.' : 'حسابك بقى عام.', 'success'); setTimeout(() => location.reload(), 600); } catch (e) { toast(msg(e), 'error'); } }),
    row(pushOn === null ? 'الإشعارات مش مدعومة في المتصفح ده' : pushOn ? 'الإشعارات شغالة 🔔. اضغط توقفها' : 'الإشعارات مقفولة 🔕. اضغط تشغّلها', 'توصلك رسالة لما صاحبك يبعتلك في الشات أو يطلب متابعتك، وكلمة اليوم كل يوم الساعة 6 مساء. بتشتغل والتطبيق مقفول.', async () => { if (pushOn === null) return; try { if (pushOn) { await P.disablePush(); toast('الإشعارات اتقفلت.', 'success'); } else { await P.enablePush(); toast('الإشعارات اتشغلت.', 'success'); } setTimeout(() => location.reload(), 600); } catch (e) { toast(e.message === 'denied' ? 'المتصفح رفض إذن الإشعارات. فعّله من إعدادات المتصفح.' : e.message === 'no_push' ? 'المتصفح ده مش بيدعم إشعارات.' : msg(e), 'error'); } }),
    pushOn ? row('ابعتلي إشعار تجربة 🔔', 'هيوصلك إشعار تجريبي على الجهاز ده خلال ثواني لو الإشعارات شغالة صح.', async () => { try { await C.testPush(); toast('اتبعت. لو موصلش خلال دقيقة، قفل وشغّل الإشعارات تاني.', 'info', 4000); } catch (e) { toast(msg(e), 'error'); } }) : null,
    row('تغيير الباسورد', '8 حروف على الأقل.', async () => { const pw = await promptDialog('باسورد جديد', '8 حروف على الأقل', ''); if (!pw) return; try { await C.changePassword(pw); toast('الباسورد اتغير.', 'success'); } catch (e) { toast(msg(e), 'error'); } }),
    row('مسح حسابي وبياناتي', 'بيمسح حسابك ومتابعاتك ونشاطك ورسايلك ونصوصك المشتركة من السيرفر نهائيا. كلماتك على جهازك مش بتتمسح.', async () => { const t = await promptDialog('تأكيد المسح', 'اكتب يوزرنيمك (' + me.username + ') للتأكيد', ''); if (t !== me.username) { if (t) toast('اليوزرنيم مش مطابق.', 'error'); return; } try { await C.deleteAccount(); location.reload(); } catch (e) { toast(msg(e), 'error'); } }, 'btn danger-outline'),
    row('خروج من الحساب', 'كلماتك على الجهاز هتفضل زي ما هي. تقدر تدخل تاني في أي وقت.', async () => { if (!(await confirmDialog('خروج؟', 'هتخرج من حسابك على الجهاز ده. كلماتك محفوظة.', 'خروج', false))) return; C.signOut(); location.reload(); }, 'btn'),
    out, h('button', { class: 'btn', style: 'width:100%;margin-top:.5rem', onclick: () => dlg.close() }, 'قفل'));
  dlg.showModal();
}

// Standalone #/account page: a real door to the account controls that used to be buried in Friends.
export async function renderAccount(host) {
  host.append(h('h1', { dir: 'rtl' }, [icon('user'), ' حسابي']));
  const box = h('div', { dir: 'rtl' });
  host.append(box);
  if (!C.signedIn()) { box.append(notice('محتاج حساب الأول.'), h('a', { class: 'btn primary', href: '#/friends' }, 'افتح حساب')); return; }
  let me = null;
  try { me = await C.myProfile(); } catch (e) { box.append(notice(msg(e), 'error')); return; }
  if (!me) { box.append(notice('مفيش بيانات حساب متاحة.'), h('a', { class: 'btn primary', href: '#/friends' }, 'صفحة الأصحاب')); return; }
  box.append(
    h('div', { class: 'card' },
      h('p', {}, 'كل حاجة عن حسابك: كود الاسترجاع، الخصوصية، الإشعارات، الباسورد، ومسح الحساب.'),
      h('button', { class: 'btn primary wide', type: 'button', onclick: async () => { try { await accountDialog(me); } catch (e) { toast('مش قادر أفتح إعدادات الحساب: ' + (e.message || ''), 'error'); } } }, [icon('settings'), ' افتح إعدادات الحساب'])),
    h('div', { class: 'row gap wrap', style: 'margin-top:.6rem' }, h('a', { class: 'btn', href: '#/settings' }, 'إعدادات التطبيق'),
      h('button', { class: 'btn', type: 'button', onclick: async () => { if (!(await confirmDialog('خروج؟', 'هتخرج من حسابك على الجهاز ده. كلماتك محفوظة.', 'خروج', false))) return; C.signOut(); location.reload(); } }, 'خروج من الحساب')));
}
