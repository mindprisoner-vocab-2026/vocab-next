import { t, LANGS, getLang, setLang } from '../i18n.js';
import { speak, getVoicePref, setVoicePref, deviceVoices } from '../../services/speechService.js';
import { arNum } from '../utils.js';
import { icon } from '../../components/icons.js';
import { h, notice, clear } from '../dom.js';
import { getSettings, saveSettings, exportAll, importAll, validateBackup, resetAll, getLists, termsOfLists, getWord, kvGet, kvSet, worldSettings } from '../store.js';
import { downloadText, todayKey } from '../utils.js';
import { confirmDialog } from '../../components/modal.js';
import { busyCount } from '../../services/busyCount.js';
import { toast } from '../../components/toast.js';
import { applyTheme } from '../app.js';
import { FLAGS } from '../../services/flags.js';
import { fontList, fontDefault, currentFont, setFont, resetFont } from '../../components/premiumLook.js';
import { WHATS_NEW } from '../../services/features.js';
import { saverState, setSaver, blockedToday, refreshSaver, KINDS } from '../../services/dataSaver.js';
import { notifSupport, notifSettings, syncPrefs } from '../../services/notifyCenter.js';
import { pushSupported, pushEnabled, enablePush, disablePush } from '../../services/push.js';
import { canPrompt, isStandalone, isIos, isAndroidChrome, promptInstall, onInstallState } from '../pwa.js';


// تثبيت التطبيق على الشاشة الرئيسية: زرار على أندرويد كروم، وتعليمات على الآيفون.
function installCard() {
  const box = h('section', { class: 'card', id: 'install-card' }, h('h2', {}, [icon('download'), t('pwa.title')]));
  const body = h('div', {});
  const paint = () => {
    clear(body);
    if (isStandalone()) { body.append(h('p', { class: 'muted small' }, t('pwa.done'))); return; }
    if (canPrompt()) {
      body.append(h('p', { class: 'muted small' }, t('pwa.lead')),
        h('button', { class: 'btn primary', type: 'button', onclick: async () => { const r = await promptInstall(); if (r === 'accepted') toast(t('pwa.installing'), 'success'); paint(); } }, t('pwa.install')));
      return;
    }
    if (isIos()) {
      body.append(h('p', { class: 'muted small' }, t('pwa.ios_lead')),
        h('button', { class: 'btn', type: 'button', onclick: openIosSheet }, t('pwa.ios_btn')));
      return;
    }
    if (isAndroidChrome()) {
      body.append(h('p', { class: 'muted small' }, t('pwa.android_lead')),
        h('button', { class: 'btn', type: 'button', onclick: openAndroidSheet }, t('pwa.android_btn')));
      return;
    }
    body.append(h('p', { class: 'muted small' }, t('pwa.hint')));
  };
  box.append(body);
  paint(); onInstallState(paint);
  return box;
}

async function openIosSheet() {
  const { openModal } = await import('../../components/modal.js');
  const step = (n, txt) => h('div', { class: 'row gap', style: 'align-items:flex-start;margin:.6rem 0' },
    h('span', { style: 'flex:none;width:1.7rem;height:1.7rem;border-radius:99px;background:var(--primary);color:#fff;display:flex;align-items:center;justify-content:center;font-weight:700' }, arNum(n)),
    h('span', {}, txt));
  const body = h('div', {}, h('p', { class: 'muted small' }, t('pwa.ios_note')),
    step(1, t('pwa.ios_1')), step(2, t('pwa.ios_2')), step(3, t('pwa.ios_3')));
  const m = openModal({ title: t('pwa.ios_title'), body, actions: [h('button', { class: 'btn primary', onclick: () => m.close() }, t('pwa.close'))] });
}

async function openAndroidSheet() {
  const { openModal } = await import('../../components/modal.js');
  const step = (n, txt) => h('div', { class: 'row gap', style: 'align-items:flex-start;margin:.6rem 0' },
    h('span', { style: 'flex:none;width:1.7rem;height:1.7rem;border-radius:99px;background:var(--primary);color:#fff;display:flex;align-items:center;justify-content:center;font-weight:700' }, arNum(n)),
    h('span', {}, txt));
  const body = h('div', {}, h('p', { class: 'muted small' }, t('pwa.android_note')),
    step(1, t('pwa.android_1')), step(2, t('pwa.android_2')), step(3, t('pwa.android_3')));
  const m = openModal({ title: t('pwa.android_title'), body, actions: [h('button', { class: 'btn primary', onclick: () => m.close() }, t('pwa.close'))] });
}

// A backup nobody takes is the same as no backup, so the page always says when the last one was.
let lastAt = null;
function lastLine() {
  if (!lastAt) return t('st.last_none');
  const days = Math.floor((Date.now() - lastAt) / 864e5);
  return days <= 0 ? t('st.last_today') : days === 1 ? t('st.last_yesterday') : t('st.last_days', { n: arNum(days) });
}
// Bare number: how many times the app had to say the translator was busy. No text, nothing identifying.
function busyRow() {
  const v = h('strong', {}, '');
  const p = h('p', { class: 'muted small', style: 'margin-top:.6rem' }, t('st.busy_label') + ' ', v, ' · ' + t('st.busy_note'));
  busyCount().then((n) => { v.textContent = arNum(n); console.log('[busy-count]', n); }).catch(() => { v.textContent = arNum(0); });
  return p;
}


