// يوم راحة في الأسبوع الستريك ما يتكسرش فيه، واسترجاع واحد في الشهر لو الستريك اتكسر.
import { h } from '../js/dom.js';
import { getSettings, saveSettings, restoreStreak, kvGet, bus } from '../js/store.js';
import { t as tr, num, locale } from '../js/i18n.js';
import { todayKey } from '../js/utils.js';

const wdName = (i) => new Date(2024, 0, 7 + i).toLocaleDateString(locale(), { weekday: 'short' });

export async function streakGuardCard({ streak = 0 } = {}) {
  const s = await getSettings();
  let dayOff = s.dayOff === 0 || s.dayOff ? Number(s.dayOff) : null;
  const month = todayKey().slice(0, 7);
  let used = (await kvGet('streakRestoreMonth')) === month;

  const chips = h('div', { class: 'row gap wrap', role: 'group', 'aria-label': tr('pr.off_title'), style: 'margin:.5rem 0 .2rem' });
  const note = h('p', { class: 'muted small', style: 'margin:.4rem 0 0' });
  const rMsg = h('p', { class: 'muted small', style: 'margin:.4rem 0 0' });
  const rBtn = h('button', { class: 'btn', type: 'button', onclick: onRestore }, tr('pr.restore_btn'));

  function paintChips() {
    const items = [[null, tr('pr.off_none')], ...[0, 1, 2, 3, 4, 5, 6].map((i) => [i, wdName(i)])];
    chips.replaceChildren(...items.map(([v, label]) => h('button', {
      type: 'button', class: 'btn' + (v === dayOff ? ' primary' : ''), 'aria-pressed': v === dayOff ? 'true' : 'false', style: 'padding:.35rem .7rem;font-size:.85rem',
      onclick: async () => { dayOff = v; await saveSettings({ dayOff: v }); paintChips(); paintNote(); bus.dispatchEvent(new Event('change')); },
    }, label)));
  }
  function paintNote() {
    note.textContent = dayOff === null ? tr('pr.off_lead') : tr('pr.off_saved', { day: wdName(dayOff) });
  }
  function paintRestore() {
    rMsg.textContent = used ? tr('pr.restore_used') : tr('pr.restore_lead');
    rBtn.disabled = used; rBtn.hidden = used;
  }
  async function onRestore() {
    const r = await restoreStreak();
    if (r.ok) { used = true; rMsg.textContent = tr('pr.restore_done'); rBtn.hidden = true; rBtn.disabled = true; bus.dispatchEvent(new Event('change')); return; }
    if (r.reason === 'used') { used = true; paintRestore(); return; }
    rMsg.textContent = tr(r.reason === 'long' ? 'pr.restore_long' : 'pr.restore_none');
    if (r.reason === 'long') { rBtn.hidden = true; rBtn.disabled = true; }
  }

  paintChips(); paintNote(); paintRestore();
  return h('section', { class: 'card streak-guard' },
    h('h2', {}, tr('pr.off_title')), note, chips,
    h('h3', { style: 'margin-top:1rem' }, tr('pr.restore_title')), rMsg, rBtn);
}
