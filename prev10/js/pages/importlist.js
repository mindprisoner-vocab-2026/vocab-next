// Share a list by link, and import a list from a link.
import { icon } from '../../components/icons.js';
import { h, notice } from '../dom.js';
import { getLists, createList, addTermsToList } from '../store.js';
import { normalizeTerm } from '../utils.js';
import { toast } from '../../components/toast.js';
import { t as tr, num } from '../i18n.js';

const enc = (o) => btoa(unescape(encodeURIComponent(JSON.stringify(o)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const dec = (s) => { try { return JSON.parse(decodeURIComponent(escape(atob(String(s).replace(/-/g, '+').replace(/_/g, '/'))))); } catch { return null; } };

export async function shareListLink(id) {
  const l = (await getLists()).find((x) => x.id === id); if (!l) return;
  if (!l.terms.length) { toast(tr('imp.empty_list'), 'info'); return; }
  const url = location.origin + location.pathname + '#/import?d=' + enc({ n: l.name, t: l.terms.slice(0, 300) });
  const text = `Word list: ${l.name} (${l.terms.length} words)`;
  try { if (navigator.share) { await navigator.share({ title: l.name, text, url }); return; } } catch (e) { if (e && e.name === 'AbortError') return; }
  try { await navigator.clipboard.writeText(url); toast(tr('imp.copied'), 'success'); } catch { prompt(tr('imp.copy_prompt'), url); }
}
export async function render(host, { params }) {
  const d = dec(params.d || ''); host.append(h('h1', {}, [icon('share'), tr('imp.title')]));
  const name = d && typeof d.n === 'string' ? d.n.replace(/[<>]/g, '').trim().slice(0, 60) : '';
  const terms = d && Array.isArray(d.t) ? [...new Set(d.t.map((x) => normalizeTerm(String(x).slice(0, 60))).filter(Boolean))].slice(0, 300) : [];
  if (!name || !terms.length) { host.append(notice(tr('imp.bad_link'), 'error'), h('a', { class: 'btn', href: '#/lists' }, tr('dict.back_lists'))); return; }
  host.append(h('div', { class: 'card' }, h('h2', {}, name), h('p', { class: 'muted' }, tr('imp.count', { n: num(terms.length) })), h('p', {}, terms.slice(0, 40).join(', ') + (terms.length > 40 ? '…' : '')),
    h('button', { class: 'btn primary wide big', onclick: async (e) => { e.currentTarget.disabled = true; const l = await createList(name); await addTermsToList(l.id, terms); toast(tr('imp.added'), 'success'); location.hash = '#/list/' + l.id; } }, tr('imp.add_to_mine'))));
}