// ---- حفظ البيانات: حزمة الكلمات على الجهاز (اختياري) + نسبة FrequencyWords ----
function dataSavingCard() {
  // الحزم بقت في قسم «تنزيل أوفلاين» — مفيش طريقة تنزيل تانية لنفس الحاجة.
  const packsBtn = h('button', { class: 'btn', type: 'button', onclick: () => { const s = document.getElementById('offline-card'); if (s) { s.scrollIntoView({ block: 'center', behavior: 'smooth' }); s.style.outline = '2px solid currentColor'; setTimeout(() => { s.style.outline = ''; }, 1600); } } }, t('of.packs_btn'));
  const out = h('p', { class: 'muted small', role: 'status' }, '');
  // وضعين + أربع مفاتيح بتقفل الطلبات فعلًا، وتحتها سطر بيقول اللي اتمنع النهاردة بالأرقام.
  const modeBtns = [['normal', 'st.ds_normal'], ['saver', 'st.ds_saver']].map(([v, k]) => h('button', { class: 'btn', type: 'button', role: 'radio', 'aria-checked': 'false', onclick: async () => { await setSaver({ mode: v }); draw(); toast(t('st.ds_saved'), 'success', 1200); } }, t(k)));
  const swHost = h('div', { class: 'col gap', style: 'display:grid;gap:10px;margin-top:.6rem' });
  const nowLine = h('p', { class: 'muted small', role: 'status', style: 'margin-top:.6rem' }, '');
  // سطر بيقول معنى العلامة قبل المفاتيح، عشان «معلّم = متوقف» تبقى واضحة من غير تخمين.
  const hint = h('p', { class: 'muted small', style: 'margin:.6rem 0 0;font-weight:600', hidden: true }, t('st.ds_switches_hint'));
  const ROWS = [['audio', 'st.ds_switch_audio', 'st.ds_audio_note'], ['images', 'st.ds_switch_images', 'st.ds_images_note'], ['translate', 'st.ds_switch_translate', 'st.ds_translate_note'], ['examples', 'st.ds_switch_examples', 'st.ds_examples_note']];
  const draw = () => {
    const st = saverState();
    modeBtns.forEach((b, i) => { const on = (i === 0 ? 'normal' : 'saver') === st.mode; b.classList.toggle('primary', on); b.setAttribute('aria-checked', String(on)); });
    clear(swHost);
    hint.hidden = st.mode !== 'saver';
    if (st.mode === 'saver') {
      for (const [k, labKey, noteKey] of ROWS) {
        const blocked = st.block[k] !== false;
        const cb = h('input', { type: 'checkbox', onchange: async (e) => { await setSaver({ block: { [k]: !!e.target.checked } }); draw(); } });
        cb.checked = blocked;
        // العلامة معناها «ممنوع» مش «مفعّل»، فبنكتب الحالة بالنص جنب كل سويتش بدل ما نسيبها للون.
        const stateEl = h('span', { class: 'small', role: 'status', style: 'display:block;font-weight:600;' + (blocked ? 'color:#f59e0b' : 'color:#34d399') }, t(blocked ? 'st.ds_state_off' : 'st.ds_state_on', { k: t('st.ds_k_' + k) }));
        swHost.append(h('label', { class: 'row gap', style: 'align-items:flex-start;gap:8px' }, cb, h('span', {}, h('strong', {}, t(labKey)), stateEl, h('span', { class: 'muted small', style: 'display:block' }, t(noteKey)))));
      }
    }
    const bt = blockedToday();
    const parts = KINDS.filter((k) => bt[k]).map((k) => t('st.ds_k_' + k) + ' ' + arNum(bt[k]));
    nowLine.textContent = st.mode === 'saver' ? (parts.length ? t('st.ds_blocked', { x: parts.join(' · ') }) : t('st.ds_blocked_none')) : t('st.ds_off');
  };
  refreshSaver().then(draw).catch(draw);
  return h('section', { class: 'card' },
    h('h2', {}, [icon('download'), t('st.data_saving')]),
    h('p', { class: 'muted small' }, t('st.data_lead')),
    h('div', { class: 'row gap wrap', role: 'radiogroup', 'aria-label': t('st.ds_mode') }, modeBtns),
    hint, swHost, nowLine,
    h('div', { class: 'row gap wrap', style: 'margin-top:.8rem' }, packsBtn),
    out,
    h('p', { class: 'muted small' }, t('st.attr')));
}


// سطر النسخة: المصدر الأول هو sw.js نفسه (النسخة الحقيقية المنشورة)، مش اسم كاش الـSW —
// اسم الكاش بيفضل قديم لحد ما الـSW الجديد ياخد مكانه، فالسطر كان بيوري نسخة قديمة.
// لو sw.js مش متاح، بنرجع لاسم أحدث كاش next-*، وبعده السطر بيتشال.
function buildLine() {
  const el = h('p', { class: 'muted small', id: 'build-ver' }, t('st.build') + ' …');
  (async () => {
    let v = '';
    try { const r = await fetch('./sw.js?ts=' + Date.now(), { cache: 'no-store' }); const m = /VERSION\s*=\s*'([^']+)'/.exec(await r.text()); v = m ? m[1] : ''; } catch { /* ignore */ }
    if (!v) { try { const ks = await caches.keys(); v = ks.filter((k) => k.startsWith('next-')).sort().pop() || ''; } catch { /* ignore */ } }
    if (v) el.textContent = t('st.build') + ' ' + v; else el.remove();
  })();
  return el;
}

// فحص التحديث عند الطلب: حالة واضحة (بيدوّر / أحدث نسخة / نسخة جديدة جاهزة / مفيش نت)، ومفيش تحديث غصبي.
function updateCard() {
  const box = h('section', { class: 'card', id: 'update-card' }, h('h2', {}, [icon('refresh'), t('upd.check_title')]));
  const line = h('p', { class: 'muted small', id: 'update-state' }, t('upd.check_lead'));
  const btn = h('button', { class: 'btn', type: 'button' }, [icon('refresh'), t('upd.check_btn')]);
  btn.addEventListener('click', async () => {
    btn.disabled = true; line.textContent = t('upd.checking');
    try {
      const { checkNow } = await import('../../services/updater.js');
      const r = await checkNow();
      if (r.state === 'new') line.textContent = t('upd.check_new', { v: String(r.server || '').replace(/^next-/, '') });
      else if (r.state === 'same') line.textContent = t('upd.check_same', { v: String(r.page || r.server || '').replace(/^next-/, '') });
      else if (r.state === 'off') line.textContent = t('upd.check_off');
      else line.textContent = t('upd.check_lead');
    } catch { line.textContent = t('upd.check_off'); }
    btn.disabled = false;
  });
  box.append(line, h('div', { class: 'row gap wrap', style: 'margin-top:.6rem' }, btn));
  return box;
}

