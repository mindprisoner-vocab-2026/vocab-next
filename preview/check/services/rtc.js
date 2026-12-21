// مكالمة صوتية بين الأجهزة مباشرة (WebRTC mesh) من غير أي سيرفر صوت في النص.
// التنسيق (الإشارات: عرض/رد/عناوين الاتصال) بيمشي على قناة Supabase Realtime بتاعتنا،
// ومحدش بيسمع الصوت غير الأجهزة اللي في الغرفة. مفيش تسجيل ومفيش سيرفر بيرحّل الصوت.
// STUN بس (للعثور على العنوان العام) ومالوش أي علاقة بالصوت: هو بيقول للجهاز عنوانه من بره.
// من غير TURN، فبعض الشبكات (شغل/بيانات موبايل متقفلة) المكالمة مش هتوصل فيها.
// العنوان والمفتاح المنشور مكررين هنا من community.js عن قصد ومؤقتًا، عشان الموديول يفضل مستقل
// وما احتاجش ألمس community.js في ديبلوي واجهة الويب. **لازم يتوحدوا مع communityConfig()
// في أول ديبلوي كامل بعد ما الـ vault يرجع** — مينفعش يفضلوا مصدرين للحقيقة.
const SB_URL = 'https://ihuspujnudlrtiafxbyd.supabase.co';
const SB_KEY = 'sb_publishable_mwgesyWBawvxouUwUVCOqw_ksCQ4iHT';

// أكتر من سيرفر STUN مجاني: لو واحد محجوب على شبكة المستخدم، التاني بيرجّع عنوانه العام.
// كلهم مجانيين ومش بيمروا الصوت — دورهم بس يقول للجهاز عنوانه من بره.
const STUN = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun.cloudflare.com:3478' },
  { urls: 'stun:global.stun.twilio.com:3478' },
];
const ICE_WAIT = 8000;

// مبنبعتش على سوكت لسه مقفول: الطلب كان بيرمي استثناء وبياخد رقم ref من غير ما يتبعت،
// وده كان بيخلّي رقم رد الدخول مش '1' فالغرفة تفضل «بنجهز الاتصال» وما توصلش أبدًا.
const send = (ws, topic, event, payload, ref) => { if (!ws || ws.readyState !== 1) return false; try { ws.send(JSON.stringify({ topic, event, payload, ref: String(ref) })); return true; } catch { return false; } };

// قناة الغرفة: نفس كود الغرفة اللي الأصحاب معاهم، عشان محدش يلاقيها بالصدفة.
// اسم القناة بقى فيه مفتاح مشتق من السيرفر (roomKey): السيرفر بيديه للحساب المسجل بس،
// فحتى لو حد عرف كود الروم، مش هيعرف القناة اللي الكلام بيمشي عليها من غير حساب.
const channelOf = (room, key) => 'realtime:kalima-room-' + String(room).toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 40) + (key ? '-' + String(key).replace(/[^a-z0-9]/gi, '').slice(0, 24) : '');

// فحص اتصال سريع قبل الدخول: بيفتح القناة، بيستنى رد السيرفر، ويقفل.
// بيرجع 'ok' أو 'fail' — مفيش ميكروفون ولا صوت في الخطوة دي.
// هل المتصفح ده بيدعم المكالمات أصلًا؟ الفحص مرة واحدة على مستوى الصفحة.
export function hasWebRTC() {
  return typeof RTCPeerConnection === 'function' && typeof WebSocket === 'function';
}

