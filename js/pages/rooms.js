// الغرف العامة: قايمة الغرف اللي أصحابها خلّوها عامة، بعدد اللي جواها، وزرار دخول.
// القايمة بتيجي من قناة lobby نفسها (مفيش جدول غرف): الغرفة بتظهر طول ما صاحبها فاتحها.
import { icon } from '../../components/icons.js';
import { h, clear, notice } from '../dom.js';
import * as C from '../../services/community.js';
import { openLobby, CAP } from '../../services/lobby.js';
import { t, num, uiDir, uiLang } from '../i18n.js';

export async function render(host) {
  const root = h('div', { dir: uiDir(), lang: uiLang() });
  host.append(root);
  root.append(h('div', { class: 'row between wrap' },
    h('h1', {}, [icon('users'), ' ' + t('rm.pub_title').trim()]),
    h('a', { class: 'btn', href: '#/friends' }, t('rm.back'))));
  if (!C.signedIn()) {
    root.append(notice(t('rm.need_account')), h('a', { class: 'btn primary', href: '#/friends' }, t('rm.open_account')));
    return;
  }
  const line = h('p', { class: 'muted small', role: 'status' }, t('rm.pub_loading'));
  const listBox = h('div', { class: 'col gap' });
  root.append(line, listBox);

  let access = '';
  let roomKey = '';
  try {
    access = await C.accessToken();
    roomKey = await C.rpc('room_token', { p_room: 'lobby' });
  } catch {
    line.textContent = '';
    root.append(notice(t('rm.need_account'), 'error'));
    return;
  }

  const card = (r) => {
    const count = Number(r.count) || 1;
    const full = count >= CAP;
    const join = h('a', { class: 'btn' + (full ? '' : ' primary'), href: full ? '#/rooms' : '#/room?r=' + encodeURIComponent(String(r.slug || '')) }, full ? t('rm.pub_full') : t('rm.pub_join'));
    if (full) join.setAttribute('aria-disabled', 'true');
    return h('div', { class: 'card' },
      h('div', { class: 'row between wrap' }, h('strong', {}, String(r.name || r.slug || '')), h('span', { class: 'badge' }, num(count) + ' / ' + num(CAP))),
      h('p', { class: 'muted small' }, t('rm.pub_owner', { n: String(r.owner || '—') })),
      join);
  };

  const paint = (rooms) => {
    clear(listBox);
    if (!rooms.length) { line.textContent = ''; listBox.append(h('div', { class: 'card' }, h('p', { class: 'muted', style: 'margin:0' }, t('rm.pub_empty')))); return; }
    line.textContent = t('rm.pub_count', { n: num(rooms.length) });
    for (const r of rooms) listBox.append(card(r));
  };

  const handle = openLobby({
    token: access,
    roomKey,
    onRooms: paint,
    onStatus: (s) => { if (s === 'denied' || s === 'fail' || s === 'offline') line.textContent = t('rm.pub_offline'); },
  });
  paint([]);
  window.addEventListener('hashchange', () => { try { handle.stop(); } catch { /* اتقفل */ } }, { once: true });
}