function offlineCard() {
  const box = h('section', { class: 'card', id: 'offline-card' }, h('h2', {}, t('of.title')));
  const host = h('div', {}, h('p', { class: 'muted small' }, t('of.calc')));
  box.append(host);
  import('../../services/offlinePrefs.js').then(async (op) => {
    clear(host);
    host.append(await op.buildPanel({ buttonLabel: t('of.apply'), onDone: () => toast(t('of.done')) }));
  }).catch(() => { clear(host); host.append(h('p', { class: 'muted small' }, t('of.fail'))); });
  return box;
}

export async function render(host) {
  try { lastAt = (await kvGet('lastBackup')) || null; } catch { lastAt = null; }
  const s = await getSettings(); const msg = h('div', {});
  const field = (label, key, ph) => { const i = h('input', { class: 'input', type: 'url', value: s[key], placeholder: ph, 'aria-label': label }); i.addEventListener('change', () => { saveSettings({ [key]: i.value.trim() }); toast(t('st.saved'), 'success'); }); return h('label', {}, label, i); };
  const file = h('input', { type: 'file', accept: 'application/json,.json', class: 'visually-hidden', id: 'restore-input' });
  file.addEventListener('change', async () => {
    const f = file.files[0]; if (!f) return; h; msg.replaceChildren();
    try {
      const obj = JSON.parse(await f.text()); const info = validateBackup(obj);
      const when = info.at ? new Date(info.at).toLocaleString(getLang() === 'ar' ? 'ar-EG' : getLang()) : t('st.restore_no_date');
      const ok = await confirmDialog(t('st.restore_title'), t('st.restore_body', { w: t('u.word', { n: info.words }), l: t('u.list', { n: info.lists }), r: arNum(info.results), d: when }), t('st.restore_btn'), true);
      if (!ok) return; await importAll(obj); applyTheme(); msg.append(notice([icon('check'), t('st.restored')], 'success')); toast(t('st.restored'), 'success');
    } catch (e) { msg.append(notice(e.message?.startsWith('الملف ده') || e.message?.startsWith('نسخة احتياطية') ? e.message : t('st.bad_file'), 'error')); }
    file.value = '';
  });
  // لهجات كل عالم لوحده: الإنجليزي (أمريكي/بريطاني/أسترالي)، والألماني فيه de-DE بس دلوقتي.
  const isDeWorld = s.world === 'de';
  const isFrWorld = s.world === 'fr';
  // المستخدم قال «حط الألماني المتاح»: de-DE هو الصوت الألماني الوحيد اللي جوجل بيرجّعه دلوقتي. النمساوي والسويسري بعدين.
  const ACC_DE = [['de-DE', t('st.accent_de')]];
  const ACC_OPTS = isDeWorld
    ? ACC_DE
    : isFrWorld
      ? [['fr-FR', t('st.accent_fr')]]
      : [['us', t('st.accent_us')], ['uk', t('st.accent_uk')], ['au', t('st.accent_au')]];
  const curAcc = isDeWorld ? (s.accentDe || 'de-DE') : isFrWorld ? (s.accentFr || 'fr-FR') : (s.accent || 'us');
  const accentSel = h('select', { class: 'input', 'aria-label': t('st.accent'), onchange: async (e) => {
    if (isDeWorld) { await saveSettings({ accentDe: e.target.value }); speak('hallo', e.target.value, {}); }
    else if (isFrWorld) { await saveSettings({ accentFr: e.target.value }); speak('bonjour', e.target.value, {}); }
    else { await saveSettings({ accent: e.target.value }); speak('hello', e.target.value, {}); }
  } }, ACC_OPTS.map(([v, l]) => h('option', { value: v, selected: curAcc === v }, l)));
  const accentRow = ACC_OPTS.length ? h('label', {}, t('st.accent'), accentSel) : null;
  const thr = h('input', { class: 'input', type: 'number', min: 1, max: 10, value: s.learnThreshold, 'aria-label': t('st.thr_aria'), onchange: (e) => saveSettings({ learnThreshold: Math.max(1, +e.target.value || 3) }) });
  const wc = s.wotd || { on: false, time: '09:00' }; const wmsg = h('p', { class: 'muted small', role: 'status' });
  const wTime = h('input', { class: 'input', type: 'time', lang: 'ar-EG', value: wc.time || '09:00', 'aria-label': t('st.time_aria'), onchange: async (e) => { const cur = (await getSettings()).wotd || {}; await saveSettings({ wotd: { ...cur, time: e.target.value || '09:00', lastFired: '' } }); } });
  const wOn = h('input', { type: 'checkbox', checked: !!wc.on, 'aria-label': t('st.wotd_aria'), onchange: async (e) => {
    const cur = (await getSettings()).wotd || {}; let on = e.target.checked; wmsg.textContent = '';
    if (on) {
      if (!('Notification' in window)) { wmsg.textContent = t('st.no_notif'); }
      else if (Notification.permission === 'default') { try { await Notification.requestPermission(); } catch { /* ignore */ } }
      if ('Notification' in window && Notification.permission === 'denied') { wmsg.textContent = t('st.notif_denied'); }
    }
    await saveSettings({ wotd: { ...cur, on, time: wTime.value || '09:00', lastFired: '' } });
  } });
  // خانة الوقت برّه الـlabel: قبل كده الدوس على الوقت كان بيقلب التنبيه نفسه على/أوف.
  const wotdRow = h('div', {}, h('div', { class: 'row gap wrap' }, h('label', { class: 'row gap grow' }, wOn, ' ' + t('st.wotd_row') + ' '), wTime), wmsg);
  const reminders = h('div', {}); (async () => { const { scheduleCard } = await import('./review.js'); const { getLists } = await import('../store.js'); reminders.append(await scheduleCard(await getLists(), await getSettings())); })();
  const tipsOn = h('input', { type: 'checkbox', checked: s.tips !== false, 'aria-label': t('st.tips_aria'), onchange: async (e) => { await saveSettings({ tips: e.target.checked }); toast(e.target.checked ? t('st.tips_on') : t('st.tips_off'), 'success', 1400); } });
  // قايمة قصيرة بآخر التغييرات: الموقع بيتغير كل يوم، وده أرخص حاجة بتبني ثقة.
  const whatsNew = () => {
    const box = h('details', { class: 'card' }, h('summary', {}, [icon('sparkles'), t('st.whatsnew')]));
    box.append(h('p', { class: 'muted small' }, t('st.whatsnew_lead')));
    for (const it of WHATS_NEW) box.append(h('div', { class: 'whats-row' }, h('span', { class: 'whats-date muted small' }, arNum(it.d)), h('span', { class: 'grow' }, it.t)));
    return box;
  };
  // الإشعارات: تذكير يومي (افتراضي ٨ مساءً بتوقيت القاهرة)، مفاتيح لكل نوع حدث، وحالة صريحة مش لون.
  const notifCard = () => {
    const box = h('section', { class: 'card' }, h('h2', {}, [icon('bell'), t('st.notif_title')]), h('p', { class: 'muted small' }, t('st.notif_lead')));
    const body = h('div', { class: 'col gap' });
    const status = h('p', { class: 'muted small', role: 'status' });
    box.append(body, status);
    const saveNotif = async (patch) => {
      const cur = (await getSettings()).notif || {};
      const next = {
        daily: { on: true, time: '20:00', ...(cur.daily || {}), ...(patch.daily || {}) },
        events: { follow: true, like: true, comment: true, room: true, ...(cur.events || {}), ...(patch.events || {}) },
      };
      await saveSettings({ notif: next });
      await syncPrefs();
      status.textContent = t('st.notif_saved');
    };
    (async () => {
      const n = await notifSettings();
      const sup = notifSupport();
      const on = await pushEnabled().catch(() => false);
      const pushBtn = h('button', { class: 'btn' + (on ? '' : ' primary'), type: 'button', disabled: !sup.supported || sup.permission === 'denied', onclick: async (e) => {
        const b = e.currentTarget; b.disabled = true;
        try {
          if (on) { await disablePush(); status.textContent = t('st.notif_push_off'); }
          else { await enablePush(); status.textContent = t('st.notif_push_on'); await syncPrefs(); }
          const fresh = h('div', {});
          box.replaceWith(fresh); fresh.replaceWith(notifCard());
        } catch (err) {
          status.textContent = String(err && err.message) === 'denied' ? t('st.notif_push_denied') : t('st.notif_push_fail');
        }
        b.disabled = false;
      } }, on ? t('st.notif_push_disable') : t('st.notif_push_enable'));
      const stateLine = h('p', { class: 'muted small' }, !sup.supported ? t('st.notif_unsupported') : sup.permission === 'denied' ? t('st.notif_push_denied') : on ? t('st.notif_push_state_on') : t('st.notif_push_state_off'));
      body.append(h('div', { class: 'row gap wrap' }, pushBtn), stateLine);
      if (sup.iosNeedsInstall) body.append(h('p', { class: 'muted small' }, t('st.notif_ios')));
      // منتقي وقت عربي بنفسه: أداة المتصفح الأصلية بتطلع AM/PM بالإنجليزي جوه واجهة عربية.
      const parse12 = (t24) => {
        const parts = String(t24 || '20:00').split(':');
        const H = Number(parts[0]); const M = Number(parts[1]);
        return { h12: (H % 12) || 12, m: (Math.round((isNaN(M) ? 0 : M) / 5) * 5) % 60, pm: H >= 12 };
      };
      const start = parse12(n.daily.time || '20:00');
      let pm = start.pm;
      const hourSel = h('select', { class: 'input', 'aria-label': t('st.notif_hour'), style: 'width:auto' },
        ...Array.from({ length: 12 }, (_, i) => i + 1).map((v) => h('option', { value: String(v), selected: v === start.h12 }, arNum(v))));
      const minSel = h('select', { class: 'input', 'aria-label': t('st.notif_min'), style: 'width:auto' },
        ...Array.from({ length: 12 }, (_, i) => i * 5).map((v) => h('option', { value: String(v), selected: v === start.m }, arNum(String(v).padStart(2, '0')))));
      const amBtn = h('button', { class: 'btn', type: 'button', 'aria-pressed': String(!pm) }, t('st.notif_am'));
      const pmBtn = h('button', { class: 'btn', type: 'button', 'aria-pressed': String(pm) }, t('st.notif_pm'));
      const paint = () => {
        amBtn.classList.toggle('primary', !pm); pmBtn.classList.toggle('primary', pm);
        amBtn.setAttribute('aria-pressed', String(!pm)); pmBtn.setAttribute('aria-pressed', String(pm));
      };
      paint();
      const commitTime = () => {
        const hh = (Number(hourSel.value) % 12) + (pm ? 12 : 0);
        saveNotif({ daily: { time: String(hh).padStart(2, '0') + ':' + String(minSel.value).padStart(2, '0') } });
      };
      amBtn.addEventListener('click', () => { pm = false; paint(); commitTime(); });
      pmBtn.addEventListener('click', () => { pm = true; paint(); commitTime(); });
      hourSel.addEventListener('change', commitTime);
      minSel.addEventListener('change', commitTime);
      const dailyOn = h('input', { type: 'checkbox', checked: n.daily.on !== false, 'aria-label': t('st.notif_daily'), onchange: (e) => saveNotif({ daily: { on: !!e.target.checked } }) });
      body.append(h('div', { class: 'row gap wrap', style: 'align-items:center' }, h('label', { class: 'row gap grow' }, dailyOn, ' ' + t('st.notif_daily'))));
      body.append(h('div', { class: 'row gap wrap', style: 'align-items:center', 'aria-label': t('st.notif_time_aria') }, hourSel, h('span', {}, ':'), minSel, amBtn, pmBtn));
      body.append(h('p', { class: 'muted small' }, t('st.notif_daily_note')));
      const evRow = h('div', { class: 'col gap' });
      for (const [k, key] of [['follow', 'st.notif_ev_follow'], ['like', 'st.notif_ev_like'], ['comment', 'st.notif_ev_comment'], ['room', 'st.notif_ev_room']]) {
        const cb = h('input', { type: 'checkbox', checked: n.events[k] !== false, onchange: (e) => saveNotif({ events: { [k]: !!e.target.checked } }) });
        evRow.append(h('label', { class: 'row gap' }, cb, ' ' + t(key)));
      }
      body.append(h('p', { class: 'muted small' }, t('st.notif_events_lead')), evRow);
    })();
    return box;
  };
  const mig = h('section', { class: 'card', dir: 'rtl', hidden: true });
  // ---- العالم: بيغيّر لغة الواجهة والإعدادات مع بعض، وكل عالم ليه مفاتيحه ----
  const worldCard = h('section', { class: 'card' }, h('h2', {}, [icon('grid'), t('st.world')]),
    h('p', { class: 'muted small' }, t('st.world_lead')),
    h('div', { class: 'row gap wrap', role: 'radiogroup', 'aria-label': t('st.world') },
      [['ar', 'العربية', 'rtl'], ['en', 'English', 'ltr']].map(([id, name, dir]) => h('button', {
        class: 'btn' + (s.world === id ? ' primary' : ''), type: 'button', role: 'radio', 'aria-checked': String(s.world === id), lang: id, dir,
        onclick: async () => { await saveSettings({ world: id }); setLang(id); },
      }, name))),
    h('p', { class: 'muted small' }, t('st.world_note')));

  import('../../services/migrate.js').then(async (M) => { const sum = await M.readOldSummary().catch(() => null); if (!sum || !(sum.words || sum.lists)) return; mig.hidden = false;
    mig.append(h('h2', {}, t('st.migrate_title')), h('p', { class: 'muted' }, t('st.migrate_body', { l: t('u.list', { n: sum.lists }), w: t('u.word', { n: sum.words }) })),
      h('button', { class: 'btn primary', onclick: async (e) => { e.target.disabled = true; try { const n = await M.copyFromOld(); toast(n ? t('st.migrated') : t('st.nothing_to_move'), 'success'); } catch { toast(t('st.migrate_fail'), 'error'); } e.target.disabled = false; } }, t('st.migrate_btn'))); }).catch(() => {});
  const shareBtn = h('button', { class: 'btn', type: 'button', style: 'display:none', onclick: async () => {
    try {
      const text = await exportAll(); const fname = `vocab-backup-${todayKey()}.json`;
      const f = new File([text], fname, { type: 'application/json' });
      if (navigator.canShare && navigator.canShare({ files: [f] })) {
        await navigator.share({ files: [f], title: t('st.title') });
        await kvSet('lastBackup', Date.now()); lastAt = Date.now();
        const el = document.getElementById('last-backup'); if (el) el.textContent = lastLine();
        toast(t('st.backup_sent'), 'success', 5000);
      } else { downloadText(fname, text); toast(t('st.backup_downloaded'), 'success'); }
    } catch (e) {
      if (e && e.name === 'AbortError') return;
      // sharing is not available here: download the same file instead of leaving him with nothing
      try {
        downloadText(`vocab-backup-${todayKey()}.json`, await exportAll());
        await kvSet('lastBackup', Date.now()); lastAt = Date.now();
        const el = document.getElementById('last-backup'); if (el) el.textContent = lastLine();
        toast(t('st.share_unsupported'), 'success', 5000);
      } catch { toast(t('st.backup_fail'), 'error'); }
    }
  } }, [icon('share'), t('st.share_btn')]);
  try { if (navigator.canShare && navigator.canShare({ files: [new File(['{}'], 'a.json', { type: 'application/json' })] })) shareBtn.style.display = ''; } catch { /* old browser: keep it hidden */ }
    const fCard = fontCard();
    host.append(h('h1', {}, [icon('settings'), t('st.title')]), mig, worldCard, dataSavingCard(),
    ...(isDeWorld ? [h('section', { class: 'card' }, h('h2', {}, [icon('type'), t('lt.title')]), h('p', { class: 'muted small' }, t('lt.lead')), h('a', { class: 'btn primary', href: '#/letters' }, t('lt.open')))] : []),
    ...(isDeWorld ? [h('section', { class: 'card' }, h('h2', {}, [icon('note'), t('gr.title')]), h('p', { class: 'muted small' }, t('gr.card_lead')), h('a', { class: 'btn primary', href: '#/grammar' }, t('gr.open')))] : []),
    h('section', { class: 'card' }, h('h2', {}, t('st.sound_colors')), ...(accentRow ? [accentRow] : []),
      h('p', { class: 'muted small' }, t('st.theme_lead')), h('button', { class: 'btn primary', type: 'button', onclick: () => document.getElementById('theme-btn')?.click() }, [icon('palette'), t('st.open_theme')])),
    ...(fCard ? [fCard] : []),
    voiceCard(),
    h('section', { class: 'card' }, h('h2', {}, [icon('bell'), t('st.wotd_title')]), h('p', { class: 'muted' }, t('st.wotd_lead')), wotdRow),
    notifCard(),
  h('section', { class: 'card' }, h('h2', {}, t('st.backup_section')), h('p', { class: 'muted' }, t('st.backup_lead')),
      h('p', { class: 'muted small', id: 'last-backup' }, lastLine()), h('div', { class: 'row gap wrap' }, h('button', { class: 'btn primary', onclick: async () => { downloadText(`vocab-backup-${todayKey()}.json`, await exportAll()); await kvSet('lastBackup', Date.now()); lastAt = Date.now(); const el = document.getElementById('last-backup'); if (el) el.textContent = lastLine(); toast(t('st.backup_kept_safe'), 'success', 5000); } }, [icon('download'), t('st.download_json')]), shareBtn,
        h('button', { class: 'btn', onclick: async () => { try { downloadText(`kalima-words-${todayKey()}.csv`, await wordsCsv()); toast(t('st.csv_done'), 'success'); } catch (e) { toast(t('st.csv_fail') + (e.message || ''), 'error'); } } }, [icon('download'), t('st.download_csv')]),
        h('label', { class: 'btn', for: 'restore-input', role: 'button', tabindex: 0 }, [icon('upload'), t('st.restore_file')]), file), msg),
    reminders, cloudCard(), adminCard(),
    h('section', { class: 'card' }, h('h2', {}, [icon('sparkles'), t('st.tips_title')]), h('p', { class: 'muted small' }, t('st.tips_lead')), h('label', { class: 'row gap' }, tipsOn, ' ' + t('st.tips_aria'))),
    whatsNew(),
    h('details', { class: 'card' }, h('summary', {}, t('st.advanced')), h('label', {}, t('st.thr_label'), thr), busyRow()),
    h('section', { class: 'card' }, h('h2', {}, [icon('image'), t('st.gallery_title')]), h('p', { class: 'muted small' }, t('st.gallery_lead')), h('a', { class: 'btn primary', href: '#/gallery' }, t('st.open_gallery'))),
    imageSources(),
    // كارت «لغة الواجهة» اتشال: هو تكرار لمبدّل العالم فوق (قرار ٢٠ ديسمبر).
    meaningLangCard(s),
    buildLine(),
    offlineCard(),
    installCard(),
    updateCard(),
    h('section', { class: 'card' }, h('h2', {}, t('st.legal')), h('p', { class: 'small' }, h('a', { href: './privacy.html', target: '_blank', rel: 'noopener' }, t('st.privacy')), ' · ', h('a', { href: './terms.html', target: '_blank', rel: 'noopener' }, t('st.terms')), h('span', { class: 'muted' }, t('st.legal_langs')))),
    h('section', { class: 'card' }, h('h2', {}, t('st.danger')), h('button', { class: 'btn danger-outline', onclick: async () => { if (await confirmDialog(t('st.wipe_title'), t('st.wipe_body'), t('st.wipe_btn'), true)) { await resetAll(); toast(t('st.wiped')); } } }, [icon('trash'), t('st.wipe_all_btn')])));
}