export function checkRoom({ room, me, token, roomKey }) {
  if (!hasWebRTC()) return Promise.resolve('unsupported');
  return new Promise((resolve) => {
    const topic = channelOf(room, roomKey);
    let done = false; let ref = 0; let ws = null; let joinRef = null;
    const finish = (r) => { if (done) return; done = true; clearTimeout(timer); try { ws && ws.close(); } catch { /* اتقفل */ } resolve(r); };
    const timer = setTimeout(() => finish('fail'), 16000);
    try { ws = new WebSocket(SB_URL.replace('https://', 'wss://') + '/realtime/v1/websocket?apikey=' + SB_KEY + '&vsn=1.0.0'); } catch { finish('fail'); return; }
    ws.onopen = () => { try { joinRef = String(++ref); send(ws, topic, 'phx_join', { config: { broadcast: { ack: false, self: false }, presence: { key: me }, private: true }, access_token: token || '' }, joinRef); } catch { finish('fail'); } };
    // الفحص الحقيقي: بنعمل اتصال فعلي وبنستنى المرشحات. من غير كده الفحص كان بيقول «تمام»
    // وهو ما جربش أي حاجة تخص الصوت.
    const probe = () => new Promise((res) => {
      let pc = null, cands = 0;
      try {
        pc = new RTCPeerConnection({ iceServers: STUN });
        try { window.__pcw = pc; } catch { /* ignore */ }
        pc.onicecandidate = (e) => { if (e.candidate) cands++; };
        pc.addTransceiver('audio', { direction: 'recvonly' });
      } catch { res('no-ice'); return; }
      pc.createOffer().then((o) => pc.setLocalDescription(o)).catch(() => { /* ignore */ });
      const t0 = Date.now();
      const iv = setInterval(() => {
        const done = (cands > 0 && pc.iceGatheringState === 'complete') || Date.now() - t0 > 7000;
        if (!done) return;
        clearInterval(iv);
        try { pc.close(); } catch { /* ignore */ }
        res(cands > 0 ? 'ok' : 'no-ice');
      }, 200);
    });
    ws.onmessage = (ev) => {
      let m = null; try { m = JSON.parse(ev.data); } catch { return; }
      if (m.event === 'phx_reply' && joinRef !== null && m.ref === joinRef) {
        if (!(m.payload && m.payload.status === 'ok')) { finish('fail'); return; }
        probe().then(finish);
      }
    };
    ws.onerror = () => finish('fail');
    ws.onclose = () => { if (!done) setTimeout(() => finish('fail'), 50); };
  });
}

