// الغرف العامة: قناة lobby خاصة (زي أي غرفة عندنا) — كل غرفة عامة بتعلن نفسها فيها بالـpresence.
// مفيش جدول جديد ولا سيرفر زيادة: الإعلان بيعيش طول ما صاحب الغرفة فاتح الصفحة، وبيروح لوحده لما يقفل.
// القناة بتتفتح بنفس مفتاح الغرف (room_token) فمحدش يقدر يقراها من غير حساب مسجل.
const SB_URL = 'https://ihuspujnudlrtiafxbyd.supabase.co';
const SB_KEY = 'sb_publishable_mwgesyWBawvxouUwUVCOqw_ksCQ4iHT';

export const CAP = 6; // نفس سقف السيرفر في room_join — رقم واحد مش رقمين // سقف الغرفة العامة: أكتر من كده الصوت بيبقى وحش

const send = (ws, topic, event, payload, ref) => ws.send(JSON.stringify({ topic, event, payload, ref: String(ref) }));
const topicOf = (key) => 'realtime:kalima-room-lobby' + (key ? '-' + String(key).replace(/[^a-z0-9]/gi, '').slice(0, 24) : '');

// onRooms([{slug,name,owner,count,cap}]) بتتنادى كل ما القايمة تتغير.
// لو بعتّ room، الاتصال ده كمان بيعلن الغرفة دي في القايمة (صاحب الغرفة بس هو اللي بيعمل كده).
export function openLobby({ token, roomKey, room, onRooms, onStatus }) {
  const topic = topicOf(roomKey);
  const rooms = new Map();
  let ws = null; let ref = 0; let hb = null; let closed = false;

  const status = (s, d) => { try { onStatus && onStatus(s, d); } catch { /* عرض بس */ } };
  const out = () => { try { onRooms && onRooms([...rooms.values()].sort((a, b) => (b.count || 0) - (a.count || 0))); } catch { /* عرض بس */ } };
  const track = () => {
    // حتى اللي بيتفرج لازم يعلن حضوره: السيرفر مبيبعش presence_state غير للاتصالات اللي بتتابع نفسها.
    const payload = room
      ? { slug: room.slug, name: room.name, owner: room.owner || '', count: room.count || 1, cap: CAP, at: Date.now() }
      : { watch: 1 };
    try {
      send(ws, topic, 'presence', { type: 'presence', event: 'track', payload }, ++ref);
    } catch { /* اتقفل */ }
  };

  // إعادة اتصال بمهلة متزايدة: لو قناة اللوبي وقعت، الإعلان بيختفي والشاشة كانت بتفضل
  // تقول «الغرفة عامة» من غير ما تحاول ترجع. دلوقتي بتحاول تاني وبتبلّغ بحالة حقيقية.
  let joinRef = null; let tries = 0; let retryTimer = null;
  function scheduleRetry() {
    if (closed || retryTimer) return;
    tries++;
    if (tries > 6) { status('dead'); return; }
    status('reconnecting', tries);
    const wait = Math.min(15000, 1000 * Math.pow(2, Math.min(tries - 1, 4)));
    retryTimer = setTimeout(() => { retryTimer = null; connect(); }, wait);
  }
  function connect() {
    if (closed) return;
    try { ws = new WebSocket(SB_URL.replace('https://', 'wss://') + '/realtime/v1/websocket?apikey=' + SB_KEY + '&vsn=1.0.0'); } catch { scheduleRetry(); return; }
    wire();
  }

  function wire() {
  ws.onopen = () => {
    // مفتاح الحضور: الغرفة نفسها (مش المستخدم) عشان القايمة تبقى قايمة غرف.
    const key = room ? 'room:' + room.slug : 'watch:' + Math.random().toString(36).slice(2, 8);
    joinRef = String(++ref);
    send(ws, topic, 'phx_join', { config: { broadcast: { ack: false, self: false }, presence: { key }, private: true }, access_token: token || '' }, joinRef);
    clearInterval(hb);
    hb = setInterval(() => { try { send(ws, 'phoenix', 'heartbeat', {}, ++ref); } catch { /* اتقفل */ } }, 25000);
  };

  ws.onmessage = (ev) => {
    let m = null;
    try { m = JSON.parse(ev.data); } catch { return; }
    if (m.event === 'phx_reply' && joinRef !== null && m.ref === joinRef) {
      if (m.payload && m.payload.status === 'ok') { tries = 0; status('ok'); track(); }
      else status('denied', (m.payload && m.payload.response && m.payload.response.reason) || '');
      return;
    }
    const apply = (joins, leaves) => {
      for (const [k, v] of Object.entries(joins || {})) {
        const meta = ((v && v.metas) || [])[0] || {};
        if (meta.slug) rooms.set(k, meta);
      }
      for (const k of Object.keys(leaves || {})) rooms.delete(k);
      out();
    };
    if (m.event === 'presence_state') { rooms.clear(); apply(m.payload, null); return; }
    if (m.event === 'presence_diff') { apply(m.payload && m.payload.joins, m.payload && m.payload.leaves); return; }
  };
  ws.onerror = () => { /* onclose هييجي بعدها */ };
  ws.onclose = () => { if (!closed) { status('offline'); scheduleRetry(); } };
  }

  connect();

  return {
    rooms: () => [...rooms.values()],
    // صاحب الغرفة بيحدّث العدد لما حد يدخل أو يخرج.
    update(patch) { if (room) { Object.assign(room, patch || {}); track(); } },
    stop() {
      closed = true;
      try { if (retryTimer) clearTimeout(retryTimer); } catch { /* ignore */ }
      try { send(ws, topic, 'presence', { type: 'presence', event: 'untrack', payload: {} }, ++ref); } catch { /* اتقفل */ }
      clearInterval(hb);
      try { ws.close(); } catch { /* اتقفل */ }
    },
  };
}