// خطوط العناوين: قايمة قصيرة للعالم اللي إنت فيه، والاختيار بيتحفظ لوحده لكل عالم.
function fontCard() {
  if (!FLAGS.premiumLook) return null;
  const lang = document.documentElement.lang || 'ar';
  const list = fontList(lang);
  if (!list.length) return null;
  const box = h('section', { class: 'card' }, h('h2', {}, [icon('type'), t('st.font_title')]), h('p', { class: 'muted small' }, t('st.font_lead')));
  const row = h('div', { class: 'row gap wrap', role: 'radiogroup', 'aria-label': t('st.font_title') });
  const reset = h('button', { type: 'button', class: 'btn', onclick: () => { resetFont(lang); draw(); } }, t('st.font_reset'));
  const draw = () => {
    row.replaceChildren(...list.map((f) => {
      const on = currentFont(lang) === f.key;
      return h('button', { type: 'button', class: 'btn' + (on ? ' primary' : ''), role: 'radio', 'aria-checked': String(on), style: 'font-family:' + f.stack, onclick: () => { setFont(lang, f.key); draw(); } }, f.label);
    }));
    reset.classList.toggle('visually-hidden', currentFont(lang) === fontDefault(lang));
  };
  box.append(row, h('div', { class: 'row gap wrap' }, reset));
  draw();
  return box;
}

