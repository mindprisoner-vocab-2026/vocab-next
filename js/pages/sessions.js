// غرف صوتية. الصفحة القديمة (جلسات بمواعيد على سيرفر عام بيشوف عنوان المستخدم) اتشالت بالكامل:
// الصوت بقى جهاز لجهاز جوه «غرفة صوت»، ومفيش أي سيرفر صوت في النص ولا روابط لخدمة برّه.
// الصفحة دي بقت باب سريع للغرفة، عشان أي لينك قديم لـ#/sessions يوصل لمكان صح.
import { icon } from '../../components/icons.js';
import { h } from '../dom.js';
import * as C from '../../services/community.js';
import { toast } from '../../components/toast.js';
import { myRoomCode, makeRoomCode, roomLink } from './community.js';
import { t as tr } from '../i18n.js';

const copy = async (t, ok) => { try { await navigator.clipboard.writeText(t); toast(ok, 'success'); } catch { prompt(tr('cm.copy_prompt'), t); } };

export async function render(host) {
  const root = h('div', { class: 'sessions', dir: 'rtl', lang: 'ar' }); host.append(root);
  if (!C.signedIn()) {
    root.append(h('h1', {}, [icon('users'), ' ' + tr('cm.room_title')]),
      h('p', { class: 'muted' }, tr('cm.need_account_first')),
      h('a', { class: 'btn primary', href: '#/friends' }, tr('cm.open_account')));
    return;
  }
  const box = h('div', { class: 'card' });
  const draw = () => {
    const c = myRoomCode(); box.replaceChildren();
    box.append(
      h('h2', { style: 'margin:0 0 .3rem' }, [icon('users'), ' ' + tr('cm.room_title')]),
      h('p', { class: 'muted small', style: 'margin:0 0 .6rem' }, tr('cm.room_lead')),
      c
        ? h('div', { class: 'row gap wrap', style: 'align-items:center' },
            h('span', { class: 'badge', dir: 'ltr' }, c),
            h('button', { class: 'btn primary', onclick: () => { location.hash = '#/room?r=' + c; } }, tr('cm.room_enter')),
            h('button', { class: 'btn', onclick: () => copy(roomLink(c), tr('cm.room_copied')) }, [icon('share'), ' ' + tr('cm.room_copy')]))
        : h('button', { class: 'btn primary wide big', onclick: () => { location.hash = '#/room?r=' + makeRoomCode(); } }, [icon('users'), ' ' + tr('cm.room_make')]),
      h('p', { class: 'muted small', style: 'margin:.6rem 0 0' }, tr('cm.room_note')));
  };
  draw();
  root.append(h('h1', {}, [icon('users'), ' ' + tr('cm.room_title')]), box);
}
