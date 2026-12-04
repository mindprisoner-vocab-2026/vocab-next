import { t, LANGS, getLang, setLang } from '../i18n.js';
import { speak } from '../../services/speechService.js';
import { arNum } from '../utils.js';
import { icon } from '../../components/icons.js';
import { h, notice } from '../dom.js';
import { getSettings, saveSettings, exportAll, importAll, validateBackup, resetAll, getLists, termsOfLists, getWord, kvGet, kvSet } from '../store.js';
import { downloadText, todayKey } from '../utils.js';
import { confirmDialog } from '../../components/modal.js';
import { toast } from '../../components/toast.js';
import { applyTheme } from '../app.js';
import { WHATS_NEW } from '../../services/features.js';

// A backup nobody takes is the same as no backup, so the page always says when the last one was.
let lastAt = null;
function lastLine() {
  if (!lastAt) return 'لسه معملتش نسخة احتياطية. لو مسحت بيانات المتصفح أو غيرت تليفونك، كلماتك تضيع.';
  const days = Math.floor((Date.now() - lastAt) / 864e5);
  return days <= 0 ? 'آخر نسخة اتعملت النهاردة.' : days === 1 ? 'آخر نسخة اتعملت إمبارح.' : 'آخر نسخة اتعملت من ' + arNum(days) + ' يوم.';
}
export async function render(host) {
  try { lastAt = (await kvGet('lastBackup')) || null; } catch { lastAt = null; }
  const s = await getSettings(); const msg = h('div', {});
  const field = (label, key, ph) => { const i = h('input', { class: 'input', type: 'url', value: s[key], placeholder: ph, 'aria-label': label }); i.addEventListener('change', () => { saveSettings({ [key]: i.value.trim() }); toast('اتحفظ.', 'success'); }); return h('label', {}, label, i); };
  const file = h('input', { type: 'file', accept: 'application/json,.json', class: 'visually-hidden', id: 'restore-input' });
  file.addEventListener('change', async () => {
    const f = file.files[0]; if (!f) return; h; msg.replaceChildren();
    try {
      const obj = JSON.parse(await f.text()); const info = validateBackup(obj);
      const ok = await confirmDialog('تستبدل كل البيانات؟', `النسخة دي فيها ${arNum(info.words)} كلمة و${arNum(info.lists)} قايمة و${arNum(info.results)} نتيجة. لما ترجّعها، كل اللي على الجهاز ده بيتشال ويتحط مكانه اللي في النسخة. مش هينفع ترجّع اللي اتشال.`, 'استبدل البيانات', true);
      if (!ok) return; await importAll(obj); applyTheme(); msg.append(notice([icon('check'), 'النسخة رجعت.'], 'success')); toast('النسخة رجعت.', 'success');
    } catch (e) { msg.append(notice(e.message?.startsWith('الملف ده') || e.message?.startsWith('نسخة احتياطية') ? e.message : 'مش قادر أقرا الملف ده. اختار ملف JSON اللي نزّلته من التطبيق.', 'error')); }
    file.value = '';
  });
  const accentSel = h('select', { class: 'input', 'aria-label': 'لهجة النطق', onchange: async (e) => { await saveSettings({ accent: e.target.value }); speak('hello', e.target.value, {}); } }, [['us', 'أمريكي'], ['uk', 'بريطاني'], ['au', 'أسترالي']].map(([v, l]) => h('option', { value: v, selected: (s.accent || 'us') === v }, l)));
  const thr = h('input', { class: 'input', type: 'number', min: 1, max: 10, value: s.learnThreshold, 'aria-label': 'إجابات صح متتالية عشان الكلمة تتحسب متعلمة', onchange: (e) => saveSettings({ learnThreshold: Math.max(1, +e.target.value || 3) }) });
  const wc = s.wotd || { on: false, time: '09:00' }; const wmsg = h('p', { class: 'muted small', role: 'status' });
  const wTime = h('input', { class: 'input', type: 'time', lang: 'ar-EG', value: wc.time || '09:00', 'aria-label': 'وقت التنبيه', onchange: async (e) => { const cur = (await getSettings()).wotd || {}; await saveSettings({ wotd: { ...cur, time: e.target.value || '09:00', lastFired: '' } }); } });
  const wOn = h('input', { type: 'checkbox', checked: !!wc.on, 'aria-label': 'تنبيه كلمة اليوم', onchange: async (e) => {
    const cur = (await getSettings()).wotd || {}; let on = e.target.checked; wmsg.textContent = '';
    if (on) {
      if (!('Notification' in window)) { wmsg.textContent = 'المتصفح ده مفيهوش إشعارات. هتشوف الكلمة في الصفحة الرئيسية برضه.'; }
      else if (Notification.permission === 'default') { try { await Notification.requestPermission(); } catch { /* ignore */ } }
      if ('Notification' in window && Notification.permission === 'denied') { wmsg.textContent = 'الإشعارات مقفولة من إعدادات المتصفح. هيظهر تنبيه جوه التطبيق بدلها.'; }
    }
    await saveSettings({ wotd: { ...cur, on, time: wTime.value || '09:00', lastFired: '' } });
  } });
  // خانة الوقت برّه الـlabel: قبل كده الدوس على الوقت كان بيقلب التنبيه نفسه على/أوف.
  const wotdRow = h('div', {}, h('div', { class: 'row gap wrap' }, h('label', { class: 'row gap grow' }, wOn, ' إشعار كل يوم الساعة '), wTime), wmsg);
  const reminders = h('div', {}); (async () => { const { scheduleCard } = await import('./review.js'); const { getLists } = await import('../store.js'); reminders.append(await scheduleCard(await getLists(), await getSettings())); })();
  const tipsOn = h('input', { type: 'checkbox', checked: s.tips !== false, 'aria-label': 'نصيحة واحدة في اليوم', onchange: async (e) => { await saveSettings({ tips: e.target.checked }); toast(e.target.checked ? 'النصايح رجعت.' : 'النصايح اتقفلت.', 'success', 1400); } });
  // قايمة قصيرة بآخر التغييرات: الموقع بيتغير كل يوم، وده أرخص حاجة بتبني ثقة.
  const whatsNew = () => {
    const box = h('details', { class: 'card' }, h('summary', {}, [icon('sparkles'), 'جديد في التطبيق']));
    box.append(h('p', { class: 'muted small' }, 'آخر التغييرات اللي وصلت للموقع، الأحدث فوق.'));
    for (const it of WHATS_NEW) box.append(h('div', { class: 'whats-row' }, h('span', { class: 'whats-date muted small' }, it.d), h('span', { class: 'grow' }, it.t)));
    return box;
  };
  const mig = h('section', { class: 'card', dir: 'rtl', hidden: true });
  import('../../services/migrate.js').then(async (M) => { const sum = await M.readOldSummary().catch(() => null); if (!sum || !(sum.words || sum.lists)) return; mig.hidden = false;
    mig.append(h('h2', {}, 'انقل كلماتك من الموقع القديم'), h('p', { class: 'muted' }, `لقيت في الموقع القديم على الجهاز ده: ${arNum(sum.lists)} قايمة و${arNum(sum.words)} كلمة. النقل نسخ بس: القديم مش بيتغير ولا بيتمسح، واللي عندك هنا مش بيتبدل.`),
      h('button', { class: 'btn primary', onclick: async (e) => { e.target.disabled = true; try { const n = await M.copyFromOld(); toast(n ? 'اتنقل. افتح قوايمك.' : 'مفيش حاجة جديدة تتنقل.', 'success'); } catch { toast('معرفتش أنقل. جرب تاني.', 'error'); } e.target.disabled = false; } }, 'انقل دلوقتي')); }).catch(() => {});
  const shareBtn = h('button', { class: 'btn', type: 'button', style: 'display:none', onclick: async () => {
    try {
      const text = await exportAll(); const fname = `vocab-backup-${todayKey()}.json`;
      const f = new File([text], fname, { type: 'application/json' });
      if (navigator.canShare && navigator.canShare({ files: [f] })) {
        await navigator.share({ files: [f], title: 'نسخة كلمة' });
        await kvSet('lastBackup', Date.now()); lastAt = Date.now();
        const el = document.getElementById('last-backup'); if (el) el.textContent = lastLine();
        toast('النسخة اتبعتت. احتفظ بيها في واتساب أو درايف.', 'success', 5000);
      } else { downloadText(fname, text); toast('النسخة اتنزلت.', 'success'); }
    } catch (e) {
      if (e && e.name === 'AbortError') return;
      // sharing is not available here: download the same file instead of leaving him with nothing
      try {
        downloadText(`vocab-backup-${todayKey()}.json`, await exportAll());
        await kvSet('lastBackup', Date.now()); lastAt = Date.now();
        const el = document.getElementById('last-backup'); if (el) el.textContent = lastLine();
        toast('المشاركة مش شغالة هنا، فالنسخة اتنزلت على الجهاز.', 'success', 5000);
      } catch { toast('معرفتش أعمل النسخة. جرّب تاني.', 'error'); }
    }
  } }, [icon('share'), 'شارك النسخة']);
  try { if (navigator.canShare && navigator.canShare({ files: [new File(['{}'], 'a.json', { type: 'application/json' })] })) shareBtn.style.display = ''; } catch { /* old browser: keep it hidden */ }
    host.append(h('h1', {}, [icon('settings'), 'الإعدادات والنسخ الاحتياطي']), mig,
    h('section', { class: 'card' }, h('h2', {}, 'الصوت والألوان'), h('label', {}, 'لهجة النطق', accentSel),
      h('p', { class: 'muted small' }, 'الثيمات وألوانك انت والخط وحجم الكتابة والزوايا والمسافات: كلها في لوحة واحدة من الزر اللي تحت أو من أيقونة الألوان اللي فوق.'), h('button', { class: 'btn primary', type: 'button', onclick: () => document.getElementById('theme-btn')?.click() }, [icon('palette'), 'افتح المظهر'])),
    h('section', { class: 'card' }, h('h2', {}, [icon('bell'), 'كلمة اليوم']), h('p', { class: 'muted' }, 'كلمة من قوايمك كل يوم في الصفحة الرئيسية. وتقدر كمان يوصلك إشعار بيها (بيظهر والتطبيق مفتوح أو شغال في الخلفية على تليفونك).'), wotdRow),
  h('section', { class: 'card' }, h('h2', {}, 'نسخة احتياطية / استرجاع'), h('p', { class: 'muted' }, 'كل حاجة على الجهاز ده. نزّل ملف JSON تحتفظ بنسخة أو تنقل بيها لجهاز تاني.'),
      h('p', { class: 'muted small', id: 'last-backup' }, lastLine()), h('div', { class: 'row gap wrap' }, h('button', { class: 'btn primary', onclick: async () => { downloadText(`vocab-backup-${todayKey()}.json`, await exportAll()); await kvSet('lastBackup', Date.now()); lastAt = Date.now(); const el = document.getElementById('last-backup'); if (el) el.textContent = lastLine(); toast('النسخة اتنزلت. احتفظ بالملف في مكان آمن (درايف أو واتساب لنفسك).', 'success', 5000); } }, [icon('download'), 'نزّل نسخة (JSON)']), shareBtn,
        h('button', { class: 'btn', onclick: async () => { try { downloadText(`kalima-words-${todayKey()}.csv`, await wordsCsv()); toast('ملف الكلمات اتنزل. يفتح في Excel أو Anki.', 'success'); } catch (e) { toast('معرفتش أعمل الملف: ' + (e.message || ''), 'error'); } } }, [icon('download'), 'نزّل الكلمات (CSV/Anki)']),
        h('label', { class: 'btn', for: 'restore-input', role: 'button', tabindex: 0 }, [icon('upload'), 'استرجع من ملف']), file), msg),
    reminders, cloudCard(),
    h('section', { class: 'card' }, h('h2', {}, [icon('sparkles'), 'نصايح يومية']), h('p', { class: 'muted small' }, 'نصيحة واحدة بس في اليوم، تظهر في الصفحة الرئيسية وتختفي لوحدها لبكرة.'), h('label', { class: 'row gap' }, tipsOn, ' نصيحة واحدة في اليوم')),
    whatsNew(),
    h('details', { class: 'card' }, h('summary', {}, 'إعدادات متقدمة (تقدر تتجاهلها)'), h('label', {}, 'عدد الإجابات الصح على التوالي علشان الكلمة تتحسب متعلمة', thr)),
    h('section', { class: 'card' }, h('h2', {}, [icon('image'), 'معرض الصور']), h('p', { class: 'muted small' }, 'تصفّح كل صور المكتبة وعلّم أي صورة مش مناسبة عشان تتشال من التطبيق.'), h('a', { class: 'btn primary', href: '#/gallery' }, 'افتح المعرض')),
    imageSources(),
    h('section', { class: 'card' }, h('h2', {}, t('settings.language')), h('div', { class: 'row gap wrap', role: 'radiogroup', 'aria-label': t('settings.language') }, LANGS.map((l) => h('button', { class: 'btn' + (l.id === getLang() ? ' primary' : ''), type: 'button', role: 'radio', 'aria-checked': String(l.id === getLang()), lang: l.id, dir: l.dir, onclick: () => setLang(l.id) }, l.name))), h('p', { class: 'muted small' }, t('settings.language.note'))),
    h('section', { class: 'card' }, h('h2', {}, 'قانوني'), h('p', { class: 'small' }, h('a', { href: './privacy.html', target: '_blank', rel: 'noopener' }, 'سياسة الخصوصية'), ' · ', h('a', { href: './terms.html', target: '_blank', rel: 'noopener' }, 'الشروط والأحكام'), h('span', { class: 'muted' }, ' (عربي · English · Deutsch · Français)'))),
    h('section', { class: 'card' }, h('h2', {}, 'منطقة الخطر'), h('button', { class: 'btn danger-outline', onclick: async () => { if (await confirmDialog('تمسح كل حاجة؟', 'كل القوايم والكلمات والملاحظات والإحصائيات على الجهاز ده هتتمسح. نزّل نسخة احتياطية الأول لو مش متأكد.', 'امسح الكل', true)) { await resetAll(); toast('كل البيانات اتمسحت.'); } } }, [icon('trash'), 'امسح كل البيانات'])));
}