// الصوت: مصدر الصوت (جوجل أو صوت الجهاز) والصوت المختار. الاختيار بيتحفظ في المتصفح فبيفضل بعد الريفريش.
function voiceCard() {
  const box = h('section', { class: 'card' }, h('h2', {}, [icon('volume'), t('st.voice')]), h('p', { class: 'muted small' }, t('st.voice_lead')));
  const status = h('p', { class: 'muted small', role: 'status' });
  // جملة قصيرة بلغة الصوت المختار: الإنجليزي «hello»، والعربي «مرحبا»، والألماني «hallo».
  const sampleFor = (code) => { const b = String(code || '').split('-')[0].toLowerCase(); return b === 'ar' ? 'مرحبا' : b === 'de' ? 'hallo' : 'hello'; };
  const tryIt = (code) => { try { speak(sampleFor(code), 'us', {}); } catch { /* ignore */ } };
  const srcBtns = [['google', 'st.voice_src_google'], ['device', 'st.voice_src_device']].map(([v, k]) => h('button', { class: 'btn', type: 'button', role: 'radio', 'aria-checked': 'false', onclick: () => {
    const cur = getVoicePref(); setVoicePref({ src: v, voice: cur.src === v ? cur.voice : '' });
    draw(); status.textContent = t('st.voice_saved');
    if (v === 'device') { const first = deviceVoices()[0]; tryIt(first ? first.lang : 'en'); } else tryIt(getVoicePref().voice || 'en-US');
  } }, t(k)));
  const sel = h('select', { class: 'input', 'aria-label': t('st.voice_pick'), onchange: (e) => {
    const cur = getVoicePref(); setVoicePref({ src: cur.src, voice: e.target.value });
    status.textContent = t('st.voice_saved');
    const v = cur.src === 'device' ? (deviceVoices().find((x) => x.voiceURI === e.target.value) || {}).lang : e.target.value;
    tryIt(v || 'en');
  } });
  const draw = () => {
    const p = getVoicePref();
    srcBtns.forEach((b, i) => { const on = (i === 0 ? 'google' : 'device') === p.src; b.classList.toggle('primary', on); b.setAttribute('aria-checked', String(on)); });
    clear(sel);
    if (p.src === 'google') {
      sel.append(h('option', { value: '', selected: !p.voice }, t('st.voice_auto')));
      for (const [code, key] of [['en-US', 'st.voice_g_us'], ['en-GB', 'st.voice_g_uk'], ['en-AU', 'st.voice_g_au'], ['en-IN', 'st.voice_g_in'], ['ar', 'st.voice_g_ar']]) sel.append(h('option', { value: code, selected: p.voice === code }, t(key)));
    } else {
      const vs = deviceVoices();
      sel.append(h('option', { value: '', selected: !p.voice }, t('st.voice_auto')));
      for (const v of vs) sel.append(h('option', { value: v.voiceURI, selected: p.voice === v.voiceURI, dir: 'ltr', lang: v.lang }, v.name + ' · ' + v.lang));
      if (!vs.length) status.textContent = t('st.voice_dev_none');
    }
  };
  draw();
  try { speechSynthesis.addEventListener?.('voiceschanged', () => { if (getVoicePref().src === 'device') draw(); }); } catch { /* ignore */ }
  box.append(h('div', { class: 'row gap wrap', role: 'radiogroup', 'aria-label': t('st.voice_src') }, srcBtns),
    h('label', {}, t('st.voice_pick'), sel), h('p', { class: 'muted small' }, t('st.voice_note')), status);
  return box;
}

