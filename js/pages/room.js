// غرفة صوت: المكالمة بين الأجهزة مباشرة (WebRTC) + مستند مشترك يفتحه الكل في نفس الوقت.
// التحذيرات الأربعة بتظهر قبل الدخول، بكلام واضح مش هامش صغير.
import { icon } from '../../components/icons.js';
import { h, clear, notice, spinner } from '../dom.js';
import * as C from '../../services/community.js';
import { joinVoiceRoom } from '../../services/rtc.js';
import { FLAGS } from '../../services/flags.js';
import { toast } from '../../components/toast.js';
import { attachWordTools } from '../../components/wordTap.js';

const AUDIO = new Map(); // userId -> audio element

const WARNINGS = [
  'الصوت بينك وبين اللي في الغرفة على طول، جهاز لجهاز. مفيش سيرفر بيرحّل الصوت.',
  'محدش بيسجل المكالمة، لا إحنا ولا أي حد تاني.',
  'عناوين الـIP بتاعتكم ظاهرة لبعض، لأن الاتصال مباشر بين الأجهزة.',
  'على شبكات شغل أو موبايل مزنوقة، المكالمة ممكن متوصلش.',
  'عشان نوصّل المكالمة، التطبيق بيسأل سيرفر عناوين من جوجل شكل جهازك من برّه. السيرفر ده بيشوف العنوان العام بس، ومش شايل أي صوت.',
];

const cleanUp = () => { for (const a of AUDIO.values()) a.remove(); AUDIO.clear(); };
let active = null; // الغرفة المفتوحة، عشان نقفلها لو المستخدم خرج من الشاشة

