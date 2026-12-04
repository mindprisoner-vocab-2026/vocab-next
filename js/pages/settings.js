import { speak } from '../../services/speechService.js';
import { icon } from '../../components/icons.js';
import { h, notice } from '../dom.js';
import { getSettings, saveSettings, exportAll, importAll, validateBackup, resetAll } from '../store.js';
import { downloadText, todayKey } from '../utils.js';
import { confirmDialog } from '../../components/modal.js';
import { toast } from '../../components/toast.js';
import { applyTheme } from '../app.js';

export async function render(host) {
  const s = await getSettings(); const msg = h('div', {});
  const field = (label, key, ph) => { const i = h('input', { class: 'input', type: 'url', value: s[key], placeholder: ph, 'aria-label': label }); i.addEventListener('change', () => { saveSettings({ [key]: i.value.trim() }); toast('Saved.', 'success'); }); return h('label', {}, label, i); };
  const file = h('input', { type: 'file', accept: 'application/json,.json', class: 'visually-hidden', id: 'restore-input' });
  file.addEventListener('change', async () => {
    const f = file.files[0]; if (!f) return; h; msg.replaceChildren();
    try {
      const obj = JSON.parse(await f.text()); const info = validateBackup(obj);
      const ok = await confirmDialog('Replace all data?', `This will REPLACE everything on this device with the backup (${info.words} words, ${info.lists} lists, ${info.results} results). This cannot be undone.`, 'Replace data', true);
      if (!ok) return; await importAll(obj); applyTheme(); msg.append(notice([icon('check'), 'Backup restored.'], 'success')); toast('Backup restored.', 'success');
    } catch (e) { msg.append(notice(e.message?.startsWith('This file') || e.message?.startsWith('Backup') ? e.message : 'Could not read this file. Choose a JSON backup exported from this app.', 'error')); }
    file.value = '';
  });
  const accentSel = h('select', { class: 'input', 'aria-label': 'Pronunciation accent', onchange: async (e) => { await saveSettings({ accent: e.target.value }); speak('hello', e.target.value, {}); } }, [['us', 'American'], ['uk', 'British'], ['au', 'Australian'], ['in', 'Indian']].map(([v, l]) => h('option', { value: v, selected: (s.accent || 'us') === v }, l)));
  const thr = h('input', { class: 'input', type: 'number', min: 1, max: 10, value: s.learnThreshold, 'aria-label': 'Correct answers in a row to mark Learned', onchange: (e) => saveSettings({ learnThreshold: Math.max(1, +e.target.value || 3) }) });
  const wc = s.wotd || { on: false, time: '09:00' }; const wmsg = h('p', { class: 'muted small', role: 'status' });
  const wTime = h('input', { class: 'input', type: 'time', value: wc.time || '09:00', 'aria-label': 'Notification time', onchange: async (e) => { const cur = (await getSettings()).wotd || {}; await saveSettings({ wotd: { ...cur, time: e.target.value || '09:00', lastFired: '' } }); } });
  const wOn = h('input', { type: 'checkbox', checked: !!wc.on, 'aria-label': 'Daily word notification', onchange: async (e) => {
    const cur = (await getSettings()).wotd || {}; let on = e.target.checked; wmsg.textContent = '';
    if (on) {
      if (!('Notification' in window)) { wmsg.textContent = 'This browser has no notifications. You will still see the word on the home page.'; }
      else if (Notification.permission === 'default') { try { await Notification.requestPermission(); } catch { /* ignore */ } }
      if ('Notification' in window && Notification.permission === 'denied') { wmsg.textContent = 'Notifications are blocked in the browser settings. A banner will show inside the app instead.'; }
    }
    await saveSettings({ wotd: { ...cur, on, time: wTime.value || '09:00', lastFired: '' } });
  } });
  const wotdRow = h('div', {}, h('label', { class: 'row gap' }, wOn, ' Notify me every day at ', wTime), wmsg);
  const reminders = h('div', {}); (async () => { const { scheduleCard } = await import('./review.js'); const { getLists } = await import('../store.js'); reminders.append(await scheduleCard(await getLists(), await getSettings())); })();
  const mig = h('section', { class: 'card', dir: 'rtl', hidden: true });
  import('../../services/migrate.js').then(async (M) => { const sum = await M.readOldSummary().catch(() => null); if (!sum || !(sum.words || sum.lists)) return; mig.hidden = false;
    mig.append(h('h2', {}, 'انقل كلماتك من الموقع القديم'), h('p', { class: 'muted' }, `لقيت في الموقع القديم على الجهاز ده: ${sum.lists} قايمة و${sum.words} كلمة. النقل نسخ بس: القديم مش بيتغير ولا بيتمسح، واللي عندك هنا مش بيتبدل.`),
      h('button', { class: 'btn primary', onclick: async (e) => { e.target.disabled = true; try { const n = await M.copyFromOld(); toast(n ? 'اتنقل. افتح قوايمك.' : 'مفيش حاجة جديدة تتنقل.', 'success'); } catch { toast('معرفتش أنقل. جرب تاني.', 'error'); } e.target.disabled = false; } }, 'انقل دلوقتي')); }).catch(() => {});
  host.append(h('h1', {}, [icon('settings'), 'Settings & Backup']), mig,
    h('section', { class: 'card' }, h('h2', {}, 'Sound & colours'), h('label', {}, 'Pronunciation accent', accentSel),
      h('p', { class: 'muted small' }, 'Themes, your own colours, font, text size, corners and spacing: one panel, from the button below or the palette icon at the top.'), h('button', { class: 'btn primary', type: 'button', onclick: () => document.getElementById('theme-btn')?.click() }, [icon('palette'), 'Open appearance'])),
    h('section', { class: 'card' }, h('h2', {}, [icon('bell'), 'Word of the day']), h('p', { class: 'muted' }, 'One word from your lists every day, on the home page. You can also get a notification (it appears when the app is open or running in the background on your phone).'), wotdRow),
    h('section', { class: 'card' }, h('h2', {}, 'Backup / Restore'), h('p', { class: 'muted' }, 'Everything stays on this device. Export a JSON file to keep a copy or move to another device.'),
      h('div', { class: 'row gap wrap' }, h('button', { class: 'btn primary', onclick: async () => { downloadText(`vocab-backup-${todayKey()}.json`, await exportAll()); toast('Backup downloaded.', 'success'); } }, [icon('download'), 'Export backup (JSON)']),
        h('label', { class: 'btn', for: 'restore-input', role: 'button', tabindex: 0 }, [icon('upload'), 'Restore from JSON']), file), msg),
    reminders,
    h('details', { class: 'card' }, h('summary', {}, 'Advanced (you can ignore this)'), h('label', {}, 'Correct answers in a row to mark a word Learned', thr),
      h('h3', {}, 'Optional online services'), h('p', { class: 'muted' }, 'The app works fully without these. Paste the URL of YOUR OWN proxy (it keeps API keys server-side). See README.'),
      field('Photo proxy URL (Unsplash)', 'photoProxyUrl', 'https://vocab-photos.beinglost2.workers.dev (default)'), field('AI image proxy URL', 'aiProxyUrl', 'https://your-proxy.example.workers.dev')),
    h('section', { class: 'card' }, h('h2', {}, 'Danger zone'), h('button', { class: 'btn danger-outline', onclick: async () => { if (await confirmDialog('Erase everything?', 'All lists, words, notes and statistics on this device will be deleted. Export a backup first if unsure.', 'Erase all', true)) { await resetAll(); toast('All data erased.'); } } }, [icon('trash'), 'Erase all data'])));
}