// لغة المعاني: تتبع لغة الواجهة (الافتراضي) أو عربي دائمًا. العربي احتياطي في الحالتين، فمفيش كارت فاضي.
function meaningLangCard(s) {
  const wd = worldSettings(s).world;
  const wkey = wd === 'de' ? 'meaningLangDe' : wd === 'fr' ? 'meaningLangFr' : 'meaningLang';
  const cur = worldSettings(s).meaningLang === 'ar' ? 'ar' : 'ui';
  const opts = [{ id: 'ui', label: t('st.mean_ui') }, { id: 'ar', label: t('st.mean_ar') }];
  const btns = opts.map((o) => h('button', { class: 'btn' + (o.id === cur ? ' primary' : ''), type: 'button', role: 'radio', 'aria-checked': String(o.id === cur), onclick: async () => {
    await saveSettings({ [wkey]: o.id });
    btns.forEach((b, k) => { const on = opts[k].id === o.id; b.classList.toggle('primary', on); b.setAttribute('aria-checked', String(on)); });
    toast(t('st.saved'), 'success');
  } }, o.label));
  return h('section', { class: 'card' }, h('h2', {}, t('st.mean_lang')), h('div', { class: 'row gap wrap', role: 'radiogroup', 'aria-label': t('st.mean_lang') }, btns), h('p', { class: 'muted small' }, t('st.mean_note')));
}