export function joinVoiceRoom({ room, me, name, token, roomKey, onPeers, onStatus, onRemoteStream, onData }) {
  const url = SB_URL; const key = SB_KEY;
  const topic = channelOf(room, roomKey);
  let ws = null;
  let retryTimer = null;
  let tries = 0;
  let fails = 0;
  let dropped = false;
  let closed = false;
  let closePeers = () => {};
  let peerIds = () => [];
  let ref = 0;
  let hb = null;
  function retry() {
    if (closed || retryTimer) return;
    tries++; fails++;
    // بعد ٦ محاولات بنقول للمستخدم بصراحة إننا مش قادرين نرجع، بدل ما نفضل نحاول في صمت.
    if (fails >= 6) { status('dead'); return; }
    const wait = Math.min(15000, 1000 * Math.pow(2, Math.min(tries - 1, 4)));
    status('reconnecting');
    retryTimer = setTimeout(() => { retryTimer = null; connect(); }, wait);
  }
  function connect() {
    if (closed) return;
    try { ws = new WebSocket(url.replace('https://', 'wss://') + '/realtime/v1/websocket?apikey=' + key + '&vsn=1.0.0'); } catch { retry(); return; }
    wire();
  }
  // ---------- الميكروفون ----------
  // الحالة الحقيقية للميكروفون هي مصدر الحقيقة الوحيد للواجهة: قبل كده الشاشة كانت بتقول
  // «الميكروفون شغال» لمجرد إن مفيش خطأ مسجّل — حتى لو الإذن ما اتطلبش أصلًا.
  // micState: pending | ok | mic-denied | mic-missing | mic-busy | mic-unsupported | mic-failed | mic-lost
  const micStatus = (s) => { try { onStatus && onStatus(s); } catch { /* عرض بس */ } };
  // خريطة الاتصالات بتتعمل جوه wire(): بنشاور عليها من هنا عشان الصوت الجديد يوصل للاتصالات القايمة.
  let micPeers = null;
  let local = null; // الصوت المحلي (الميكروفون) — بره wire() عشان askMic و micInfo يشوفوه
  // الحالة الحقيقية للميكروفون هي مصدر الحقيقة الوحيد للواجهة. قبل كده الشاشة كانت بتقول
  // «الميكروفون شغال» لمجرد إن مفيش خطأ مسجّل — حتى لو الإذن ما اتطلبش أصلًا (السوكت لسه ما فتحش).
  // micState: pending | ok | mic-denied | mic-missing | mic-busy | mic-unsupported | mic-failed | mic-lost
  let micState = 'pending';
  // سبب فشل الطلب ليه رسالة مختلفة لكل حالة، عشان المستخدم يعرف يعمل إيه بالظبط.
  function micFailStatus(e) {
    const n = (e && e.name) || '';
    if (n === 'NotAllowedError' || n === 'PermissionDeniedError' || n === 'SecurityError') return 'mic-denied';
    if (n === 'NotFoundError' || n === 'DevicesNotFoundError' || n === 'OverconstrainedError') return 'mic-missing';
    if (n === 'NotReadableError' || n === 'TrackStartError' || n === 'AbortError') return 'mic-busy';
    return 'mic-failed';
  }
  const liveTrack = () => { try { return (local && local.getAudioTracks ? local.getAudioTracks() : []).find((t) => t.readyState === 'live') || null; } catch { return null; } };
  // المسار ممكن يموت بعد ما يشتغل: الجهاز اتفصل، النظام سحب الميكروفون، أو تاب تاني خده.
  function watchMic(stream) {
    const t = stream && stream.getAudioTracks ? stream.getAudioTracks()[0] : null; if (!t) return;
    t.addEventListener('ended', () => { micState = 'mic-lost'; micStatus('mic-lost'); });
    t.addEventListener('mute', () => { micState = 'mic-lost'; micStatus('mic-lost'); });
    t.addEventListener('unmute', () => { micState = 'ok'; micStatus('mic-ok'); });
  }
  // طلب الميكروفون (أو إعادة طلبه بعد ما المستخدم يسمح): بيشتغل حتى لو الاتصال لسه ما فتحش،
  // وبينقل الصوت على أي اتصال قايم من غير ما يقطع المكالمة.
  async function askMic() {
    if (closed) return false;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      // سببان مختلفان تمامًا: صفحة مش https (المتصفح بيمنع الميك) أو متصفح قديم مش بيدعم getUserMedia.
      const insecure = (typeof window !== 'undefined') && window.isSecureContext === false;
      micState = insecure ? 'mic-insecure' : 'mic-unsupported';
      micStatus(micState);
      return false;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }, video: false });
      if (closed) { stream.getTracks().forEach((track) => track.stop()); return false; }
      const old = local; local = stream;
      if (old && old !== stream) { try { old.getTracks().forEach((x) => x.stop()); } catch { /* ignore */ } }
      const track = stream.getAudioTracks()[0];
      for (const rec of (micPeers || new Map()).values()) {
        try {
          const sender = rec.pc.getSenders().find((s) => s.track && s.track.kind === 'audio') || rec.pc.getSenders()[0];
          if (sender && track) await sender.replaceTrack(track);
          else if (track) rec.pc.addTrack(track, stream);
        } catch { /* الاتصال ده هيتصلح لوحده */ }
      }
      if (closed) return false;
      watchMic(stream);
      micState = 'ok'; micStatus('mic-ok');
      return true;
    } catch (e) { micState = micFailStatus(e); micStatus(micState); return false; }
  }

  function wire() {
  const peers = new Map(); // userId -> { pc, stream, audio, ready }
  micPeers = peers;
  const pendingIce = new Map(); // userId -> مرشحين وصلوا قبل ما الطرف يتعرف عليه، عشان ما يضيعوش
  const remote = new Map(); // userId -> { name }
  let joinRef = null; // رقم طلب الدخول نفسه — مش رقم ثابت، أي رسالة قبله بتغيّر الترقيم
  closePeers = () => { for (const id of [...peers.keys()]) dropPeer(id); };
  peerIds = () => [...remote.keys()];

  const status = (s, detail) => { try { dbg.statuses.push(s); } catch { /* ignore */ } try { onStatus && onStatus(s, detail); } catch { /* عرض بس */ } };
  // عدادات تشخيص: QA بيقراها من window.__rtcDebug عشان نعرف رسايل الـICE بتتبعت وبتوصل ولا لأ.
  const dbg = { me, sent: { offer: 0, answer: 0, ice: 0 }, recv: { offer: 0, answer: 0, ice: 0 }, gathered: {}, added: { ok: 0, err: 0, errMsg: '' }, states: [], statuses: [], sdp: {}, gather: {}, tr: {} };
  try { window.__rtcDebug = dbg; } catch { /* ignore */ }
  const peersOut = () => { try { onPeers && onPeers([...remote.entries()].map(([id, v]) => ({ id, name: v.name, at: v.at || 0, live: peers.has(id), state: peers.get(id) ? peers.get(id).pc.connectionState : 'new' }))); } catch { /* عرض بس */ } };

  function makePeer(id) {
    const pc = new RTCPeerConnection({ iceServers: STUN });
    const rec = { pc, stream: null, audio: null };
    peers.set(id, rec);
    if (local) local.getTracks().forEach((t) => pc.addTrack(t, local));
    // لو مفيش مايك (أو الإذن مرفوض) لازم برضه يبقى في مسار صوت في العرض،
    // وإلا الـSDP بيطلع فاضي ومالوش أي مرشحين والاتصال ما بيبدأش أصلاً.
    if (!pc.getTransceivers().length) { try { pc.addTransceiver('audio', { direction: 'recvonly' }); } catch { /* مش مدعوم */ } }
    try { dbg.tr[id] = pc.getTransceivers().length; } catch { /* ignore */ }
    pc.onicecandidate = (e) => {
      if (!e.candidate) return;
      const c = e.candidate;
      const key = (c.type || 'host') + '/' + (c.protocol || '?');
      dbg.gathered[key] = (dbg.gathered[key] || 0) + 1;
      signal(id, { t: 'ice', cand: c.toJSON() });
    };
    pc.ontrack = (e) => {
      rec.stream = e.streams[0] || new MediaStream([e.track]);
      try { onRemoteStream && onRemoteStream(id, rec.stream); } catch { /* عرض بس */ }
      peersOut();
    };
    // مهلة للاتصال المباشر: من غير TURN بعض الشبكات بترفض الاتصال نهائيًا، والمستخدم لازم يعرف السبب.
    rec.iceTimer = setTimeout(() => {
      try { if (pc.connectionState !== 'connected' && pc.connectionState !== 'completed') status('ice-fail', id); } catch { /* ignore */ }
    }, ICE_WAIT);
    pc.onconnectionstatechange = () => {
      try { if (pc.connectionState === 'connected' || pc.connectionState === 'completed') { clearTimeout(rec.iceTimer); status('peer-ok', id); } } catch { /* ignore */ }
      if (['failed'].includes(pc.connectionState)) { clearTimeout(rec.iceTimer); status('ice-fail', id); }
      try { dbg.states.push(id + ':' + pc.connectionState); } catch { /* ignore */ }
      if (['failed', 'closed'].includes(pc.connectionState)) dropPeer(id);
      peersOut();
    };
    return rec;
  }

  // عدد محاولات إعادة الاتصال لكل peer: من غير TURN بعض الشبكات بترفض، فبنحاول شوية
  // وبعدها نشيله من الشاشة بدل ما الدايرة تفضل «بيحاول يتصل» للأبد.
  const retries = new Map();
  function dropPeer(id) {
    const rec = peers.get(id);
    if (!rec) return;
    try { rec.pc.close(); } catch { /* مقفول */ }
    peers.delete(id);
    const n = (retries.get(id) || 0) + 1;
    retries.set(id, n);
    // لسه في الغرفة ومحاولاتنا أقل من ٣: بنعيد العرض بعد مهلة متزايدة.
    if (remote.has(id) && n <= 3 && !closed) {
      const wait = 1500 * Math.pow(2, n - 1);
      setTimeout(() => { if (!closed && remote.has(id) && !peers.has(id)) { if (me < id) offer(id); else status('peer-retry', id); } }, wait);
    } else if (retries.get(id) > 3) {
      // استسلمنا: نشيله من الشاشة بدل ما يفضل «بيحاول».
      remote.delete(id);
    }
    peersOut();
  }

  function signal(to, body) {
    try { if (body && body.t && dbg.sent[body.t] != null) dbg.sent[body.t]++; } catch { /* ignore */ }
    send(ws, topic, 'broadcast', { type: 'broadcast', event: 'sig', payload: { from: me, to, name: name || '', ...body } }, ++ref);
  }

  async function offer(id) {
    const rec = makePeer(id);
    const o = await rec.pc.createOffer({ offerToReceiveAudio: true });
    await rec.pc.setLocalDescription(o);
    try { dbg.sdp.offer = (rec.pc.localDescription.sdp || '').length; } catch { /* ignore */ }
    signal(id, { t: 'offer', sdp: rec.pc.localDescription });
    setTimeout(() => { try { dbg.gather.offer = rec.pc.iceGatheringState; } catch { /* ignore */ } }, 1500);
  }

  // المرشحين بيوصلوا قبل ما setRemoteDescription تتنفذ؛ لازم نستناهم ونفرغهم بعدها
  async function flushIce(id, rec) {
    const list = pendingIce.get(id) || [];
    pendingIce.delete(id);
    for (const c of list) { try { await rec.pc.addIceCandidate(c); } catch { /* مرشح قديم */ } }
  }

  async function answer(id, sdp) {
    const rec = peers.get(id) || makePeer(id);
    await rec.pc.setRemoteDescription(sdp);
    await flushIce(id, rec);
    const a = await rec.pc.createAnswer();
    await rec.pc.setLocalDescription(a);
    try { dbg.sdp.answer = (rec.pc.localDescription.sdp || '').length; } catch { /* ignore */ }
    signal(id, { t: 'answer', sdp: rec.pc.localDescription });
    setTimeout(() => { try { dbg.gather.answer = rec.pc.iceGatheringState; } catch { /* ignore */ } }, 1500);
  }

  async function onSignal(p) {
    try { if (p && p.t && dbg.recv[p.t] != null) dbg.recv[p.t]++; } catch { /* ignore */ }
    if (!p || p.to !== me || p.from === me) return;
    try {
      if (p.t === 'offer') {
        await answer(p.from, p.sdp);
        // اللي بيعرض هو اللي بيبدأ، والرد بيوصله على نفس القناة.
        // الاسم بيروح مع الإشارة كمان، عشان اللي بيرد يعرف اسم اللي اتصل بيه قبل ما الـ presence يوصل.
        if (!remote.has(p.from) || (p.name && remote.get(p.from).name !== p.name)) { remote.set(p.from, { name: p.name || (remote.get(p.from) || {}).name || '', at: (remote.get(p.from) || {}).at || Date.now() }); peersOut(); }
      } else if (p.t === 'answer') {
        const rec = peers.get(p.from);
        if (rec) { await rec.pc.setRemoteDescription(p.sdp); await flushIce(p.from, rec); }
      } else if (p.t === 'ice') {
        const rec = peers.get(p.from);
        if (rec && rec.pc.remoteDescription) { try { await rec.pc.addIceCandidate(p.cand); dbg.added.ok++; } catch (err) { dbg.added.err++; dbg.added.errMsg = String((err && err.message) || err).slice(0, 120); } }
        else { if (!pendingIce.has(p.from)) pendingIce.set(p.from, []); pendingIce.get(p.from).push(p.cand); }
      }
    } catch (e) { status('error', (e && e.message) || 'signal'); }
  }

  ws.onopen = async () => {
    status('joining');
    // قناة خاصة: السيرفر بيرفض الدخول من غير توكن حساب مسجل، وده مش شغل واجهة.
    joinRef = String(++ref);
    send(ws, topic, 'phx_join', { config: { broadcast: { ack: false, self: false }, presence: { key: me }, private: true }, access_token: token || '' }, joinRef);
    hb = setInterval(() => { try { send(ws, 'phoenix', 'heartbeat', {}, ++ref); } catch { /* اتقفل */ } }, 25000);
  };

  ws.onmessage = async (ev) => {
    let m = null;
    try { m = JSON.parse(ev.data); } catch { return; }
    if (m.event === 'phx_reply' && joinRef !== null && m.ref === joinRef && m.payload && m.payload.status !== 'ok') {
      // السيرفر رفض الدخول (مفيش حساب أو التوكن بايظ): بنقفل ومبنحاولش نتظاهر بالاتصال.
      status('denied', (m.payload.response && m.payload.response.reason) || '');
      closed = true; clearInterval(hb); try { ws.close(); } catch { /* اتقفل */ }
      // الميكروفون كان اتفتح قبل الرفض: لازم يتقفل، وإلا لمبة المايك تفضل شغالة على غرفة مقفولة.
      try { if (local) local.getTracks().forEach((t) => t.stop()); } catch { /* ignore */ }
      local = null; micState = 'pending';
      return;
    }
    if (m.event === 'phx_reply' && joinRef !== null && m.ref === joinRef && m.payload && m.payload.status === 'ok') {
      // بعد ما القناة تفتح: نعلن نفسنا ونبعت عرض لكل اللي موجود.
      tries = 0; fails = 0;
      const wasDropped = dropped;
      dropped = false;
      send(ws, topic, 'presence', { type: 'presence', event: 'track', payload: { user: me, name: name || '', at: Date.now() } }, ++ref);
      // اللي داخل جديد ما كانش بيشوف اللي قبله في الغرفة: السيرفر بيبعت له حالة الحضور
      // الحالية مع رد الانضمام، وكنا بنتجاهلها فالقايمة كانت بتبان «انت بس لسه».
      const seed = (m.payload.response && m.payload.response.presences) || null;
      if (seed) { for (const k of Object.keys(seed)) { if (k === me) continue; const metas = (seed[k] && seed[k].metas) || []; const info = metas[0] || {}; remote.set(k, { name: info.name || '', at: info.at || 0 }); } peersOut(); }
      status(wasDropped ? 'back' : 'online');
      for (const id of remote.keys()) if (me < id) offer(id);
      return;
    }
    if (m.event === 'presence_state' && m.payload) {
      // الحضور الكامل اللي بييجي مرة واحدة بعد الانضمام: من غيره اللي داخل ما بيشوفش الموجودين.
      for (const k of Object.keys(m.payload)) {
        if (k === me) continue;
        const metas = (m.payload[k] && m.payload[k].metas) || [];
        const info = metas[0] || {};
        remote.set(k, { name: info.name || '', at: info.at || 0 });
        if (me < k) offer(k);
      }
      peersOut();
      return;
    }
    if (m.event === 'presence_diff' && m.payload) {
      const joins = m.payload.joins || {};
      const leaves = m.payload.leaves || {};
      for (const k of Object.keys(joins)) {
        if (k === me) continue;
        const metas = (joins[k] && joins[k].metas) || [];
        const info = metas[0] || {};
        remote.set(k, { name: info.name || '', at: info.at || 0 });
        // اللي دخل جديد مش بيوصله حضور اللي قبله (السيرفر ما بيبعتش presence_state هنا)،
        // فبنعلن نفسنا تاني لما حد يدخل — الإعلان بيوصل الجديد ويخليه يشوفنا في القايمة.
        send(ws, topic, 'presence', { type: 'presence', event: 'track', payload: { user: me, name: name || '', at: Date.now() } }, ++ref);
        // اللي معاه أصغر id هو اللي يبدأ، عشان مفيش عرضين في نفس الوقت.
        if (me < k) offer(k);
      }
      for (const k of Object.keys(leaves)) { remote.delete(k); dropPeer(k); }
      peersOut();
      return;
    }
    if (m.event === 'broadcast' && m.payload && m.payload.event === 'sig') { onSignal(m.payload.payload); return; }
    // رسائل الغرفة التانية (زي المستند المشترك): بتوصل للشاشة اللي فوق بس، مش للـ mesh.
    if (m.event === 'broadcast' && m.payload && m.payload.event === 'data') {
      const d = m.payload.payload || {};
      if (d.from !== me) { try { onData && onData(d); } catch { /* عرض بس */ } }
    }
  };

  ws.onclose = () => {
    if (closed) return;
    // القناة وقعت (شبكة اتقطعت أو السيرفر قفل السوكت): بنفضّي المشاركين ونحاول نرجع لوحدنا.
    try { clearInterval(hb); } catch { /* ignore */ }
    for (const id of [...peers.keys()]) dropPeer(id);
    remote.clear(); pendingIce.clear();
    dropped = true;
    status('reconnecting'); peersOut();
    retry();
  };
  ws.onerror = () => { /* onclose هييجي بعدها وبيتعامل معاها */ };

  // الميكروفون بيتطلب فورًا مع دخول الغرفة، مش بعد ما السوكت يفتح: الإذن مسؤولية المتصفح
  // ومش لازم يستنى الشبكة، والشاشة لازم تعرف الحقيقة من أول لحظة. مرة واحدة بس.
  if (micState === 'pending') askMic();
  }
  connect();
  // حارس: لو السوكت قفل من غير ما onclose تنفّذ (بيحصل على شبكات الموبايل)، بنحاول نرجع برضه.
  const wd = setInterval(() => {
    if (closed) { clearInterval(wd); return; }
    try { if (!retryTimer && (!ws || ws.readyState > 1)) retry(); } catch { /* ignore */ }
  }, 4000);

  return {
    peers: () => peerIds(),
    // محاولة فورية من غير ما يخرج ويدخل: بترجّع العدادات وتفتح القناة من جديد.
    retryNow() {
      if (closed) return;
      fails = 0; tries = 0;
      if (retryTimer) { clearTimeout(retryTimer); retryTimer = null; }
      try { if (ws) ws.close(); } catch { /* ignore */ }
      connect();
    },
    // الصوت المحلي عشان الواجهة تحلّله وتحرّك دايرة اللي بيتكلم
    localStream: () => local,
    // إعادة طلب الميكروفون من غير خروج ودخول (زرار «جرّب الميكروفون»).
    retryMic: () => askMic(),
    // الحالة الحقيقية للميكروفون للواجهة: pending/ok/mic-denied/mic-missing/mic-busy/mic-unsupported/mic-failed/mic-lost
    micInfo: () => ({ state: micState, live: !!liveTrack() }),
    // بث رسالة لكل اللي في الغرفة (المستند المشترك، موضع القراءة، أي حالة غرفة).
    // بترجّع نتيجة الإرسال الحقيقية: false معناها الرسالة ما خرجتش من الجهاز (السوكت مقفول)،
    // والواجهة لازم تسيب النص في الخانة وتقول للمستخدم، مش تعرض فقاعة نجاح كدابة.
    send(body) { try { return send(ws, topic, 'broadcast', { type: 'broadcast', event: 'data', payload: { from: me, name: name || '', ...body } }, ++ref); } catch { return false; } },
    mute(on) { if (local) local.getAudioTracks().forEach((t) => { t.enabled = !on; }); },
    leave() {
      closed = true;
      if (local) { local.getTracks().forEach((track) => track.stop()); local = null; }
      try { if (retryTimer) clearTimeout(retryTimer); } catch { /* ignore */ }
      try { clearInterval(wd); } catch { /* ignore */ }
      try { send(ws, topic, 'presence', { type: 'presence', event: 'untrack', payload: {} }, ++ref); } catch { /* اتقفل */ }
      closePeers();
      clearInterval(hb);
      try { ws.close(); } catch { /* اتقفل */ }
    },
  };
}
