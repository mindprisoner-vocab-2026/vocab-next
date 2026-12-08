// الغرف العامة: القايمة من الداتابيز (room_public_list) و«افتح روم» بينشئ روم على السيرفر (room_create).
// القايمة مفتوحة لأي زائر من غير حساب — الدالة نفسها مسموح بيها لـanon وبترجّع الغرف العلنية بس.
// السقف والحدود كلها على السيرفر — الواجهة بتعرض بس.
import { icon } from '../../components/icons.js';
import { h, clear, notice } from '../dom.js';
import * as C from '../../services/community.js';
import { t, num, uiDir, uiLang } from '../i18n.js';

const CAP = 6;
const msgOf = (e) => String((e && (e.message || e.msg)) || '');

function createErr(e) {
  const m = msgOf(e);
  if (m.includes('name_required')) return t('rm.err_name');
  if (m.includes('rate_10min')) return t('rm.err_rate');
  if (m.includes('max_two_rooms')) return t('rm.err_two');
  if (m.includes('signin_required')) return t('rm.need_account');
  return t('rm.err_generic');
}

export async function render(host) {
  const root = h('div', { dir: uiDir(), lang: uiLang() });
  host.append(root);
  const signed = C.signedIn();
  root.append(h('div', { class: 'row between wrap' },
    h('h1', {}, [icon('users'), ' ' + t('rm.pub_title').trim()]),
    h('a', { class: 'btn', href: signed ? '#/friends' : '#/' }, t('rm.back'))));
  // الزائر من غير حساب بيشوف القايمة زي أي حد؛ اللي محتاج حساب هو الدخول أو فتح غرفة.
  if (!signed) root.append(notice(t('rm.pub_guest')));

  const line = h('p', { class: 'muted small', role: 'status' }, t('rm.pub_loading'));
  const listBox = h('div', { class: 'col gap' });
  const formBox = h('div');
  const openBtn = signed
    ? h('button', { class: 'btn primary', type: 'button', onclick: () => openForm() }, [icon('plus'), ' ' + t('rm.open_room')])
    : h('a', { class: 'btn primary', href: '#/friends' }, [icon('plus'), ' ' + t('rm.open_room_guest')]);
  root.append(h('div', { class: 'row gap wrap' }, openBtn), formBox, line, listBox);

  let me = null;
  if (signed) { try { me = await C.myProfile(); } catch { me = null; } }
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
    const join = h('a', { class: 'btn' + (full ? '' : ' primary'), href: full ? '#/rooms' : '#/room?r=' + encodeURIComponent(String(r.slug || '')) }, full ? t('rm.pub_full') : t('rm.pub_join'));
    if (full) join.setAttribute('aria-disabled', 'true');
    return h('div', { class: 'card' },
      h('div', { class: 'row between wrap' }, h('strong', {}, String(r.name || r.slug || '')), h('span', { class: 'badge' }, num(count) + ' / ' + num(cap))),
      join);
  };

  let busy = false;
  async function load() {
    if (busy) return;
    busy = true;
    try {
      const rooms = await C.rpc('room_public_list', {}, true);
      const arr = Array.isArray(rooms) ? rooms : [];
      clear(listBox);
      if (!arr.length) {
        line.textContent = '';
        listBox.append(h('div', { class: 'card' }, h('p', { class: 'muted', style: 'margin:0' }, t(signed ? 'rm.pub_empty' : 'rm.pub_empty_guest'))));
      } else {
        line.textContent = t('rm.pub_count', { n: num(arr.length) });
        for (const r of arr) listBox.append(card(r));
      }
    } catch { line.textContent = t('rm.pub_offline'); }
    busy = false;
  }

  await load();
  const timer = setInterval(load, 15000);
  const onVis = () => { if (!document.hidden) load(); };
  document.addEventListener('visibilitychange', onVis);
  const stop = () => { clearInterval(timer); document.removeEventListener('visibilitychange', onVis); };
  window.addEventListener('hashchange', stop, { once: true });
}