// مصادر الصور: بتقرا من نفس بيانات المكتبة (المصور + الترخيص + اللينك). مطلوبة قانونيًا لتراخيص CC BY / CC BY-SA.
function imageSources() {
  const d = h('details', { class: 'card img-sources' }, h('summary', {}, t('st.img_sources')));
  let done = false;
  d.addEventListener('toggle', async () => {
    if (!d.open || done) return; done = true;
    const { IMAGE_MANIFEST } = await import('../../data/photoMap.js');
    const row = (e) => h('li', { class: 'img-src-row' },
      h('img', { src: new URL('../../assets/words/' + e.file, import.meta.url).href, alt: t('st.alt_word', { w: e.word }), loading: 'lazy', width: 64, height: 64 }),
      h('div', {}, h('b', { dir: 'ltr' }, e.word), h('div', { class: 'muted small', dir: 'ltr' }, (e.author_clean || '') + ' · ' + (e.license || '')),
        h('div', { class: 'small' }, e.license_url ? h('a', { href: e.license_url, target: '_blank', rel: 'noopener noreferrer' }, t('st.license')) : null, ' ', h('a', { href: e.source_page, target: '_blank', rel: 'noopener noreferrer' }, t('st.source_page')))));
    const fresh = IMAGE_MANIFEST.filter((e) => e.set === 'new'), old = IMAGE_MANIFEST.filter((e) => e.set !== 'new');
    d.append(h('p', { class: 'muted small' }, t('st.img_note') + ' ' + IMAGE_MANIFEST.length),
      h('h3', {}, t('st.img_new', { n: fresh.length })), h('ul', { class: 'img-src-list' }, fresh.map(row)),
      h('h3', {}, t('st.img_old', { n: old.length })), h('ul', { class: 'img-src-list' }, old.map(row)));
  });
  return d;
}

