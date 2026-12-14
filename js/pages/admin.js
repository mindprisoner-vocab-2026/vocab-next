// لوحة الإدارة: بتظهر للأدمن بس (role = 'admin' في profiles).
// مفيش باسورد ولا مفتاح في الكود — الصلاحية نفسها في الداتابيز، وكل دالة على السيرفر بتتأكد منها تاني.
// البانلات ترتيبها وإخفاءها بيتحفظوا على الجهاز (adminPanels)، والبيانات كلها من دوال admin_*.
import { icon } from '../../components/icons.js';
import { h, clear, notice, spinner } from '../dom.js';
import * as C from '../../services/community.js';
import { t, num, i18nLoaded, onI18nReady } from '../i18n.js';
import { kvGet, kvSet } from '../store.js';

const LAYOUT_KEY = 'adminPanels';
const msgOf = (e) => String((e && (e.message || e.msg)) || '');
const fmt = (v) => (v == null ? '—' : String(v));
const when = (v) => { if (!v) return '—'; try { return new Date(v).toLocaleString('ar-EG', { dateStyle: 'short', timeStyle: 'short' }); } catch { return '—'; } };

const errText = (e) => {
  const m = msgOf(e);
  if (m.includes('not_admin')) return t('ad.not_admin');
  if (m.includes('not_admin') || m.includes('42501')) return t('ad.not_admin');
  if (m.includes('self_action')) return t('ad.self_action');
  if (m.includes('Could not find the function') || m.includes('404') || m.includes('PGRST202')) return t('ad.needs_sql');
  return t('ad.err', { m: m.slice(0, 80) });
};

export async function render(host) {
  // القاموس الكامل بيوصل في الخلفية: لو الصفحة رسمت قبله تطلع مفاتيح خام بدل الكلام.
  if (!i18nLoaded()) await new Promise((res) => { onI18nReady(res); setTimeout(res, 2000); });
  const root = h('div', {});
  host.append(root);
  root.append(h('div', { class: 'row between wrap' },
    h('h1', {}, [icon('settings'), ' ' + t('ad.title').trim()]),
    h('a', { class: 'btn', href: '#/friends' }, t('ad.back'))));

  if (!C.signedIn()) {
    root.append(notice(t('ad.need_account'), 'error'), h('a', { class: 'btn primary', href: '#/friends' }, t('ad.open_account')));
    return;
  }

  const status = h('p', { class: 'muted small', role: 'status' }, t('ad.checking'));
  root.append(status);

  // ١) هل أنا أدمن؟ القرار من السيرفر، مش من الواجهة.
  let who = null;
  try { who = await C.rpc('admin_whoami'); }
  catch (e) { clear(status); status.append(errText(e)); return; }
  if (!who || !who.is_admin) {
    clear(status); status.append(notice(t('ad.not_admin'), 'error'));
    return;
  }
  clear(status);
  status.textContent = t('ad.hello', { u: who.username || '' });

  // ٢) ترتيب البانلات وإخفاؤها: على الجهاز.
  let layout = await kvGet(LAYOUT_KEY).catch(() => null);
  if (!Array.isArray(layout) || !layout.length) layout = PANELS.map((p) => ({ id: p.id, hidden: false }));

  const board = h('div', { class: 'col gap' });
  root.append(board);

  const saveLayout = () => { kvSet(LAYOUT_KEY, layout).catch(() => {}); };
  const move = (id, dir) => {
    const i = layout.findIndex((x) => x.id === id); const j = i + dir;
    if (i < 0 || j < 0 || j >= layout.length) return;
    const t0 = layout[i]; layout[i] = layout[j]; layout[j] = t0; saveLayout(); paint();
  };
  const toggle = (id) => {
    const it = layout.find((x) => x.id === id); if (!it) return;
    it.hidden = !it.hidden; saveLayout(); paint();
  };

  const paint = () => {
    clear(board);
    for (const item of layout) {
      const def = PANELS.find((p) => p.id === item.id);
      if (!def) continue;
      const head = h('div', { class: 'row between gap' },
        h('h2', { style: 'margin:0' }, def.title()),
        h('div', { class: 'row gap' },
          h('button', { class: 'btn small', type: 'button', title: t('ad.up'), onclick: () => move(item.id, -1) }, '↑'),
          h('button', { class: 'btn small', type: 'button', title: t('ad.down'), onclick: () => move(item.id, 1) }, '↓'),
          h('button', { class: 'btn small', type: 'button', onclick: () => toggle(item.id) }, item.hidden ? t('ad.show') : t('ad.hide'))));
      const body = h('div', {});
      board.append(h('section', { class: 'card' }, head, item.hidden ? h('p', { class: 'muted small' }, t('ad.hidden')) : body));
      if (!item.hidden) { try { def.render(body); } catch (e) { body.append(notice(errText(e), 'error')); } }
    }
  };
  paint();
}

