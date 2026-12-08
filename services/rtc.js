// مكالمة صوتية بين الأجهزة مباشرة (WebRTC mesh) من غير أي سيرفر صوت في النص.
// التنسيق (الإشارات: عرض/رد/عناوين الاتصال) بيمشي على قناة Supabase Realtime بتاعتنا،
// ومحدش بيسمع الصوت غير الأجهزة اللي في الغرفة. مفيش تسجيل ومفيش سيرفر بيرحّل الصوت.
// STUN دايمًا، وTURN من الوركر لما يكون متظبّط (services/iceServers.js). من غير TURN بعض الشبكات
// (شغل/بيانات موبايل متقفلة) المكالمة مش هتوصل فيها، والواجهة بتقول كده بصراحة.
// العنوان والمفتاح المنشور مكررين هنا من community.js عن قصد ومؤقتًا، عشان الموديول يفضل مستقل.
import { STUN, getIceServers } from './iceServers.js';

const SB_URL = 'https://ihuspujnudlrtiafxbyd.supabase.co';
const SB_KEY = 'sb_publishable_mwgesyWBawvxouUwUVCOqw_ksCQ4iHT';
const ICE_WAIT = 8000;
// إعادة الاتصال: أول محاولة بعد ٣٠٠ مللي، وبعدها بنباعد لحد ٨ ثواني. هدف المرحلة: رجوع في أقل من ٣ ثواني.
const RETRY_WAITS = [300, 700, 1500, 3000, 5000, 8000];
const RETRY_MAX = 8;

// مبنبعتش على سوكت لسه مقفول: الطلب كان بيرمي استثناء وبياخد رقم ref من غير ما يتبعت،
// وده كان بيخلّي رقم رد الدخول مش '1' فالغرفة تفضل «بنجهز الاتصال» وما توصلش أبدًا.
const send = (ws, topic, event, payload, ref) => { if (!ws || ws.readyState !== 1) return false; ws.send(JSON.stringify({ topic, event, payload, ref: String(ref) })); return true; };

// قناة الغرفة: نفس كود الغرفة اللي الأصحاب معاهم، عشان محدش يلاقيها بالصدفة.
// اسم القناة بقى فيه مفتاح مشتق من السيرفر (roomKey): السيرفر بيديه للحساب المسجل بس.
const channelOf = (room, key) => 'realtime:kalima-room-' + String(room).toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 40) + (key ? '-' + String(key).replace(/[^a-z0-9]/gi, '').slice(0, 24) : '');