// Words as a CSV that opens in Excel and imports into Anki (front = word, back = meaning + example).
async function wordsCsv() {
  const lists = await getLists();
  const byTerm = new Map();
  for (const l of lists) for (const t of l.terms || []) { if (!byTerm.has(t)) byTerm.set(t, []); byTerm.get(t).push(l.name); }
  const all = await termsOfLists(null);
  const cell = (v) => '"' + String(v == null ? '' : v).replace(/"/g, '""').replace(/\r?\n/g, ' ') + '"';
  const rows = [['word', 'meaning_ar', 'meaning_en', 'example', 'lists'].map(cell).join(',')];
  for (const t of all) {
    const w = await getWord(t).catch(() => null);
    const m = w?.meanings?.[0];
    rows.push([t, m?.short_ar || '', m?.def_en || '', (m?.examples && m.examples[0] && m.examples[0].en) || '', (byTerm.get(t) || []).join(' · ')].map(cell).join(','));
  }
  return '\uFEFF' + rows.join('\n');
}

// لينك لوحة الإدارة: بيظهر للأدمن بس، ومبيبانش خالص لأي مستخدم عادي.
// القرار من السيرفر (admin_whoami → is_admin في الداتابيز)، نفس اللي صفحة /admin بتستخدمه — مش من الواجهة.
function adminCard() {
  const box = h('section', { class: 'card', id: 'admin-link-card', hidden: true },
    h('h2', {}, [icon('sliders'), t('st.admin_link_title')]),
    h('p', { class: 'muted small' }, t('st.admin_link_lead')),
    h('a', { class: 'btn primary', href: '#/admin' }, t('st.admin_link_open')));
  (async () => {
    const C = await import('../../services/community.js');
    if (!C.signedIn()) return; // مش مسجّل دخول: مفيش لينك خالص
    let who = null;
    try { who = await C.rpc('admin_whoami'); } catch { return; } // الدالة مش على السيرفر أو الشبكة وقعت: نخفيه
    if (!who || who.is_admin !== true) return; // مستخدم عادي: الكارت بيفضل مخفي
    box.hidden = false;
  })();
  return box;
}

// نسخة في الحساب: بتتعمل لوحدها كل ١٢ ساعة لو مسجّل دخول، وتقدر تعملها أو ترجّعها بإيدك.
function cloudCard() {
  const box = h('section', { class: 'card' }, h('h2', {}, [icon('upload'), t('st.cloud_title')]));
  const line = h('p', { class: 'muted small', role: 'status' }); const act = h('div', { class: 'row gap wrap' });
  box.append(h('p', { class: 'muted small' }, 'النسخة بتتعمل لما تدوس الزرار — مفيش رفع تلقائي للسحابة، عشان مايحصلش إن نسخة فاضية تمسح اللي قبلها.'), line, act);
  (async () => {
    const B = await import('../../services/cloudBackup.js');
    if (!(await B.cloudAvailable())) { line.textContent = t('st.cloud_need_login'); act.append(h('a', { class: 'btn primary', href: '#/account' }, t('st.signin'))); return; }
    // آخر نسخة + عدّادها، وتحذير واضح لو النسخة فاضية أو أقدم من أسبوع أو مفيش نسخة خالص.
    const when = async () => {
      let ts = null; let sm = null;
      try { const r = await B.fetchBackup(); if (r) { ts = r.updated_at; sm = B.summary(r.data); } } catch { /* مش متاح */ }
      if (!ts) { try { ts = await kvGet('cloudBackupAt'); } catch { /* مفيش */ } }
      const old = ts ? (Date.now() - new Date(ts).getTime() > 7 * 864e5) : false;
      const empty = sm ? (!sm.lists && !sm.words) : false;
      let txt = ts ? t('st.cloud_last', { d: new Date(ts).toLocaleString(getLang() === 'ar' ? 'ar-EG' : getLang()) }) : t('st.cloud_none');
      if (sm) txt += ' · ' + arNum(sm.lists) + ' قايمة / ' + arNum(sm.words) + ' كلمة';
      if (empty) txt += ' — النسخة فاضية، محتاج تعمل نسخة جديدة';
      else if (old) txt += ' — أقدم من أسبوع';
      else if (!ts) txt += ' — محتاج تعمل نسخة';
      line.textContent = txt;
      line.style.color = (empty || old || !ts) ? '#b3261e' : '';
      box.style.borderColor = (empty || old || !ts) ? '#e8a13a' : '';
    };
    await when();
    const b1 = h('button', { class: 'btn primary', type: 'button', onclick: async () => { b1.disabled = true; try { const r = await B.backupNow(); await when(); toast(t('st.cloud_saved', { l: t('u.list', { n: r.lists }), w: t('u.word', { n: r.words }) }), 'success', 4000); } catch (e) { toast(e && e.message === 'empty_snapshot' ? 'مفيش كلمات على الجهاز ده تتحفظ في النسخة.' : t('st.cloud_save_fail'), 'error', 5000); } b1.disabled = false; } }, t('st.cloud_save_now'));
    const b2 = h('button', { class: 'btn', type: 'button', onclick: async () => {
      b2.disabled = true;
      try {
        const r = await B.fetchBackup(); if (!r) { toast(t('st.cloud_none'), 'error'); b2.disabled = false; return; }
        const sm = B.summary(r.data);
        const ok = await confirmDialog(t('st.cloud_restore_title'), t('st.cloud_restore_body', { l: arNum(sm.lists), w: arNum(sm.words), d: new Date(r.updated_at).toLocaleString(getLang() === 'ar' ? 'ar-EG' : getLang()) }), t('st.cloud_restore_btn'), true);
        if (ok) { await B.restoreFrom(r.data); toast(t('st.restored'), 'success', 2000); setTimeout(() => location.reload(), 900); }
      } catch (e) { toast(e && e.message === 'empty_backup' ? 'النسخة السحابية فاضية — مش هنمسح أي حاجة على جهازك.' : t('st.cloud_restore_fail'), 'error', 6000); }
      b2.disabled = false;
    } }, t('st.cloud_restore_mine'));
    act.append(b1, b2);
  })().catch(() => { line.textContent = t('st.cloud_unavailable'); });
  return box;
}