export async function render(host, { params }) {
  const root = h('div', { class: 'room', dir: 'rtl', lang: 'ar' }); host.append(root);
  cleanUp();
  if (!FLAGS.voiceSessions) { root.append(notice('الغرف الصوتية متقفلة دلوقتي. بنجهز طريقة تخلي الصوت بينك وبين أصحابك على طول، من غير سيرفر في النص.')); return; }
  if (!C.signedIn()) { root.append(notice('الغرف لأصحابك في كلمة. اعمل حساب الأول.'), h('a', { class: 'btn primary', href: '#/friends' }, 'افتح حساب')); return; }
  const room = String((params && params.r) || '').trim();
  if (!room) { root.append(notice('اللينك ناقص كود الغرفة.')); return; }
  root.append(spinner('بنجهز الغرفة…'));
  let me;
  try { me = await C.myProfile(); } catch (e) { clear(root); root.append(notice('مش قادر أفتح حسابك: ' + ((e && e.message) || '').slice(0, 60), 'error')); return; }
  clear(root);

  const startBtn = h('button', { class: 'btn primary big', onclick: () => enter() }, [icon('users'), ' ادخل الغرفة بالصوت']);
  const gate = h('section', { class: 'card' },
    h('h2', { style: 'margin-top:0' }, 'قبل ما تدخل'),
    h('ul', { class: 'room-warn', style: 'margin:.4rem 0 .8rem; padding-inline-start:1.1rem' },
      ...WARNINGS.map((w) => h('li', { style: 'margin:.35rem 0' }, w))),
    startBtn,
    h('p', { class: 'muted small', style: 'margin-top:.6rem' }, 'لما تدوس، المتصفح هيطلب إذن الميكروفون. لو رفضت، تقدر تدخل تسمع بس.'));
  root.append(
    h('div', { class: 'row between wrap' }, h('h1', {}, [icon('users'), ' غرفة صوت']),
      h('a', { class: 'btn', href: '#/sessions' }, 'رجوع')),
    gate,
  );

  let ctrl = null;
  let live = null;
  let noMic = false; // لو الميكروفون اتقفل، الرسالة تفضل تقول كده حتى بعد ما الغرفة تتوصل

  function enter() {
    clear(root);
    const people = h('div', { class: 'row gap wrap' }, h('span', { class: 'badge' }, 'انت بس لسه'));
    const docTitle = h('div', { class: 'muted small' }, 'المستند المشترك');
    const docBody = h('div', { style: 'white-space:pre-wrap; max-height:40vh; overflow:auto; margin-top:.5rem' }, h('span', { class: 'muted small' }, 'اختار مستند، أو استنى حد يعرض واحد.'));
    attachWordTools(docBody); // اضغط مطوّل على أي كلمة في المستند تطلع معناها
    let applyingRemote = false;
    let lastSent = 0;
    const docPanel = h('div', { class: 'card', style: 'margin-top:.8rem' }, docTitle);
    const statusLine = h('p', { class: 'muted small' }, 'بنجهز الميكروفون…');
    const micBtn = h('button', { class: 'btn', onclick: () => {
      const muted = micBtn.dataset.muted === '1';
      micBtn.dataset.muted = muted ? '0' : '1';
      micBtn.textContent = muted ? 'اكتم الصوت' : 'شغّل الصوت';
      if (ctrl) ctrl.mute(!muted);
    } }, 'اكتم الصوت');
    micBtn.dataset.muted = '0';
    const hang = () => { try { if (active) active.leave(); } catch { /* اتقفل */ } active = null; cleanUp(); };
    const leaveBtn = h('button', { class: 'btn danger', onclick: () => { hang(); location.hash = '#/sessions'; } }, 'اخرج من الغرفة');
    const linkBtn = h('button', { class: 'btn', onclick: async () => { try { await navigator.clipboard.writeText(location.href); toast('لينك الغرفة اتنسخ.', 'success'); } catch { prompt('انسخ اللينك:', location.href); } } }, 'لينك الغرفة');
    const onGone = () => hang();
    window.addEventListener('pagehide', onGone);
    window.addEventListener('hashchange', onGone, { once: true });

    live = h('section', {},
      h('div', { class: 'row between wrap' }, h('h1', {}, [icon('users'), ' غرفة صوت']), h('div', { class: 'row gap' }, linkBtn, micBtn, leaveBtn)),
      notice('الصوت جهاز لجهاز، مفيش تسجيل، وعناوين الـIP ظاهرة لبعض. لو الشبكة مزنوقة المكالمة ممكن متوصلش.', 'warn'),
      statusLine,
      people,
      docPanel,
    );
    root.append(live);

    const drawPeers = (list) => {
      clear(people);
      people.append(h('span', { class: 'badge' }, list.length ? `${list.length + 1} في الغرفة` : 'انت بس لسه'));
      for (const p of list) {
        people.append(h('div', { class: 'card', style: 'padding:.5rem .7rem; min-width:7rem' },
          h('strong', {}, p.name || 'صاحبك'),
          h('div', { class: 'muted small' }, p.live ? 'متصل · بسمعه' : 'بيوصل…')));
      }
    };

    try {
      ctrl = joinVoiceRoom({
        room,
        me: me.id,
        name: me.display_name || me.username || '',
        onPeers: drawPeers,
        onStatus: (s) => {
          if (s === 'no-mic') { noMic = true; micBtn.disabled = true; micBtn.textContent = 'تسمع بس'; micBtn.dataset.muted = '1'; }
          statusLine.textContent = s === 'no-mic' ? 'مش قادر أوصل للميكروفون، فانت داخل تسمع بس. اسمح للمتصفح وجرب تاني لو عايز تتكلم.'
            : s === 'online' ? (noMic ? 'متصل بالغرفة · بتسمع بس (الميكروفون مقفول).' : 'متصل بالغرفة.')
            : s === 'offline' ? 'الاتصال بالغرفة اتقطع.' : 'بنجهز الاتصال…';
        },
        onData: (d) => {
          if (d.t === 'doc' && d.id) {
            docTitle.textContent = 'المستند المشترك: ' + (d.title || '');
            showDoc(d.id); // الأول المستند نفسه، وبعدين التنبيه: لو التنبيه فشل المستند يفتح برضه
            try { toast((d.name || 'حد في الغرفة') + ' عرض مستند.', 'info'); } catch { /* التنبيه مش أساسي */ }
          }
          if (d.t === 'pos' && typeof d.r === 'number') {
            const max = docBody.scrollHeight - docBody.clientHeight;
            if (max > 0) { applyingRemote = true; docBody.scrollTop = Math.max(0, Math.min(1, d.r)) * max; setTimeout(() => { applyingRemote = false; }, 150); }
          }
        },
        onRemoteStream: (id, stream) => {
          let a = AUDIO.get(id);
          if (!a) { a = h('audio', { autoplay: true, playsinline: true }); a.style.display = 'none'; document.body.append(a); AUDIO.set(id, a); }
          a.srcObject = stream;
          a.play().catch(() => toast('دوس على الشاشة عشان تسمع الصوت.', 'info'));
        },
      });
      active = ctrl;
    } catch (e) { statusLine.textContent = 'مش قادر أفتح الغرفة: ' + ((e && e.message) || '').slice(0, 60); return; }

    // المستند المشترك: أي حد يعرض مستند، الكل يشوفه، والسكرول بيمشي مع اللي بيحركه.
    async function showDoc(id) {
      docBody.textContent = 'بفتح…';
      try {
        const rows = await C.rest('GET', 'docs?select=id,title,body&id=eq.' + encodeURIComponent(id));
        const d = rows && rows[0];
        if (!d) { docBody.textContent = 'المستند مش موجود أو مش مسموح.'; return; }
        docTitle.textContent = 'المستند المشترك: ' + d.title;
        docBody.textContent = d.body || '(فاضي)';
      } catch { docBody.textContent = 'مش قادر أفتح المستند.'; }
    }

    docBody.addEventListener('scroll', () => {
      if (applyingRemote) return;
      const now = Date.now();
      if (now - lastSent < 400) return;
      lastSent = now;
      const max = docBody.scrollHeight - docBody.clientHeight;
      if (max > 40) ctrl.send({ t: 'pos', r: docBody.scrollTop / max });
    });

    C.myDocs().then((docs) => {
      if (!docs.length) { docPanel.append(h('p', { class: 'muted small' }, 'مفيش مستندات عندك. اعمل واحد من «نص» الأول.')); return; }
      const sel = h('select', { class: 'input' }, h('option', { value: '' }, 'اختار مستند…'), ...docs.map((d) => h('option', { value: d.id }, d.title)));
      const shareBtn = h('button', { class: 'btn primary', onclick: () => {
        const id = sel.value;
        if (!id) { toast('اختار مستند الأول.', 'info'); return; }
        ctrl.send({ t: 'doc', id, title: sel.options[sel.selectedIndex].textContent });
        showDoc(id);
      } }, 'اعرضه للكل');
      docPanel.append(h('div', { class: 'row gap', style: 'margin-top:.5rem' }, sel, shareBtn), docBody);
    }).catch(() => docPanel.append(h('p', { class: 'muted small' }, 'مش قادر أجيب المستندات دلوقتي.')));
  }
}