// فحص اتصال سريع قبل الدخول: بيفتح القناة، بيستنى رد السيرفر، ويقفل.
// بيرجع 'ok' أو 'no-ice' أو 'fail' — مفيش ميكروفون ولا صوت في الخطوة دي.
export function checkRoom({ room, me, token, roomKey }) {
  return new Promise((resolve) => {
    const topic = channelOf(room, roomKey);
    let done = false; let ref = 0; let ws = null; let joinRef = null;
    const finish = (r) => { if (done) return; done = true; clearTimeout(timer); try { ws && ws.close(); } catch { /* اتقفل */ } resolve(r); };
    const timer = setTimeout(() => finish('fail'), 16000);
    try { ws = new WebSocket(SB_URL.replace('https://', 'wss://') + '/realtime/v1/websocket?apikey=' + SB_KEY + '&vsn=1.0.0'); } catch { finish('fail'); return; }
    ws.onopen = () => { try { joinRef = String(++ref); send(ws, topic, 'phx_join', { config: { broadcast: { ack: false, self: false }, presence: { key: me }, private: true }, access_token: token || '' }, joinRef); } catch { finish('fail'); } };
    // الفحص الحقيقي: بنعمل اتصال فعلي وبنستنى المرشحات، وبنستخدم نفس قايمة ICE بتاعة المكالمة
    // (TURN لو الوركر رجّعه) عشان الفحص يقول نفس اللي المكالمة هتعمله.
    const probe = async () => {
      const ice = await getIceServers();
      return new Promise((res) => {
        let pc = null, cands = 0;
        try {
          pc = new RTCPeerConnection({ iceServers: ice.iceServers });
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
    };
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

  // كل الحالة في مكان واحد. (كانت متفرّقة جوه wire()، وده كان بيخلّي إعادة الاتصال ترمي
  // ReferenceError على closed/status فما كانتش بتحصل أصلاً.)
  let ws = null;
  let hb = null;
  let wd = null;
  let retryTimer = null;
  let ref = 0;
  let joinRef = null;
  let tries = 0;
  let fails = 0;
  let dropped = false;
  let closed = false;
  let local = null;
  let closeAt = 0;

  const peers = new Map(); // userId -> { pc, stream, audio, ready }
  const pendingIce = new Map(); // userId -> مرشحين وصلوا قبل ما الطرف يتعرف عليه، عشان ما يضيعوش
  const remote = new Map(); // userId -> { name, at }

  // ICE: بنسأل الوركر عن TURN في الخلفية، والافتراضي STUN. الترقية بتحصل أول ما توصل.
  let ICE = STUN;
  let iceInfo = { source: 'stun', count: STUN.length };
  const dbgRef = { current: null };
  const iceReady = getIceServers()
    .then((r) => { ICE = r.iceServers; iceInfo = { source: r.source, count: r.iceServers.length, at: r.at, error: r.error || null }; })
    .catch(() => { /* STUN */ })
    .then(() => { try { if (dbgRef.current) dbgRef.current.ice = iceInfo; } catch { /* ignore */ } });

  // عدادات تشخيص: QA والقياس بيقراوا من window.__rtcDebug.
  const dbg = { me, sent: { offer: 0, answer: 0, ice: 0 }, recv: { offer: 0, answer: 0, ice: 0 }, gathered: {}, added: { ok: 0, err: 0, errMsg: '' }, states: [], statuses: [], timeline: [], sdp: {}, gather: {}, tr: {}, ice: iceInfo, drops: 0, reconnects: 0, reconnectMs: [] };
  try { window.__rtcDebug = dbg; } catch { /* ignore */ }
  dbgRef.current = dbg;

  const status = (s, detail) => {
    try { dbg.statuses.push(s); dbg.timeline.push({ s, t: Date.now(), d: detail === undefined ? null : detail }); } catch { /* ignore */ }
    try { onStatus && onStatus(s, detail); } catch { /* عرض بس */ }
  };
  const peersOut = () => { try { onPeers && onPeers([...remote.entries()].map(([id, v]) => ({ id, name: v.name, at: v.at || 0, live: peers.has(id), state: peers.get(id) ? peers.get(id).pc.connectionState : 'new' }))); } catch { /* عرض بس */ } };

  // سبب فشل الميكروفون: الرسالة للمستخدم لازم تقول السبب والعلاج، مش «مش قادر».
  const micReason = (e) => {
    const n = String((e && e.name) || '');
    if (n === 'NotAllowedError' || n === 'SecurityError' || n === 'PermissionDeniedError') return 'mic-denied';
    if (n === 'NotFoundError' || n === 'DevicesNotFoundError' || n === 'OverconstrainedError') return 'mic-missing';
    if (n === 'NotReadableError' || n === 'TrackStartError' || n === 'AbortError') return 'mic-busy';
    return 'mic-failed';
  };
  async function mic() {
    // الصفحة مش https (أو مش localhost): المتصفح مش بيوفر الميكروفون أصلاً.
    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') { status('mic-unsupported'); return null; }
    if (local && local.getAudioTracks().some((t) => t.readyState === 'live')) return local;
    try {
      local = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }, video: false });
      status('mic-ok');
      return local;
    } catch (e) { status(micReason(e), String((e && e.name) || '')); return null; }
  }

  function retry() {
    if (closed || retryTimer) return;
    tries++; fails++;
    // بعد كل المحاولات بنقول للمستخدم بصراحة إننا مش قادرين نرجع، بدل ما نفضل نحاول في صمت.
    if (fails > RETRY_MAX) { status('dead'); return; }
    const wait = RETRY_WAITS[Math.min(tries - 1, RETRY_WAITS.length - 1)];
    status('reconnecting', tries);
    retryTimer = setTimeout(() => { retryTimer = null; connect(); }, wait);
  }

  function connect() {
    if (closed) return;
    try { ws = new WebSocket(url.replace('https://', 'wss://') + '/realtime/v1/websocket?apikey=' + key + '&vsn=1.0.0'); } catch { retry(); return; }
    wire();
  }

  function makePeer(id) {
    const pc = new RTCPeerConnection({ iceServers: ICE });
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
      const key2 = (c.type || 'host') + '/' + (c.protocol || '?');
      dbg.gathered[key2] = (dbg.gathered[key2] || 0) + 1;
      signal(id, { t: 'ice', cand: c.toJSON() });
    };
    pc.ontrack = (e) => {
      rec.stream = e.streams[0] || new MediaStream([e.track]);
      try { onRemoteStream && onRemoteStream(id, rec.stream); } catch { /* عرض بس */ }
      peersOut();
    };
    // مهلة للاتصال المباشر: من غير TURN بعض الشبكات بترفض الاتصال نهائيًا، والمستخدم لازم يعرف السبب.
    rec.iceTimer = setTimeout(() => {
      try {
        if (pc.connectionState === 'connected' || pc.connectionState === 'completed') return;
        // لو ولا مرشح اتجمّع، المشكلة في شبكة الجهاز نفسه. لو فيه مرشحات بس مفيش مسار، الطرفين مش لاقيين طريق.
        const gathered = Object.values(dbg.gathered).reduce((a, b) => a + b, 0);
        status('ice-fail', { reason: gathered ? 'no-path' : 'no-candidates', id });
      } catch { /* ignore */ }
    }, ICE_WAIT);
    pc.onconnectionstatechange = () => {
      try { if (pc.connectionState === 'connected' || pc.connectionState === 'completed') { clearTimeout(rec.iceTimer); status('peer-ok', id); } } catch { /* ignore */ }
      if (pc.connectionState === 'failed') { clearTimeout(rec.iceTimer); const gathered = Object.values(dbg.gathered).reduce((a, b) => a + b, 0); status('ice-fail', { reason: gathered ? 'no-path' : 'no-candidates', id }); }
      try { dbg.states.push(id + ':' + pc.connectionState); } catch { /* ignore */ }
      if (['failed', 'closed'].includes(pc.connectionState)) dropPeer(id);
      peersOut();
    };
    return rec;
  }

  function dropPeer(id) {
    const rec = peers.get(id);
    if (!rec) return;
    try { clearTimeout(rec.iceTimer); } catch { /* ignore */ }
    try { rec.pc.close(); } catch { /* مقفول */ }
    peers.delete(id);
    peersOut();
  }

  function signal(to, body) {
    try { if (body && body.t && dbg.sent[body.t] != null) dbg.sent[body.t]++; } catch { /* ignore */ }
    send(ws, topic, 'broadcast', { type: 'broadcast', event: 'sig', payload: { from: me, to, name: name || '', ...body } }, ++ref);
  }

  async function offer(id) {
    await iceReady;
    // عرض جديد = اتصال جديد من الأول: لو فيه اتصال قديم لنفس الطرف بنقفله الأول،
    // وإلا الطرف التاني بيفضل على الـpeer القديم والـICE بيفشل بعد أي إعادة اتصال.
    if (peers.has(id)) dropPeer(id);
    const rec = makePeer(id);
    const o = await rec.pc.createOffer({ offerToReceiveAudio: true });
    await rec.pc.setLocalDescription(o);
    try { dbg.sdp.offer = (rec.pc.localDescription.sdp || '').length; } catch { /* ignore */ }
    signal(id, { t: 'offer', sdp: rec.pc.localDescription, fresh: true });
    setTimeout(() => { try { dbg.gather.offer = rec.pc.iceGatheringState; } catch { /* ignore */ } }, 1500);
  }

  // إعادة عرض على اتصال موجود (بعد ما الميكروفون يشتغل مثلًا): نفس الـpeer connection، SDP جديد.
  async function renegotiate(id) {
    const rec = peers.get(id);
    if (!rec) return;
    try {
      const o = await rec.pc.createOffer();
      await rec.pc.setLocalDescription(o);
      // مش عرض جديد: نفس الـpeer، فمفيش داعي الطرف التاني يبني اتصال من الأول.
      signal(id, { t: 'offer', sdp: rec.pc.localDescription, fresh: false });
    } catch { /* مش قادر، الاتصال هيكمّل زي ما هو */ }
  }

  // المرشحين بيوصلوا قبل ما setRemoteDescription تتنفذ؛ لازم نستناهم ونفرغهم بعدها
  async function flushIce(id, rec) {
    const list = pendingIce.get(id) || [];
    pendingIce.delete(id);
    for (const c of list) { try { await rec.pc.addIceCandidate(c); } catch { /* مرشح قديم */ } }
  }

  async function answer(id, sdp) {
    await iceReady;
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
        // عرض جديد من جهاز بنى اتصاله من الأول (مثلًا بعد إعادة اتصال): لازم نبني احنا كمان
        // اتصال جديد، لأن الـpeer القديم بيبقى على مفاتيح ICE قديمة والاتصال بيفشل.
        if (p.fresh && peers.has(p.from)) dropPeer(p.from);
        await answer(p.from, p.sdp);
        // اللي بيعرض هو اللي بيبدأ، والرد بيوصله على نفس القناة.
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

  function wire() {
    ws.onopen = async () => {
      status('joining');
      // قناة خاصة: السيرفر بيرفض الدخول من غير توكن حساب مسجل، وده مش شغل واجهة.
      joinRef = String(++ref);
      send(ws, topic, 'phx_join', { config: { broadcast: { ack: false, self: false }, presence: { key: me }, private: true }, access_token: token || '' }, joinRef);
      hb = setInterval(() => { try { send(ws, 'phoenix', 'heartbeat', {}, ++ref); } catch { /* اتقفل */ } }, 25000);
      await mic();
    };

    ws.onmessage = async (ev) => {
      let m = null;
      try { m = JSON.parse(ev.data); } catch { return; }
      if (m.event === 'phx_reply' && joinRef !== null && m.ref === joinRef && m.payload && m.payload.status !== 'ok') {
        // السيرفر رفض الدخول (مفيش حساب أو التوكن بايظ): بنقفل ومبنحاولش نتظاهر بالاتصال.
        status('denied', (m.payload.response && m.payload.response.reason) || '');
        closed = true; clearInterval(hb); try { ws.close(); } catch { /* اتقفل */ }
        return;
      }
      if (m.event === 'phx_reply' && joinRef !== null && m.ref === joinRef && m.payload && m.payload.status === 'ok') {
        // بعد ما القناة تفتح: نعلن نفسنا ونبعت عرض لكل اللي موجود.
        tries = 0; fails = 0;
        const wasDropped = dropped;
        dropped = false;
        send(ws, topic, 'presence', { type: 'presence', event: 'track', payload: { user: me, name: name || '', at: Date.now() } }, ++ref);
        if (wasDropped) {
          dbg.reconnects++;
          if (closeAt) { dbg.reconnectMs.push(Date.now() - closeAt); closeAt = 0; }
          status('back');
        } else status('online');
        for (const id of remote.keys()) if (me < id) offer(id);
        return;
      }
      // حالة الحضور الكاملة (بترجع بعد أي إعادة اتصال): من غيرها الطرف اللي رجع ما يشوفش حد.
      if (m.event === 'presence_state' && m.payload) {
        for (const k of Object.keys(m.payload)) {
          if (k === me) continue;
          const metas = (m.payload[k] && m.payload[k].metas) || [];
          const info = metas[0] || {};
          remote.set(k, { name: info.name || '', at: info.at || 0 });
          if (me < k && !peers.has(k)) offer(k);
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
      dbg.drops++;
      closeAt = Date.now();
      try { clearInterval(hb); } catch { /* ignore */ }
      for (const id of [...peers.keys()]) dropPeer(id);
      remote.clear(); pendingIce.clear();
      dropped = true;
      peersOut();
      retry();
    };
    ws.onerror = () => { /* onclose هييجي بعدها وبيتعامل معاها */ };
  }

  connect();
  // حارس: لو السوكت قفل من غير ما onclose تنفّذ (بيحصل على شبكات الموبايل)، بنحاول نرجع برضه.
  wd = setInterval(() => {
    if (closed) { clearInterval(wd); return; }
    try { if (!retryTimer && (!ws || ws.readyState > 1)) retry(); } catch { /* ignore */ }
  }, 2000);

  return {
    peers: () => [...remote.keys()],
    // محاولة فورية من غير ما يخرج ويدخل: بتفضّي العدادات وتفتح القناة من جديد.
    retryNow() {
      if (closed) return;
      fails = 0; tries = 0;
      if (retryTimer) { clearTimeout(retryTimer); retryTimer = null; }
      try { if (ws) { ws.onclose = null; ws.close(); } } catch { /* ignore */ }
      connect();
    },
    // إعادة طلب الميكروفون بعد ما المستخدم يسمح: بيرجّع true لو بقى في صوت.
    async retryMic() {
      if (closed) return false;
      const s = await mic();
      if (!s) return false;
      // المسار الجديد لازم يدخل كل اتصال قايم، وإلا الطرف التاني مش هيسمع حاجة.
      for (const [id, rec] of peers) {
        try {
          const sender = rec.pc.getSenders().find((x) => x.track && x.track.kind === 'audio');
          if (sender) await sender.replaceTrack(s.getAudioTracks()[0]);
          else { s.getTracks().forEach((t) => rec.pc.addTrack(t, s)); renegotiate(id); }
        } catch { /* الاتصال ده مش قابل للتعديل */ }
      }
      return true;
    },
    // الصوت المحلي عشان الواجهة تحلّله وتحرّك دايرة اللي بيتكلم
    localStream: () => local,
    // بث رسالة لكل اللي في الغرفة (المستند المشترك، موضع القراءة، أي حالة غرفة).
    send(body) { try { send(ws, topic, 'broadcast', { type: 'broadcast', event: 'data', payload: { from: me, name: name || '', ...body } }, ++ref); } catch { /* اتقفل */ } },
    mute(on) { if (local) local.getAudioTracks().forEach((t) => { t.enabled = !on; }); },
    // قياس: أرقام حقيقية من getStats لكل اتصال (تأخير الذهاب والعودة، الاهتزاز، مخزن التجميع، الفاقد).
    async stats() {
      const out = { at: Date.now(), ice: iceInfo, drops: dbg.drops, reconnects: dbg.reconnects, reconnectMs: dbg.reconnectMs.slice(), status: dbg.statuses[dbg.statuses.length - 1] || '', peers: [] };
      for (const [id, rec] of peers) {
        const row = { id, state: rec.pc.connectionState, ice: rec.pc.iceConnectionState, rtt: null, jitter: null, jbDelay: null, lost: null, recv: null, sent: null, bytesIn: null, bytesOut: null, localType: null, remoteType: null, localProto: null, remoteProto: null };
        try {
          const s = await rec.pc.getStats();
          s.forEach((r) => {
            if (r.type === 'candidate-pair' && (r.nominated || r.state === 'succeeded') && r.currentRoundTripTime != null) row.rtt = r.currentRoundTripTime;
            if (r.type === 'inbound-rtp' && r.kind === 'audio') { row.jitter = r.jitter; row.lost = r.packetsLost; row.recv = r.packetsReceived; row.bytesIn = r.bytesReceived; row.jbDelay = r.jitterBufferEmittedCount ? r.jitterBufferDelay / r.jitterBufferEmittedCount : null; }
            if (r.type === 'outbound-rtp' && r.kind === 'audio') { row.sent = r.packetsSent; row.bytesOut = r.bytesSent; }
            if (r.type === 'local-candidate') { row.localType = r.candidateType; row.localProto = r.protocol; }
            if (r.type === 'remote-candidate') { row.remoteType = r.candidateType; row.remoteProto = r.protocol; }
          });
        } catch { /* الاتصال اتقفل */ }
        out.peers.push(row);
      }
      return out;
    },
    leave() {
      closed = true;
      try { if (retryTimer) clearTimeout(retryTimer); } catch { /* ignore */ }
      try { clearInterval(wd); } catch { /* ignore */ }
      try { send(ws, topic, 'presence', { type: 'presence', event: 'untrack', payload: {} }, ++ref); } catch { /* اتقفل */ }
      for (const id of [...peers.keys()]) dropPeer(id);
      if (local) local.getTracks().forEach((t) => t.stop());
      clearInterval(hb);
      try { ws.close(); } catch { /* اتقفل */ }
    },
  };
}
