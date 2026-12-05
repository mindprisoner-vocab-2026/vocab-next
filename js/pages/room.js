// غرفة صوت: المكالمة بين الأجهزة مباشرة (WebRTC) + مستند مشترك يفتحه الكل في نفس الوقت.
// التحذيرات الأربعة بتظهر قبل الدخول، بكلام واضح مش هامش صغير.
import { icon } from '../../components/icons.js';
import { h, clear, notice, spinner } from '../dom.js';
import * as C from '../../services/community.js';
import { joinVoiceRoom, checkRoom } from '../../services/rtc.js';
import { openLobby, CAP as PUB_CAP } from '../../services/lobby.js';
import { toast } from '../../components/toast.js';
import { t, uiDir, uiLang } from '../i18n.js';
import { attachWordTools } from '../../components/wordTap.js';

const AUDIO = new Map(); // userId -> audio element

const WARNINGS = () => ['rm.w1', 'rm.w2', 'rm.w3', 'rm.w4', 'rm.w5'].map((k) => t(k));

const cleanUp = () => { for (const a of AUDIO.values()) a.remove(); AUDIO.clear(); };
let active = null; // الغرفة المفتوحة، عشان نقفلها لو المستخدم خرج من الشاشة

export async function render(host, { params }) {
  const root = h('div', { class: 'room', dir: uiDir(), lang: uiLang() }); host.append(root);
  cleanUp();
  const room = String((params && params.r) || '').trim();
  if (!C.signedIn()) {
    // الرابط اللي يتفتح وهو مش مسجل: بنحفظ الروم ونرجّعه له بعد ما يسجل.
    if (room) { try { sessionStorage.setItem('kRoom', room); } catch { /* مش مشكلة */ } }
    root.append(notice(t('rm.need_account')), h('a', { class: 'btn primary', href: '#/friends' }, t('rm.open_account'))); return;
  }
  if (!room) { root.append(notice(t('rm.no_code'))); return; }
  root.append(spinner(t('rm.preparing')));
  let me;
  try { me = await C.myProfile(); } catch (e) { clear(root); root.append(notice(t('rm.acct_fail', { m: ((e && e.message) || '').slice(0, 60) }), 'error')); return; }
  clear(root);
  // مفتاح القناة من السيرفر: من غير حساب مسجل مفيش مفتاح، فمفيش دخول للروم.
  let access = ''; let roomKey = '';
  try { access = await C.accessToken(); roomKey = await C.rpc('room_token', { p_room: room }); }
  catch (e) { clear(root); root.append(notice(t('rm.need_account'), 'error'), h('a', { class: 'btn primary', href: '#/friends' }, t('rm.open_account'))); return; }
  if (!roomKey) { clear(root); root.append(notice(t('rm.open_fail', { m: 'no_room_key' }), 'error')); return; }

  const startBtn = h('button', { class: 'btn primary big', onclick: () => enter() }, [icon('users'), ' ' + t('rm.enter').trim()]);
  const checkLine = h('p', { class: 'muted small', role: 'status' }, t('rm.check_idle'));
  const checkBtn = h('button', { class: 'btn', type: 'button' }, t('rm.check'));
  checkBtn.addEventListener('click', async () => {
    checkBtn.disabled = true; checkLine.textContent = t('rm.check_try');
    const r = await checkRoom({ room, me: me.id, token: access, roomKey });
    checkBtn.disabled = false;
    checkLine.textContent = r === 'ok' ? t('rm.check_ok') : t('rm.check_fail');
  });
  const gate = h('section', { class: 'card' },
    h('h2', { style: 'margin-top:0' }, t('rm.before')),
    h('ul', { class: 'room-warn', style: 'margin:.4rem 0 .8rem; padding-inline-start:1.1rem' },
      ...WARNINGS().map((w) => h('li', { style: 'margin:.35rem 0' }, w))),
    checkBtn, checkLine,
    startBtn,
    h('p', { class: 'muted small', style: 'margin-top:.6rem' }, t('rm.mic_ask')));
  root.append(
    h('div', { class: 'row between wrap' }, h('h1', {}, [icon('users'), ' ' + t('rm.title').trim()]),
      h('a', { class: 'btn', href: '#/friends' }, t('rm.back'))),
    gate,
  );

  let ctrl = null;
  let live = null;
  let noMic = false; // لو الميكروفون اتقفل، الرسالة تفضل تقول كده حتى بعد ما الغرفة تتوصل

  function enter() {
    clear(root);
    const people = h('div', { class: 'row gap wrap' }, h('span', { class: 'badge' }, t('rm.only_you')));
    const docTitle = h('div', { class: 'muted small' }, t('rm.shared_doc'));
    const docBody = h('div', { style: 'white-space:pre-wrap; max-height:40vh; overflow:auto; margin-top:.5rem' }, h('span', { class: 'muted small' }, t('rm.pick_or_wait')));
    attachWordTools(docBody); // اضغط مطوّل على أي كلمة في المستند تطلع معناها
    let applyingRemote = false;
    let lastSent = 0;
    const docPanel = h('div', { class: 'card', style: 'margin-top:.8rem' }, docTitle);
    const statusLine = h('p', { class: 'muted small' }, t('rm.prep_mic'));
    const micBtn = h('button', { class: 'btn', onclick: () => {
      const muted = micBtn.dataset.muted === '1';
      micBtn.dataset.muted = muted ? '0' : '1';
      micBtn.textContent = muted ? t('rm.mute') : t('rm.unmute');
      if (ctrl) ctrl.mute(!muted);
    } }, t('rm.mute'));
    micBtn.dataset.muted = '0';
    let pubStop = null; // بتتظبط لما الغرفة تبقى عامة، عشان الإعلان يتشال مع الخروج
    const hang = () => { try { if (pubStop) pubStop(); } catch { /* اتقفل */ } try { if (active) active.leave(); } catch { /* اتقفل */ } active = null; cleanUp(); };
    const leaveBtn = h('button', { class: 'btn danger', onclick: () => { hang(); location.hash = '#/friends'; } }, t('rm.leave'));
    const linkBtn = h('button', { class: 'btn', onclick: async () => { try { await navigator.clipboard.writeText(location.href); toast(t('rm.link_copied'), 'success'); } catch { prompt(t('rm.copy_prompt'), location.href); } } }, t('rm.link'));
    // ---- الشات: رسايل نصية ورسايل صوتية على نفس قناة الغرفة (مفيش سيرفر زيادة ومفيش تسجيل عند حد) ----
    const myName = me.display_name || me.username || '';
    const chatList = h('div', { class: 'room-chat', role: 'log', 'aria-live': 'polite' });
    const chatIn = h('textarea', { class: 'input', rows: '1', placeholder: t('rm.chat_ph'), 'aria-label': t('rm.chat_ph'), style: 'min-height:42px;resize:vertical' });
    const vnBtn = h('button', { class: 'btn', type: 'button' }, t('rm.vn_record'));
    const sendBtn = h('button', { class: 'btn primary', type: 'button', onclick: () => sendChat() }, t('rm.send'));
    const chatPanel = h('div', { class: 'card', style: 'margin-top:.8rem' },
      h('strong', {}, t('rm.chat')),
      chatList,
      h('div', { class: 'row gap', style: 'margin-top:.5rem;align-items:flex-start' }, chatIn, vnBtn, sendBtn));
    const atBottom = () => { try { chatList.scrollTop = chatList.scrollHeight; } catch { /* مش مشكلة */ } };
    const bubble = (who, mine) => h('div', { class: 'room-msg' + (mine ? ' mine' : '') }, h('span', { class: 'room-who' }, who || t('rm.friend')));
    function sendChat() {
      const text = String(chatIn.value || '').trim();
      if (!text || !ctrl) return;
      const id = 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
      addText({ from: me.id, name: myName, text, at: Date.now() });
      ctrl.send({ t: 'chat', id, text: text.slice(0, 800), at: Date.now() });
      chatIn.value = '';
    }
    function addText(m) {
      const b = bubble(m.name, m.from === me.id);
      b.append(h('div', { dir: 'auto' }, String(m.text || '').slice(0, 800)));
      chatList.append(b); atBottom();
    }
    function addVoice(m) {
      const b = bubble(m.name, m.from === me.id);
      const a = h('audio', { controls: true, preload: 'none' });
      a.src = 'data:' + (m.mime || 'audio/webm') + ';base64,' + m.data;
      b.append(a, h('div', { class: 'muted small' }, String(m.dur || 0) + 's'));
      chatList.append(b); atBottom();
    }
    chatIn.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendChat(); } });
    // رسالة صوتية: من 1 لـ60 ثانية، بتتبعت على نفس القناة، ومفيش أي تسجيل بيتخزن عند حد.
    let rec = null; let chunks = []; let recAt = 0; let recTimer = 0;
    const toB64 = (blob) => new Promise((res) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result || '').split(',')[1] || ''); fr.readAsDataURL(blob); });
    async function toggleRec() {
      if (rec && rec.state === 'recording') { rec.stop(); return; }
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !window.MediaRecorder) { toast(t('rm.vn_fail'), 'error'); return; }
      let stream = null;
      try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch { toast(t('rm.vn_denied'), 'error'); return; }
      chunks = []; recAt = Date.now();
      try { rec = new MediaRecorder(stream, { audioBitsPerSecond: 16000 }); } catch { rec = new MediaRecorder(stream); }
      rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
      rec.onstop = async () => {
        clearTimeout(recTimer);
        vnBtn.textContent = t('rm.vn_record'); vnBtn.disabled = false;
        try { stream.getTracks().forEach((tr) => tr.stop()); } catch { /* مقفول */ }
        const dur = Math.max(1, Math.min(60, Math.round((Date.now() - recAt) / 1000)));
        const blob = new Blob(chunks, { type: rec.mimeType || 'audio/webm' });
        if (!blob.size) return;
        if (blob.size > 180000) { toast(t('rm.vn_too_big'), 'info'); return; }
        const data = await toB64(blob);
        if (!data || !ctrl) return;
        const id = 'v' + Date.now().toString(36);
        addVoice({ from: me.id, name: myName, dur, mime: blob.type, data, at: Date.now() });
        ctrl.send({ t: 'vn', id, dur, mime: blob.type, data, at: Date.now() });
      };
      rec.start(); vnBtn.textContent = t('rm.vn_stop'); vnBtn.disabled = true;
      recTimer = setTimeout(() => { if (rec && rec.state === 'recording') rec.stop(); }, 60000);
    }
    vnBtn.addEventListener('click', toggleRec);
    // ---- غرفة عامة: بتعلن نفسها في قناة lobby، وأي حد عنده حساب يقدر يسمع ----
    let pub = null;
    const pubWarn = h('div', { class: 'notice', hidden: true }, t('rm.pub_warn'));
    const pubLine = h('p', { class: 'muted small', role: 'status' }, t('rm.pub_hint'));
    const pubBtn = h('button', { class: 'btn', type: 'button' }, t('rm.pub_make'));
    const stopPub = () => {
      if (pub) { try { pub.stop(); } catch { /* اتقفل */ } pub = null; }
      pubStop = null; pubWarn.hidden = true;
      pubBtn.textContent = t('rm.pub_make'); pubBtn.classList.remove('danger');
      pubLine.textContent = t('rm.pub_hint');
    };
    pubBtn.addEventListener('click', async () => {
      if (pub) { stopPub(); return; }
      // مفتاح قناة lobby غير مفتاح الغرفة نفسها — كل واحدة ليها توكنها.
      let lk = '';
      try { lk = await C.rpc('room_token', { p_room: 'lobby' }); } catch { pubLine.textContent = t('rm.pub_fail'); return; }
      pub = openLobby({
        token: access,
        roomKey: lk,
        room: { slug: room, name: t('rm.pub_name', { n: myName || t('rm.friend') }), owner: myName || '', count: (ctrl ? ctrl.peers().length : 0) + 1 },
        onStatus: (s) => { if (s === 'denied' || s === 'fail') { stopPub(); pubLine.textContent = t('rm.pub_fail'); } },
      });
      pubStop = stopPub;
      pubWarn.hidden = false;
      pubBtn.textContent = t('rm.pub_stop');
      pubBtn.classList.add('danger');
      pubLine.textContent = t('rm.pub_on');
    });
    const publicPanel = h('div', { class: 'card', style: 'margin-top:.8rem' },
      h('strong', {}, t('rm.pub_title')), pubLine,
      h('div', { class: 'row gap wrap', style: 'margin-top:.4rem' }, pubBtn, h('a', { class: 'btn', href: '#/rooms' }, t('rm.pub_browse'))),
      pubWarn);

    const onGone = () => hang();
    window.addEventListener('pagehide', onGone);
    window.addEventListener('hashchange', onGone, { once: true });

    live = h('section', {},
      h('div', { class: 'row between wrap' }, h('h1', {}, [icon('users'), ' ' + t('rm.title').trim()]), h('div', { class: 'row gap' }, linkBtn, micBtn, leaveBtn)),
      notice(t('rm.warn_short'), 'warn'),
      statusLine,
      people,
      publicPanel,
      docPanel,
      chatPanel,
    );
    root.append(live);

    const drawPeers = (list) => {
      clear(people);
      people.append(h('span', { class: 'badge' }, list.length ? t('rm.in_room', { n: list.length + 1 }) : t('rm.only_you')));
      for (const p of list) {
        people.append(h('div', { class: 'card', style: 'padding:.5rem .7rem; min-width:7rem' },
          h('strong', {}, p.name || t('rm.friend')),
          h('div', { class: 'muted small' }, p.live ? t('rm.connected') : t('rm.connecting_peer'))));
      }
      // الغرفة العامة: العدد في القايمة بيتحدّث، والسقف ١٢ — لو زاد بنخرج بكلام واضح.
      if (pub) { try { pub.update({ count: list.length + 1 }); } catch { /* عرض بس */ } }
      if (list.length + 1 > PUB_CAP) {
        toast(t('rm.pub_full_warn', { n: list.length + 1 }), 'error');
        hang();
        location.hash = '#/rooms';
      }
    };

    try {
      ctrl = joinVoiceRoom({
        room,
        me: me.id,
        name: me.display_name || me.username || '',
        token: access,
        roomKey,
        onPeers: drawPeers,
        onStatus: (s) => {
          if (s === 'no-mic') { noMic = true; micBtn.disabled = true; micBtn.textContent = t('rm.listen_only'); micBtn.dataset.muted = '1'; }
          statusLine.textContent = s === 'denied' ? t('rm.s_denied')
            : s === 'no-mic' ? t('rm.s_nomic')
            : s === 'online' ? (noMic ? t('rm.s_online_nomic') : t('rm.s_online'))
            : s === 'offline' ? t('rm.s_offline') : t('rm.s_connecting');
        },
        onData: (d) => {
          if (d.t === 'doc' && d.id) {
            docTitle.textContent = t('rm.shared_doc_t', { t: d.title || '' });
            showDoc(d.id); // الأول المستند نفسه، وبعدين التنبيه: لو التنبيه فشل المستند يفتح برضه
            try { toast(t('rm.shared_toast', { who: d.name || t('rm.someone') }), 'info'); } catch { /* التنبيه مش أساسي */ }
          }
          if (d.t === 'chat' && typeof d.text === 'string') addText(d);
          if (d.t === 'vn' && typeof d.data === 'string') addVoice(d);
          if (d.t === 'pos' && typeof d.r === 'number') {
            const max = docBody.scrollHeight - docBody.clientHeight;
            if (max > 0) { applyingRemote = true; docBody.scrollTop = Math.max(0, Math.min(1, d.r)) * max; setTimeout(() => { applyingRemote = false; }, 150); }
          }
        },
        onRemoteStream: (id, stream) => {
          let a = AUDIO.get(id);
          if (!a) { a = h('audio', { autoplay: true, playsinline: true }); a.style.display = 'none'; document.body.append(a); AUDIO.set(id, a); }
          a.srcObject = stream;
          a.play().catch(() => toast(t('rm.tap_audio'), 'info'));
        },
      });
      active = ctrl;
    } catch (e) { statusLine.textContent = t('rm.open_fail', { m: ((e && e.message) || '').slice(0, 60) }); return; }

    // المستند المشترك: أي حد يعرض مستند، الكل يشوفه، والسكرول بيمشي مع اللي بيحركه.
    async function showDoc(id) {
      docBody.textContent = t('rm.opening');
      try {
        const rows = await C.rest('GET', 'docs?select=id,title,body&id=eq.' + encodeURIComponent(id));
        const d = rows && rows[0];
        if (!d) { docBody.textContent = t('rm.doc_missing'); return; }
        docTitle.textContent = t('rm.shared_doc_t', { t: d.title });
        docBody.textContent = d.body || t('rm.doc_empty');
      } catch { docBody.textContent = t('rm.doc_fail'); }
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
      if (!docs.length) { docPanel.append(h('p', { class: 'muted small' }, t('rm.no_docs'))); return; }
      const sel = h('select', { class: 'input' }, h('option', { value: '' }, t('rm.pick_doc')), ...docs.map((d) => h('option', { value: d.id }, d.title)));
      const shareBtn = h('button', { class: 'btn primary', onclick: () => {
        const id = sel.value;
        if (!id) { toast(t('rm.pick_first'), 'info'); return; }
        ctrl.send({ t: 'doc', id, title: sel.options[sel.selectedIndex].textContent });
        showDoc(id);
      } }, t('rm.share'));
      docPanel.append(h('div', { class: 'row gap', style: 'margin-top:.5rem' }, sel, shareBtn), docBody);
    }).catch(() => docPanel.append(h('p', { class: 'muted small' }, t('rm.docs_fail'))));
  }
}
