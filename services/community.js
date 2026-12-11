// Community backend (Supabase free plan) through plain REST. Optional: the app works fully without an account.
// The key below is the PUBLISHABLE key, which is meant to be public. Row-level security in the database protects the data.
const URL_ = 'https://ihuspujnudlrtiafxbyd.supabase.co';
const KEY = 'sb_publishable_mwgesyWBawvxouUwUVCOqw_ksCQ4iHT';
const SKEY = 'kalima:session';
const DOMAIN = '@users.kalima.app';
export const emailOf = (u) => String(u).toLowerCase() + DOMAIN;
export const validUsername = (u) => /^[a-z0-9_]{3,20}$/.test(u);

export const communityConfig = () => ({ url: URL_, key: KEY });

const load = () => { try { return JSON.parse(localStorage.getItem(SKEY) || 'null'); } catch { return null; } };
const save = (s) => { if (s) localStorage.setItem(SKEY, JSON.stringify(s)); else localStorage.removeItem(SKEY); };
export const session = () => load();
export const signedIn = () => !!load()?.access_token;

async function raw(path, { method = 'GET', body, token, headers = {} } = {}) {
  const res = await fetch(URL_ + path, { method, headers: { apikey: KEY, 'Content-Type': 'application/json', Authorization: 'Bearer ' + (token || KEY), ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text(); let data = null; try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  if (!res.ok) { const e = new Error((data && (data.msg || data.message || data.error_description || data.error)) || ('HTTP ' + res.status)); e.status = res.status; e.code = data && data.code; e.data = data; throw e; }
  return data;
}
const store = (d) => { const s = { access_token: d.access_token, refresh_token: d.refresh_token, expires_at: Date.now() + (d.expires_in || 3600) * 1000, user_id: d.user?.id || load()?.user_id, username: load()?.username || '' }; save(s); return s; };
export async function accessToken() { return token(); }
async function token() {
  let s = load(); if (!s) throw Object.assign(new Error('not signed in'), { status: 401 });
  if (s.expires_at - Date.now() < 60000) { try { s = store(await raw('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: { refresh_token: s.refresh_token } })); } catch (e) { if (e.status === 400 || e.status === 401) save(null); throw e; } }
  return s.access_token;
}
export async function rest(method, path, body, prefer) { return raw('/rest/v1/' + path, { method, body, token: await token(), headers: prefer ? { Prefer: prefer } : {} }); }
export async function rpc(name, args = {}, anon = false) { return raw('/rest/v1/rpc/' + name, { method: 'POST', body: args, token: anon ? undefined : await token() }); }

const sha = async (t) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)))].map((b) => b.toString(16).padStart(2, '0')).join('');
const newCode = () => { const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; const r = crypto.getRandomValues(new Uint8Array(16)); return [...r].map((x) => A[x % A.length]).join('').replace(/(.{4})/g, '$1-').slice(0, 19); };

export async function signUp(username, password, display) {
  username = String(username).toLowerCase().trim(); if (!validUsername(username)) throw new Error('bad_username');
  const d = await raw('/auth/v1/signup', { method: 'POST', body: { email: emailOf(username), password } });
  if (!d.access_token) throw new Error('no_session');
  save({ access_token: d.access_token, refresh_token: d.refresh_token, expires_at: Date.now() + (d.expires_in || 3600) * 1000, user_id: d.user.id, username });
  // الحساب الجديد بيبدأ خاص افتراضيًا (قرار المستخدم في المرحلة ٨).
  await rest('POST', 'profiles', { id: d.user.id, username, display_name: (display || username).slice(0, 40), is_private: true });
  const code = newCode(); await rpc('save_recovery', { p_hash: await sha(code.replace(/-/g, '')) });
  return code;
}
export async function signIn(username, password) {
  username = String(username).toLowerCase().trim();
  const d = await raw('/auth/v1/token?grant_type=password', { method: 'POST', body: { email: emailOf(username), password } });
  save({ access_token: d.access_token, refresh_token: d.refresh_token, expires_at: Date.now() + (d.expires_in || 3600) * 1000, user_id: d.user.id, username });
}
export const signOut = () => save(null);
// دخول ضيف: حساب مجهول من غير إيميل ولا باسورد (مفعّل في إعدادات المشروع).
// بيستخدمه اللي بيفتح لينك روم من غير حساب، عشان يدخل الغرفة على طول من غير تسجيل.
export async function signInGuest() {
  if (signedIn()) return 'have';
  const d = await raw('/auth/v1/signup', { method: 'POST', body: {} });
  if (!d || !d.access_token) throw new Error('no_session');
  const s = store(d); s.username = ''; s.guest = true; save(s);
  return 'guest';
}
export const isGuest = () => { const s = load(); return !!(s && s.guest); };

export async function recover(username, code, newpw) { return rpc('recover_account', { uname: username, p_hash: await sha(String(code).toUpperCase().replace(/[^A-Z0-9]/g, '')), newpw }, true); }

const PROF = 'username,display_name,avatar,avatar_img';
export async function myProfile() { const s = load(); if (!s) return null; const r = await rest('GET', `profiles?id=eq.${s.user_id}&select=id,username,display_name,avatar,avatar_img,bio,show_stats,stat_words,stat_streak,is_private`); return r[0] || null; }
export const updateProfile = (patch) => rest('PATCH', `profiles?id=eq.${load().user_id}`, patch);
export async function findUser(u) { const r = await rpc('find_user', { uname: String(u).toLowerCase().trim() }); return r[0] || null; }
export const follow = async (id) => {
  const me = load().user_id;
  try {
    const r = await rest('POST', 'follows', { follower: me, followee: id }, 'return=representation');
    return r && r[0] ? r[0].status : 'accepted';
  } catch (e) {
    // Already asked (or already following): keep the existing row instead of showing a raw DB error.
    if (e.status === 409 || e.code === '23505') {
      const r = await rest('GET', `follows?follower=eq.${me}&followee=eq.${id}&select=status`);
      return r && r[0] ? r[0].status : 'pending';
    }
    throw e;
  }
};
export const respondFollow = (id, accept) => rpc('respond_follow', { p_follower: id, p_accept: !!accept });
export const setPrivate = (on) => rpc('set_private', { p_on: !!on });
export const pendingIn = async () => (await rpc('my_pending')).filter((x) => x.direction === 'in').map((x) => ({ follower: x.id, profile: x }));
export const pendingOut = async () => (await rpc('my_pending')).filter((x) => x.direction === 'out').map((x) => ({ followee: x.id, profile: x }));
export const unfollow = (id) => rest('DELETE', `follows?follower=eq.${load().user_id}&followee=eq.${id}`);
export const blockedIds = async () => { const me = load().user_id; const rows = await rest('GET', `blocks?blocker=eq.${me}&select=blocked`).catch(() => []); return (rows || []).map((r) => r.blocked).filter(Boolean); };
export const following = async () => {
  const [rows, bl] = await Promise.all([rest('GET', `follows?follower=eq.${load().user_id}&status=eq.accepted&select=followee,profile:profiles!follows_followee_fkey(id,${PROF})`), blockedIds()]);
  return (rows || []).filter((r) => !bl.includes(r.followee));
};
export const followers = async () => {
  const [rows, bl] = await Promise.all([rest('GET', `follows?followee=eq.${load().user_id}&status=eq.accepted&select=follower,profile:profiles!follows_follower_fkey(id,${PROF})`), blockedIds()]);
  return (rows || []).filter((r) => !bl.includes(r.follower));
};
// Blocking hides the person (feed, both lists) without deleting the follow rows. Deleting them made
// blocking impossible to undo: unblocking left the person gone from both lists and left the profile
// counters disagreeing with the lists.
export const block = async (id) => { await rest('POST', 'blocks', { blocker: load().user_id, blocked: id }, 'return=minimal').catch(() => {}); };
export const report = (username, reason) => rest('POST', 'reports', { reporter: load().user_id, target_username: username, reason: String(reason).slice(0, 500) }, 'return=minimal');

// نسخة خفيفة من بيانات البروفايل للفيد: من غير صورة الأفاتار المخزّنة، عشان الفيد ما يسحبش نت كتير.
const PROF_LIGHT = 'username,display_name,avatar,is_private,show_stats';

// صفحة واحدة من الفيد. before = وقت آخر عنصر ظاهر، فبنكمل من بعده (تحميل تدريجي).
export const feedPage = async ({ before = null, limit = 20 } = {}) => {
  const cur = before ? '&created_at=lt.' + encodeURIComponent(before) : '';
  const [rows, bl] = await Promise.all([
    rest('GET', `events?select=id,kind,payload,created_at,user_id,profile:profiles!events_user_id_fkey(${PROF_LIGHT}),cheers(user_id)&order=created_at.desc&limit=${limit}${cur}`),
    blockedIds(),
  ]);
  // حساب خاص: نشاطه ما بيظهرش في الفيد خالص. الاستثناء الوحيد: قايمة هو شاركها بنفسه (payload.shared).
  const sharedList = (e) => e && e.kind === 'list' && e.payload && e.payload.shared === true;
  // نفس منطق postEvent: قفل «نشاطك» بيمنع الظهور (القديم والجديد)، والحساب الخاص كمان — والاستثناء الوحيد القايمة اللي هو شاركها.
  const hidden = (e) => !!(e.profile && (e.profile.show_stats === false || e.profile.is_private)) && !sharedList(e);
  return (rows || []).filter((e) => !bl.includes(e.user_id) && !hidden(e));
};
export const feed = async () => feedPage({ limit: 40 });
export async function postEvent(kind, payload) {
  if (!signedIn()) return false;
  // إعداد «نشاطك» بيحكم كل أنواع الأحداث — القوايم زي الكلمات والجلسات، مفيش نوع مستثنى.
  try { const me = (await rest('GET', `profiles?id=eq.${load().user_id}&select=show_stats`))[0]; if (!me || !me.show_stats) return false; await rest('POST', 'events', { user_id: load().user_id, kind, payload }, 'return=minimal'); return true; } catch { return false; }
}
export const cheer = async (id) => {
  const me = load().user_id;
  const have = await rest('GET', `cheers?select=event_id&event_id=eq.${id}&user_id=eq.${me}&limit=1`).catch(() => []);
  if (have && have.length) return;
  await rest('POST', 'cheers', { event_id: id, user_id: me }, 'return=minimal').catch((e) => { if (e.status !== 409 && e.code !== '23505') throw e; });
};
export const uncheer = (id) => rest('DELETE', `cheers?event_id=eq.${id}&user_id=eq.${load().user_id}`);

// نشر قايمة بنفس الاسم بيحدّث نفس الصف (بوليسي sl_owner_update على shared_lists بتسمح للمالك بس).
// لو التحديث رجع صفر صفوف (حاجة في القاعدة اتغيرت) بننشر صف جديد بدل ما كلام المستخدم يضيع.
export async function publishList(name, terms) {
  const me = load().user_id; const nm = String(name).slice(0, 60); const list = terms.slice(0, 300);
  const rows = await rest('GET', `shared_lists?select=id&owner=eq.${me}&name=eq.${encodeURIComponent(nm)}&order=created_at.desc&limit=1`).catch(() => []);
  if (rows && rows[0]) {
    const upd = await rest('PATCH', `shared_lists?id=eq.${rows[0].id}`, { terms: list }, 'return=representation');
    if (upd && upd.length) return upd[0];
  }
  const r = await rest('POST', 'shared_lists', { owner: me, name: nm, terms: list }, 'return=representation');
  await postEvent('list', { name: nm, n: list.length });
  return r[0];
}
export const friendLists = () => rest('GET', `shared_lists?select=id,name,terms,created_at,owner,profile:profiles!shared_lists_owner_fkey(${PROF})&order=created_at.desc&limit=60`);
export const deleteSharedList = (id) => rest('DELETE', `shared_lists?id=eq.${id}`);

// نفس القاعدة للنصوص: مشاركة نص بنفس العنوان بتحدّث نفس المستند بدل ما تكرر واحد جديد.
// بنستخدم دالة السيرفر الموجودة (update_doc_body) عشان نحافظ على نفس المستند ونفس المشاركين فيه.
export async function createDoc(title, body) {
  const me = load().user_id; const t = String(title).slice(0, 80) || 'نص'; const b = String(body).slice(0, 30000);
  const found = await rest('GET', `docs?select=id&owner=eq.${me}&title=eq.${encodeURIComponent(t)}&limit=1`).catch(() => []);
  if (found && found[0]) { await rpc('update_doc_body', { p_id: found[0].id, p_body: b }); return { ...found[0], title: t, body: b }; }
  const r = await rest('POST', 'docs', { owner: me, title: t, body: b }, 'return=representation'); return r[0];
}
export const openDoc = async (id) => { const r = await rpc('join_doc', { p_id: id }); return r && r.id ? r : null; };
export const setDocEdit = (id, on) => rpc('set_doc_edit', { p_id: id, p_on: !!on });
export const saveDocBody = (id, body) => rpc('update_doc_body', { p_id: id, p_body: String(body).slice(0, 30000) });
export const myId = () => load().user_id;
export const shareDocWith = (docId, userId) => rest('POST', 'doc_members', { doc_id: docId, user_id: userId }, 'return=minimal,resolution=ignore-duplicates').catch((e) => { if (e.status !== 409) throw e; });
export const myDocs = () => rest('GET', `docs?select=id,title,owner,created_at,profile:profiles!docs_owner_fkey(${PROF})&order=created_at.desc&limit=60`);
export const deleteDoc = (id) => rest('DELETE', `docs?id=eq.${id}`);
export const leaveDoc = (id) => rest('DELETE', `doc_members?doc_id=eq.${id}&user_id=eq.${load().user_id}`);

// Chat: server only allows messages between two accounts that follow each other (and neither blocked the other).
export const purgeChat = () => rpc('purge_old_chat');
export const testPush = () => rpc('push_test');
export async function purgeOwnMedia(all = false) {
  const me = load().user_id; const cut = all ? Infinity : Date.now() - 30 * 864e5;
  const H = async () => ({ apikey: KEY, Authorization: 'Bearer ' + await token(), 'Content-Type': 'application/json' });
  const ls = async (prefix) => { const r = await fetch(`${URL_}/storage/v1/object/list/chat`, { method: 'POST', headers: await H(), body: JSON.stringify({ prefix, limit: 1000 }) }); return r.ok ? r.json() : []; };
  const heads = await ls(me + '/');
  for (const d of heads || []) {
    if (!d.name || d.id) continue;
    for (const f of await ls(me + '/' + d.name + '/')) {
      if (f.id && (all || Date.parse(f.created_at) < cut)) await fetch(`${URL_}/storage/v1/object/chat/${me}/${d.name}/${f.name}`, { method: 'DELETE', headers: await H() });
    }
  }
}
export const askList = () => rest('GET', `asks?select=id,user_id,word,body,created_at,answers(count),profile:profiles!asks_user_id_fkey(id,${PROF})&order=created_at.desc&limit=50`).then((r) => r.map((x) => ({ ...x, mine: x.user_id === load().user_id })));
export const askPost = (v) => rest('POST', 'asks', { user_id: load().user_id, word: v.word, body: v.body }, 'return=minimal');
export const askDelete = (id) => rest('DELETE', `asks?id=eq.${id}`);
export const answerList = (id) => rest('GET', `answers?ask_id=eq.${id}&select=id,user_id,body,created_at,profile:profiles!answers_user_id_fkey(id,${PROF})&order=created_at.asc&limit=100`);
export const answerPost = (id, body) => rest('POST', 'answers', { ask_id: id, user_id: load().user_id, body: String(body).slice(0, 800) }, 'return=minimal');
// أسئلتي وردودها: عشان نعرف هل حد رد من غير ما نفتح اللوحة.
export const myAsks = () => rest('GET', `asks?user_id=eq.${load().user_id}&select=id,word,created_at,answers(id,user_id)&order=created_at.desc&limit=20`);
const ASK_SEEN = 'kalima-ask-seen';
const seenMap = () => { try { return JSON.parse(localStorage.getItem(ASK_SEEN) || '{}') || {}; } catch { return {}; } };
const othersCount = (a) => (a.answers || []).filter((x) => x.user_id !== load().user_id).length;
// الردود اللي لسه ماشافهاش: بنقارن عدد ردود الأصحاب بآخر عدد اتشاف.
export async function askUpdates() {
  if (!signedIn()) return [];
  const seen = seenMap(); const out = [];
  for (const a of await myAsks()) { const n = othersCount(a); if (n > (seen[a.id] || 0)) out.push({ id: a.id, word: a.word, n: n - (seen[a.id] || 0) }); }
  return out;
}
// اتفتحت لوحة الأسئلة: كل رد موجود دلوقتي بيتعلّم إنه اتشاف.
export async function markAsksSeen() {
  if (!signedIn()) return;
  try { const seen = seenMap(); for (const a of await myAsks()) seen[a.id] = othersCount(a); localStorage.setItem(ASK_SEEN, JSON.stringify(seen)); } catch { /* offline */ }
}
export const sessionList = () => rpc('session_list');
export const createSession = async (v) => (await rest('POST', 'sessions', { title: v.title, topic: v.topic || null, rules: v.rules || null, starts_at: v.starts_at, minutes: v.minutes || 30, listen_only: !!v.listen_only, is_public: v.is_public !== false, room: 'k' + Math.random().toString(36).slice(2, 12) }, 'return=representation'))[0];
export const updateSession = (id, v) => rest('PATCH', `sessions?id=eq.${id}`, { title: v.title, topic: v.topic || null, rules: v.rules || null, starts_at: v.starts_at, minutes: v.minutes || 30, listen_only: !!v.listen_only, is_public: v.is_public !== false }, 'return=minimal');
export const deleteSession = (id) => rest('DELETE', `sessions?id=eq.${id}`);
export const chatHistory = (otherId, afterId = 0) => { const me = load().user_id; return rest('GET', `messages?select=id,sender,recipient,body,media_path,media_kind,created_at&or=(and(sender.eq.${me},recipient.eq.${otherId}),and(sender.eq.${otherId},recipient.eq.${me}))&id=gt.${afterId}&order=id.asc&limit=200`); };
export const sendChat = (otherId, body) => rest('POST', 'messages', { sender: load().user_id, recipient: otherId, body: String(body).slice(0, 1000) }, 'return=minimal');
// آخر الرسايل اللي بيني وبين أي حد، الأحدث الأول — عشان ليستة المحادثات تعرض آخر رسالة ووقتها.
export const recentMessages = (limit = 300) => { const me = load().user_id; return rest('GET', `messages?select=id,sender,recipient,body,media_path,media_kind,created_at&or=(sender.eq.${me},recipient.eq.${me})&order=id.desc&limit=${limit}`); };
export const markRead = (otherId) => rpc('mark_read', { p_from: otherId });
export const unreadCounts = async () => { const r = await rpc('unread_counts'); const m = {}; for (const x of r || []) m[x.sender] = Number(x.n); return m; };

export const followCounts = async (ids) => { if (!ids.length) return {}; const r = await rpc('follow_counts', { p_ids: ids }); const m = {};
  for (const x of r || []) m[x.id] = { followers: Number(x.followers) || 0, following: Number(x.following) || 0 };
  // المستخدم اللي مش راجع له صف خالص (صفر متابعين مثلا) لازم يتحسب صفر مش ناقص.
  for (const id of ids) if (!m[id]) m[id] = { followers: 0, following: 0 };
  return m; };
export async function sendMedia(otherId, blob, kind, ext) {
  const me = load().user_id; const path = `${me}/${otherId}/${crypto.randomUUID()}.${ext}`;
  const res = await fetch(`${URL_}/storage/v1/object/chat/${path}`, { method: 'POST', headers: { apikey: KEY, Authorization: 'Bearer ' + await token(), 'Content-Type': blob.type || 'application/octet-stream', 'x-upsert': 'false' }, body: blob });
  if (!res.ok) { const e = new Error('upload failed'); e.status = res.status; throw e; }
  await rest('POST', 'messages', { sender: me, recipient: otherId, body: '', media_path: path, media_kind: kind }, 'return=minimal');
}
export async function mediaUrl(path) {
  const res = await fetch(`${URL_}/storage/v1/object/authenticated/chat/${path}`, { headers: { apikey: KEY, Authorization: 'Bearer ' + await token() } });
  if (!res.ok) throw new Error('media ' + res.status); return URL.createObjectURL(await res.blob());
}
export async function shrinkImage(file, max = 1280) {
  const bmp = await createImageBitmap(file); const k = Math.min(1, max / Math.max(bmp.width, bmp.height)); const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height); return new Promise((res) => c.toBlob(res, 'image/jpeg', 0.8));
}

export async function avatarFromFile(file, size = 192) {
  const bmp = await createImageBitmap(file); const k = Math.max(size / bmp.width, size / bmp.height); const c = document.createElement('canvas'); c.width = c.height = size;
  const w = bmp.width * k, hh = bmp.height * k; c.getContext('2d').drawImage(bmp, (size - w) / 2, (size - hh) / 2, w, hh); return c.toDataURL('image/jpeg', 0.72);
}
export const profileOf = async (id) => { const r = await rest('GET', `profiles?id=eq.${id}&select=id,username,display_name,avatar,avatar_img,bio,show_stats,stat_words,stat_streak,is_private`); return r[0] || null; };

export async function newRecoveryCode() { const code = newCode(); await rpc('save_recovery', { p_hash: await sha(code.replace(/-/g, '')) }); return code; }
export async function changePassword(pw) {
  if (String(pw).length < 8) throw new Error('الباسورد 8 حروف على الأقل');
  try {
    return await raw('/auth/v1/user', { method: 'PUT', token: await token(), body: { password: pw } });
  } catch (e) {
    const m = String(e.message || '');
    if (/different from the old/i.test(m)) throw new Error('الباسورد الجديد لازم يكون مختلف عن القديم.');
    if (/weak|strength/i.test(m)) throw new Error('الباسورد ضعيف. جرّب واحد أطول.');
    if (/rate limit|too many/i.test(m)) throw new Error('حاولت كتير. استنى شوية وجرب تاني.');
    throw new Error('مش قادر أغير الباسورد دلوقتي. جرب تاني.');
  }
}
export async function deleteAccount() { try { await purgeOwnMedia(true); } catch { /* نكمّل مسح الحساب */ } await rpc('delete_account'); save(null); localStorage.removeItem('kalima-hidden-img'); }

export const blockedList = async () => {
  const me = load().user_id;
  const rows = await rest('GET', `blocks?blocker=eq.${me}&select=blocked`);
  const ids = (rows || []).map((r) => r.blocked).filter(Boolean);
  if (!ids.length) return [];
  const profs = await rest('GET', `profiles?id=in.(${ids.join(',')})&select=id,${PROF}`);
  const byId = new Map((profs || []).map((p) => [p.id, p]));
  return ids.map((id) => ({ blocked: id, profile: byId.get(id) || null }));
};
export const unblock = async (id) => {
  const me = load().user_id;
  await rest('DELETE', `blocks?blocker=eq.${me}&blocked=eq.${id}`);
};

// بلاغات الصور: الصورة اللي بلّغت عنها بتتخبى عندي فورًا، واللي 3 ناس بلّغوا عنها بتتخبى عند الكل (الحساب بيحسبها في السيرفر).
let HIDDEN = new Set();
const hkey = (kind, uid, mid) => kind + ':' + uid + ':' + (mid || 0);
export const isImageHiddenFor = (kind, uid, mid) => HIDDEN.has(hkey(kind, uid, mid));
export async function loadHiddenImages() {
  try { const rows = await rpc('hidden_images'); HIDDEN = new Set((rows || []).map((r) => hkey(r.kind, r.target_user, r.message_id))); try { localStorage.setItem('kalima-hidden-img', JSON.stringify([...HIDDEN])); } catch { /* full */ } }
  catch { try { HIDDEN = new Set(JSON.parse(localStorage.getItem('kalima-hidden-img') || '[]')); } catch { /* none */ } }
  return HIDDEN;
}
export async function reportImage(kind, uid, mid, reason) {
  await rest('POST', 'image_reports', { reporter: load().user_id, kind, target_user: uid, message_id: mid || null, reason: String(reason).slice(0, 300) }, 'return=minimal').catch((e) => { if (!/duplicate|23505|409/i.test(String(e?.message || e) + (e?.status || ''))) throw e; });
  HIDDEN.add(hkey(kind, uid, mid)); try { localStorage.setItem('kalima-hidden-img', JSON.stringify([...HIDDEN])); } catch { /* full */ }
}

// تسجيل الدخول بجوجل (Supabase Auth + PKCE). الحسابات القديمة باليوزرنيم والباسورد مش بتتغير.
const PKCE = 'kalima:pkce';
const b64u = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const appUrl = () => location.origin + location.pathname;
let gEnabled = null;
export async function googleEnabled() {
  if (gEnabled !== null) return gEnabled;
  try { const r = await fetch(URL_ + '/auth/v1/settings', { headers: { apikey: KEY } }); const d = await r.json(); gEnabled = !!(d && d.external && d.external.google); } catch { gEnabled = false; }
  return gEnabled;
}
export async function googleStart() {
  const ver = b64u(crypto.getRandomValues(new Uint8Array(48)));
  const chal = b64u(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(ver)));
  localStorage.setItem(PKCE, ver);
  location.href = `${URL_}/auth/v1/authorize?provider=google&redirect_to=${encodeURIComponent(appUrl())}&code_challenge=${chal}&code_challenge_method=s256`;
}
// بيتنادى أول ما التطبيق يفتح لو الرابط فيه code (راجع من جوجل). بيرجّع 'ok' أو 'error' أو null لو مفيش حاجة.
export async function googleFinish() {
  const q = new URLSearchParams(location.search); const code = q.get('code'); const err = q.get('error_description') || q.get('error');
  if (!code && !err) return null;
  const clean = () => { try { history.replaceState(null, '', appUrl() + location.hash); } catch { /* ignore */ } };
  const ver = localStorage.getItem(PKCE); localStorage.removeItem(PKCE);
  if (err || !code || !ver) { clean(); return err ? 'error' : null; }
  try {
    const d = await raw('/auth/v1/token?grant_type=pkce', { method: 'POST', body: { auth_code: code, code_verifier: ver } });
    save({ access_token: d.access_token, refresh_token: d.refresh_token, expires_at: Date.now() + (d.expires_in || 3600) * 1000, user_id: d.user.id, username: '', provider: 'google', email: d.user.email || '' });
    clean(); return 'ok';
  } catch { clean(); return 'error'; }
}
export const isGoogleSession = () => load()?.provider === 'google';
export const googleEmail = () => load()?.email || '';

// دخول بكود على الإيميل (Supabase email OTP). نفس مسار جوجل في التخزين: جلسة محفوظة تفضل بعد الريلود.
// لو الإيميل جديد، create_user بيعمل حساب في نفس الخطوة من غير شاشة زيادة.
export async function emailOtpStart(email) {
  email = String(email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) throw new Error('bad_email');
  await raw('/auth/v1/otp', { method: 'POST', body: { email, create_user: true, redirect_to: appUrl() } });
  return email;
}
// بيرجع من لينك الإيميل: Supabase بيحوّل على التطبيق ومعاه التوكنات (أو code في وضع PKCE).
// بنخزن الجلسة زي جوجل بالظبط، وبعدها بننضّف الـURL عشان التوكن ما يفضلش في العنوان.
export async function emailLinkFinish() {
  const hh = new URLSearchParams(location.hash.replace(/^#/, ''));
  const q = new URLSearchParams(location.search);
  const clean = () => { try { history.replaceState(null, '', appUrl() + (location.hash.startsWith('#/') ? location.hash : '')); } catch { /* ignore */ } };
  const at = hh.get('access_token'), rt = hh.get('refresh_token');
  if (at && rt) {
    save({ access_token: at, refresh_token: rt, expires_at: Date.now() + (Number(hh.get('expires_in')) || 3600) * 1000, user_id: '', username: '', provider: 'email', email: '' });
    clean(); return 'ok';
  }
  const code = q.get('code');
  if (code) {
    const ver = localStorage.getItem(PKCE); localStorage.removeItem(PKCE);
    if (ver) {
      try {
        const d = await raw('/auth/v1/token?grant_type=pkce', { method: 'POST', body: { auth_code: code, code_verifier: ver } });
        save({ access_token: d.access_token, refresh_token: d.refresh_token, expires_at: Date.now() + (d.expires_in || 3600) * 1000, user_id: d.user.id, username: '', provider: 'email', email: d.user.email || '' });
        clean(); return 'ok';
      } catch { clean(); return 'error'; }
    }
  }
  const th = q.get('token_hash') || q.get('token');
  const ty = q.get('type');
  if (th && ty) {
    try {
      const d = await raw('/auth/v1/verify', { method: 'POST', body: { type: ty, token_hash: th } });
      save({ access_token: d.access_token, refresh_token: d.refresh_token, expires_at: Date.now() + (d.expires_in || 3600) * 1000, user_id: d.user?.id || '', username: '', provider: 'email', email: d.user?.email || '' });
      clean(); return 'ok';
    } catch { clean(); return 'error'; }
  }
  if (q.get('error_description') || q.get('error')) { clean(); return 'error'; }
  return null;
}
export async function emailOtpVerify(email, token) {
  email = String(email || '').trim().toLowerCase();
  const t = String(token || '').replace(/\D/g, '');
  if (t.length < 6) throw new Error('bad_code');
  const d = await raw('/auth/v1/verify', { method: 'POST', body: { type: 'email', email, token: t } });
  if (!d.access_token) throw new Error('no_session');
  save({ access_token: d.access_token, refresh_token: d.refresh_token, expires_at: Date.now() + (d.expires_in || 3600) * 1000, user_id: d.user.id, username: '', provider: 'email', email: d.user.email || email });
  return d.user;
}
export const isEmailSession = () => load()?.provider === 'email';
export const emailSessionEmail = () => load()?.email || '';
export async function createProfileForSession(username, display) {
  username = String(username).toLowerCase().trim(); if (!validUsername(username)) throw new Error('bad_username');
  const s = load(); if (!s) throw new Error('not signed in');
  // نفس قرار التسجيل: الحساب الجديد بيبدأ خاص افتراضيًا، على أي مسار (جوجل/إيميل/اسم مستخدم).
  // إدخال-أو-تعديل: لو البروفايل موجود أصلاً (بيتعمل تلقائيًا مع بعض المسارات) بنعدّله بدل ما الإدخال يفشل.
  // إدخال-أو-تعديل في طلب واحد: مفيش «تعديل فاضي بعدين إدخال» فمفيش حالة وسط تفشل.
  const row = { id: s.user_id, username, display_name: (display || username).slice(0, 40), is_private: true };
  try {
    await rest('POST', 'profiles?on_conflict=id', row, 'resolution=merge-duplicates,return=representation');
  } catch (e) {
    // لو البروفايل موجود بالفعل بأي شكل، ده مش خطأ: الحساب جاهز.
    const st = String((e && e.status) || ''), code = String((e && (e.code || (e.details && e.details.code))) || '');
    const msg = String((e && (e.message || e.details)) || '');
    if (!(st === '409' || code === '23505' || /duplicate key|already exists/i.test(msg))) throw e;
  }
  save({ ...s, username });
}