// ---------- البانلات ----------
const PANELS = [
  {
    id: 'stats',
    title: () => t('ad.p_stats'),
    render: async (box) => {
      box.append(spinner());
      let s = null;
      try { s = await C.rpc('admin_stats'); } catch (e) { clear(box); box.append(notice(errText(e), 'error')); return; }
      clear(box);
      const cells = [
        ['ad.s_users', s.users], ['ad.s_active', s.with_words], ['ad.s_new', s.new_7d], ['ad.s_blocked', s.blocked],
        ['ad.s_rooms', s.rooms_open], ['ad.s_rooms_pub', s.rooms_public], ['ad.s_reports', s.reports_open], ['ad.s_broadcasts', s.broadcasts_30d],
      ];
      box.append(h('div', { class: 'admin-grid' }, cells.map(([k, v]) => h('div', { class: 'admin-cell' },
        h('div', { class: 'admin-num' }, num(Number(v) || 0)), h('div', { class: 'muted small' }, t(k))))));
    },
  },
  {
    id: 'users',
    title: () => t('ad.p_users'),
    render: async (box) => {
      const q = h('input', { type: 'search', placeholder: t('ad.search_ph'), style: 'flex:1;min-width:12rem' });
      const out = h('div', { class: 'col gap' });
      const btn = h('button', { class: 'btn', type: 'button' }, t('ad.search'));
      box.append(h('div', { class: 'row gap wrap', style: 'margin-bottom:.6rem' }, q, btn), out);
      const load = async () => {
        clear(out); out.append(spinner());
        let r = null;
        try { r = await C.rpc('admin_users', { p_q: String(q.value || '').trim(), p_limit: 25, p_offset: 0 }); }
        catch (e) { clear(out); out.append(notice(errText(e), 'error')); return; }
        clear(out);
        const rows = (r && r.rows) || [];
        out.append(h('p', { class: 'muted small' }, t('ad.total', { n: num(Number(r && r.total) || rows.length) })));
        if (!rows.length) { out.append(notice(t('ad.no_users'))); return; }
        const table = h('div', { class: 'admin-table' });
        for (const u of rows) {
          const act = async (a) => {
            try { await C.rpc('admin_user_action', { p_id: u.id, p_action: a, p_reason: null }); load(); }
            catch (e) { out.append(notice(errText(e), 'error')); }
          };
          table.append(h('div', { class: 'admin-row' },
            h('div', { class: 'admin-cell-main' },
              h('strong', {}, u.display_name || u.username),
              h('span', { class: 'muted small' }, ' @' + u.username + ' · ' + when(u.created_at)),
              u.blocked_at ? h('span', { class: 'badge' }, t('ad.blocked')) : null,
              u.role === 'admin' ? h('span', { class: 'badge' }, t('ad.admin')) : null),
            h('div', { class: 'row gap' },
              h('button', { class: 'btn small', type: 'button', onclick: () => act(u.blocked_at ? 'unblock' : 'block') }, u.blocked_at ? t('ad.unblock') : t('ad.block')),
              h('button', { class: 'btn small', type: 'button', onclick: () => act(u.role === 'admin' ? 'demote' : 'promote') }, u.role === 'admin' ? t('ad.demote') : t('ad.promote')))));
        }
        out.append(table);
      };
      btn.addEventListener('click', load);
      q.addEventListener('keydown', (e) => { if (e.key === 'Enter') load(); });
      load();
    },
  },
  {
    id: 'content',
    title: () => t('ad.p_content'),
    render: async (box) => {
      box.append(spinner());
      let c = null;
      try { c = await C.rpc('admin_content', { p_limit: 20 }); } catch (e) { clear(box); box.append(notice(errText(e), 'error')); return; }
      clear(box);
      const rooms = (c && c.rooms) || [];
      box.append(h('h3', {}, t('ad.rooms') + ' (' + num(rooms.length) + ')'));
      if (!rooms.length) box.append(h('p', { class: 'muted small' }, t('ad.none')));
      for (const r of rooms) {
        box.append(h('div', { class: 'admin-row' },
          h('div', { class: 'admin-cell-main' }, h('strong', {}, r.name || r.slug), h('span', { class: 'muted small' }, ' ' + num(r.members || 0) + ' · ' + when(r.created_at))),
          h('span', { class: 'badge' }, r.is_public ? t('ad.public') : t('ad.private'))));
      }
    },
  },
  {
    id: 'reports',
    title: () => t('ad.p_reports'),
    render: async (box) => {
      box.append(spinner());
      let list = null;
      try { list = await C.rpc('admin_reports', { p_limit: 30 }); } catch (e) { clear(box); box.append(notice(errText(e), 'error')); return; }
      clear(box);
      if (!Array.isArray(list) || !list.length) { box.append(h('p', { class: 'muted small' }, t('ad.no_reports'))); return; }
      for (const r of list) {
        const set = async (s) => { try { await C.rpc('admin_report_set', { p_id: r.id, p_status: s }); render(box); } catch (e) { box.append(notice(errText(e), 'error')); } };
        box.append(h('div', { class: 'admin-row' },
          h('div', { class: 'admin-cell-main' }, h('strong', {}, r.target_kind + ' · ' + fmt(r.target_id)), h('span', { class: 'muted small' }, ' ' + String(r.body || '').slice(0, 120)), h('span', { class: 'muted small' }, ' · ' + when(r.created_at))),
          h('div', { class: 'row gap' }, h('span', { class: 'badge' }, r.status),
            h('button', { class: 'btn small', type: 'button', onclick: () => set('seen') }, t('ad.mark_seen')),
            h('button', { class: 'btn small', type: 'button', onclick: () => set('closed') }, t('ad.mark_closed')))));
      }
    },
  },
  {
    id: 'broadcast',
    title: () => t('ad.p_broadcast'),
    render: (box) => {
      const title = h('input', { type: 'text', placeholder: t('ad.bc_title'), maxlength: '120', style: 'width:100%' });
      const body = h('textarea', { rows: '3', placeholder: t('ad.bc_body'), maxlength: '1000', style: 'width:100%' });
      const aud = h('select', {}, [h('option', { value: 'all' }, t('ad.aud_all')), h('option', { value: 'active' }, t('ad.aud_active')), h('option', { value: 'new' }, t('ad.aud_new'))]);
      const line = h('p', { class: 'muted small', role: 'status' });
      const send = h('button', { class: 'btn primary', type: 'button' }, t('ad.bc_send'));
      send.addEventListener('click', async () => {
        if (!title.value.trim() || !body.value.trim()) { line.textContent = t('ad.bc_need'); return; }
        send.disabled = true; line.textContent = t('ad.bc_sending');
        try { await C.rpc('admin_broadcast', { p_title: title.value.trim(), p_body: body.value.trim(), p_audience: aud.value, p_hours: 72 }); line.textContent = t('ad.bc_sent'); title.value = ''; body.value = ''; }
        catch (e) { line.textContent = errText(e); }
        send.disabled = false;
      });
      box.append(h('div', { class: 'col gap' }, title, body, h('div', { class: 'row gap wrap' }, aud, send), line));
    },
  },
  {
    id: 'health',
    title: () => t('ad.p_health'),
    render: async (box) => {
      box.append(spinner());
      let hl = null;
      try { hl = await C.rpc('admin_health'); } catch (e) { clear(box); box.append(notice(errText(e), 'error')); return; }
      clear(box);
      box.append(h('div', { class: 'admin-grid' }, [
        ['ad.h_db', hl.db_version], ['ad.h_funcs', hl.functions], ['ad.h_tables', hl.tables],
        ['ad.h_last_bc', when(hl.last_broadcast)], ['ad.h_last_report', when(hl.last_report)], ['ad.h_now', when(hl.now)],
      ].map(([k, v]) => h('div', { class: 'admin-cell' }, h('div', { class: 'admin-num small' }, fmt(v)), h('div', { class: 'muted small' }, t(k))))));
    },
  },
];
