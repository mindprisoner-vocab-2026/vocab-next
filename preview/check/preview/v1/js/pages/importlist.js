// Share a list by link, and import a list from a link.
import { icon } from '../../components/icons.js';
import { h, notice } from '../dom.js';
import { getLists, createList, addTermsToList } from '../store.js';
import { normalizeTerm } from '../utils.js';
import { toast } from '../../components/toast.js';

const enc = (o) => btoa(unescape(encodeURIComponent(JSON.stringify(o)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const dec = (s) => { try { return JSON.parse(decodeURIComponent(escape(atob(String(s).replace(/-/g, '+').replace(/_/g, '/'))))); } catch { return null; } };

export async function shareListLink(id) {
  const l = (await getLists()).find((x) => x.id === id); if (!l) return;
  if (!l.terms.length) { toast('This list is empty.', 'info'); return; }
  const url = location.origin + location.pathname + '#/import?d=' + enc({ n: l.name, t: l.terms.slice(0, 300) });
  const text = `Word list: ${l.name} (${l.terms.length} words)`;
  try { if (navigator.share) { await navigator.share({ title: l.name, text, url }); return; } } catch (e) { if (e && e.name === 'AbortError') return; }
  try { await navigator.clipboard.writeText(url); toast('Link copied. Send it to anyone.', 'success'); } catch { prompt('Copy this link', url); }
}
export async function render(host, { params }) {
  const d = dec(params.d || ''); host.append(h('h1', {}, [icon('share'), 'Shared list']));
  const name = d && typeof d.n === 'string' ? d.n.replace(/[<>]/g, '').trim().slice(0, 60) : '';
  const terms = d && Array.isArray(d.t) ? [...new Set(d.t.map((x) => normalizeTerm(String(x).slice(0, 60))).filter(Boolean))].slice(0, 300) : [];
  if (!name || !terms.length) { host.append(notice('This link is not a valid list.', 'error'), h('a', { class: 'btn', href: '#/lists' }, 'My lists')); return; }
  host.append(h('div', { class: 'card' }, h('h2', {}, name), h('p', { class: 'muted' }, `${terms.length} words`), h('p', {}, terms.slice(0, 40).join(', ') + (terms.length > 40 ? '…' : '')),
    h('button', { class: 'btn primary wide big', onclick: async (e) => { e.currentTarget.disabled = true; const l = await createList(name); await addTermsToList(l.id, terms); toast('List added.', 'success'); location.hash = '#/list/' + l.id; } }, 'Add to my lists')));
}
