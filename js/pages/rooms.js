// الغرف العامة: القايمة من الداتابيز (room_public_list) و«افتح روم» بينشئ روم على السيرفر (room_create).
// السقف والحدود كلها على السيرفر — الواجهة بتعرض بس.
import { icon } from '../../components/icons.js';
import { h, clear, notice } from '../dom.js';
import * as C from '../../services/community.js';
import { t, num, uiDir, uiLang } from '../i18n.js';
import { CAP, openLobby } from '../../services/lobby.js';

const msgOf = (e) => String((e && (e.message || e.msg)) || '');

function createErr(e) {
  const m = msgOf(e);
  if (m.includes('name_required')) return t('rm.err_name');
  if (m.includes('rate_10min')) return t('rm.err_rate');
  if (m.includes('rate_limited')) return t('rm.err_busy');
  if (m.includes('max_two_rooms')) return t('rm.err_two');
  if (m.includes('signin_required')) return t('rm.need_account');
  return t('rm.err_generic');
}

export async function render(host) {
  const root = h('div', { dir: uiDir(), lang: uiLang() });
  host.append(root);
  root.append(h('div', { class: 'row between wrap' },
    h('h1', {}, [icon('users'), ' ' + t('rm.pub_title').trim()]),
    h('a', { class: 'btn', href: '#/friends' }, t('rm.back'))));
  if (!C.signedIn()) {
    // الغرف العامة محتاجة حساب، لكن لينك روم معيّن بيدخل بيه كضيف — الكلام بيقول الحقيقة دي.
    root.append(notice(t('rm.pub_need_account')), h('a', { class: 'btn primary', href: '#/friends' }, t('rm.open_account')));
    return;
  }

  const line = h('p', { class: 'muted small', role: 'status' }, t('rm.pub_loading'));
  const listBox = h('div', { class: 'col gap' });
  const formBox = h('div');
  const openBtn = h('button', { class: 'btn primary', type: 'button', onclick: () => openForm() }, [icon('plus'), ' ' + t('rm.open_room')]);
  root.append(h('div', { class: 'row gap wrap' }, openBtn), formBox, line, listBox);

  let me = null;
  try { me = await C.myProfile(); } catch { me = null; }
  const hostName = (me && (me.display_name || me.username)) || '';

  function openForm() {
    clear(formBox);
    const name = h('input', { class: 'input', type: 'text', maxlength: '40', placeholder: t('rm.room_name_ph'), 'aria-label': t('rm.room_name') });
    const pub = h('input', { type: 'checkbox', id: 'rm-pub' });
    pub.checked = true;
    const go = h('button', { class: 'btn primary', type: 'button' }, t('rm.create'));
    const cancel = h('button', { class: 'btn', type: 'button', onclick: () => clear(formBox) }, t('rm.cancel'));
    const st = h('p', { class: 'muted small', role: 'status' });
    go.addEventListener('click', async () => {
      const n = String(name.value || '').trim();
      if (!n) { st.textContent = t('rm.err_name'); return; }
      go.disabled = true; st.textContent = t('rm.creating');
      try {
        const r = await C.rpc('room_create', { p_name: n, p_public: !!pub.checked, p_host_name: hostName || null });
        const slug = String((r && r.slug) || '');
        if (!slug) throw new Error('no_slug');
        location.hash = '#/room?r=' + encodeURIComponent(slug);
      } catch (e) { go.disabled = false; st.textContent = createErr(e); }
    });
    formBox.append(h('section', { class: 'card' },
      h('h2', { style: 'margin-top:0' }, t('rm.new_room')),
      name,
      h('label', { class: 'row gap', for: 'rm-pub', style: 'margin:.6rem 0; align-items:center' }, pub, h('span', {}, t('rm.public_room'))),
      h('div', { class: 'row gap wrap' }, go, cancel), st));
    try { name.focus(); } catch { /* مش مشكلة */ }
  }

  const card = (r) => {
    const count = Number(r.count) || 0;
    const cap = Number(r.cap) || CAP;
    const full = count >= cap;
    // الروم المليان زرار معطّل فعلًا، مش لينك بيعمل ريفريش للصفحة.
    const join = full
      ? h('button', { class: 'btn', type: 'button', disabled: true, 'aria-disabled': 'true' }, t('rm.pub_full'))
      : h('a', { class: 'btn primary', href: '#/room?r=' + encodeURIComponent(String(r.slug || '')) }, t('rm.pub_join'));
    return h('div', { class: 'card' },
      h('div', { class: 'row between wrap' }, h('strong', {}, String(r.name || r.slug || '')), h('span', { class: 'badge' }, num(count) + ' / ' + num(cap))),
      join);
  };

  let busy = false;
  let dbRooms = [];   // من room_public_list
  let liveRooms = []; // من إعلان الغرف في اللوبي (presence)
  // الدمج: الروم اللي صاحبه داس «خليها عامة» بيعلن نفسه في اللوبي، وده بيبان فورًا
  // حتى لو سطر الداتابيز لسه is_public=false. مفيش تغيير في قاعدة البيانات خالص.
  function draw() {
    const merged = new Map();
    for (const r of dbRooms) { if (r && r.slug) merged.set(String(r.slug), r); }
    for (const r of liveRooms) {
      if (!r || !r.slug) continue;
      const prev = merged.get(String(r.slug)) || {};
      merged.set(String(r.slug), {
        slug: String(r.slug),
        name: r.name || prev.name || '',
        count: Number(r.count) || 1,
        cap: Number(r.cap) || CAP,
      });
    }
    const arr = [...merged.values()];
    clear(listBox);
    if (!arr.length) {
      line.textContent = '';
      listBox.append(h('div', { class: 'card' }, h('p', { class: 'muted', style: 'margin:0' }, t('rm.pub_empty'))));
      return;
    }
    line.textContent = t('rm.pub_count', { n: num(arr.length) });
    for (const r of arr) listBox.append(card(r));
  }

  async function load() {
    if (busy) return;
    busy = true;
    try {
      const rooms = await C.rpc('room_public_list');
      dbRooms = Array.isArray(rooms) ? rooms : [];
      draw();
    } catch { line.textContent = t('rm.pub_offline'); }
    busy = false;
  }

  // متابعة اللوبي: إعلانات الغرف العامة بتيجي من نفس القناة اللي الغرفة بتعلن فيها.
  let lob = null;
  try {
    const lk = await C.rpc('room_token', { p_room: 'lobby' });
    if (lk) {
      lob = openLobby({
        token: await C.accessToken(),
        roomKey: lk,
        room: null,
        onRooms: (rs) => { liveRooms = Array.isArray(rs) ? rs : []; draw(); },
      });
    }
  } catch { /* اللوبي مش أساسي: قايمة الداتابيز بتفضل شغالة */ }

  await load();
  const timer = setInterval(load, 15000);
  const onVis = () => { if (!document.hidden) load(); };
  document.addEventListener('visibilitychange', onVis);
  const stop = () => {
    clearInterval(timer); document.removeEventListener('visibilitychange', onVis);
    try { if (lob) lob.stop(); } catch { /* اتقفل */ }
  };
  window.addEventListener('hashchange', stop, { once: true });
}