// مصادر الصور: بتقرا من نفس بيانات المكتبة (المصور + الترخيص + اللينك). مطلوبة قانونيًا لتراخيص CC BY / CC BY-SA.
function imageSources() {
  const d = h('details', { class: 'card img-sources' }, h('summary', {}, 'مصادر الصور'));
  let done = false;
  d.addEventListener('toggle', async () => {
    if (!d.open || done) return; done = true;
    const { IMAGE_MANIFEST } = await import('../../data/photoMap.js');
    const row = (e) => h('li', { class: 'img-src-row' },
      h('img', { src: new URL('../../assets/words/' + e.file, import.meta.url).href, alt: 'صورة ' + e.word, loading: 'lazy', width: 64, height: 64 }),
      h('div', {}, h('b', { dir: 'ltr' }, e.word), h('div', { class: 'muted small', dir: 'ltr' }, (e.author_clean || '') + ' · ' + (e.license || '')),
        h('div', { class: 'small' }, e.license_url ? h('a', { href: e.license_url, target: '_blank', rel: 'noopener noreferrer' }, 'الترخيص') : null, ' ', h('a', { href: e.source_page, target: '_blank', rel: 'noopener noreferrer' }, 'صفحة الصورة'))));
    const fresh = IMAGE_MANIFEST.filter((e) => e.set === 'new'), old = IMAGE_MANIFEST.filter((e) => e.set !== 'new');
    d.append(h('p', { class: 'muted small' }, 'كل صور الكلمات محفوظة جوه التطبيق من ويكيميديا كومنز. مفيش أي صورة بتتحمل من النت. ' + IMAGE_MANIFEST.length + ' صورة.'),
      h('h3', {}, 'الصور الجديدة (' + fresh.length + ')'), h('ul', { class: 'img-src-list' }, fresh.map(row)),
      h('h3', {}, 'باقي الصور (' + old.length + ')'), h('ul', { class: 'img-src-list' }, old.map(row)));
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

// نسخة في الحساب: بتتعمل لوحدها كل ١٢ ساعة لو مسجّل دخول، وتقدر تعملها أو ترجّعها بإيدك.
function cloudCard() {
  const box = h('section', { class: 'card' }, h('h2', {}, [icon('upload'), 'نسخة في حسابك']));
  const line = h('p', { class: 'muted small', role: 'status' }); const act = h('div', { class: 'row gap wrap' });
  box.append(h('p', { class: 'muted small' }, 'قوايمك وحالة كلماتك وملاحظاتك بتتحفظ في حسابك (مجانًا) وتقدر ترجّعها لو غيرت التليفون. معاني الكلمات بتتنزّل تاني لوحدها.'), line, act);
  (async () => {
    const B = await import('../../services/cloudBackup.js');
    if (!(await B.cloudAvailable())) { line.textContent = 'لازم تسجّل دخول الأول.'; act.append(h('a', { class: 'btn primary', href: '#/account' }, 'سجّل دخول')); return; }
    const when = async () => { let t = null; try { t = await B.backupTime(); } catch { t = await kvGet('cloudBackupAt'); } line.textContent = t ? 'آخر نسخة في حسابك: ' + new Date(t).toLocaleString('ar-EG') + '. بتتجدد لوحدها كل ١٢ ساعة.' : 'لسه مفيش نسخة في حسابك.'; };
    await when();
    const b1 = h('button', { class: 'btn primary', type: 'button', onclick: async () => { b1.disabled = true; try { const r = await B.backupNow(); await when(); toast('اتحفظت نسخة: ' + arNum(r.lists) + ' قايمة و' + arNum(r.words) + ' كلمة.', 'success', 4000); } catch { toast('معرفتش أحفظ. اتأكد إن النت شغال وجرّب تاني.', 'error'); } b1.disabled = false; } }, 'احفظ نسخة دلوقتي');
    const b2 = h('button', { class: 'btn', type: 'button', onclick: async () => {
      b2.disabled = true;
      try {
        const r = await B.fetchBackup(); if (!r) { toast('مفيش نسخة في حسابك لسه.', 'error'); b2.disabled = false; return; }
        const sm = B.summary(r.data);
        const ok = await confirmDialog('ترجّع النسخة؟', `النسخة فيها ${arNum(sm.lists)} قايمة و${arNum(sm.words)} كلمة، واتحفظت ${new Date(r.updated_at).toLocaleString('ar-EG')}. القوايم وحالة الكلمات اللي على الجهاز ده هتتبدل بيها.`, 'رجّع النسخة', true);
        if (ok) { await B.restoreFrom(r.data); toast('النسخة رجعت.', 'success', 2000); setTimeout(() => location.reload(), 900); }
      } catch { toast('معرفتش أرجّع النسخة. جرّب تاني.', 'error'); }
      b2.disabled = false;
    } }, 'رجّع من حسابي');
    act.append(b1, b2);
  })().catch(() => { line.textContent = 'مش قادر أحمّل النسخ دلوقتي.'; });
  return box;
}
