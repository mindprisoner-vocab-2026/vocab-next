// Edge function "push": sends Web Push (VAPID) notifications for kalima.
const VAPID_PUBLIC = Deno.env.get('VAPID_PUBLIC')!;
const VAPID_JWK = JSON.parse(Deno.env.get('VAPID_JWK')!);
const PUSH_SECRET = Deno.env.get('PUSH_SECRET')!;
const SB_URL = Deno.env.get('SUPABASE_URL')!;
const SB_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

const te = new TextEncoder();
const b64u = (b: ArrayBuffer | Uint8Array) => {
  const a = b instanceof Uint8Array ? b : new Uint8Array(b);
  let s = ''; for (const x of a) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const fromB64u = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const concat = (...arrs: Uint8Array[]) => { const n = arrs.reduce((t, a) => t + a.length, 0); const r = new Uint8Array(n); let o = 0; for (const a of arrs) { r.set(a, o); o += a.length; } return r; };

async function hkdf(salt: Uint8Array, ikm: Uint8Array, info: Uint8Array, len: number) {
  const key = await crypto.subtle.importKey('raw', ikm as BufferSource, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: salt as BufferSource, info: info as BufferSource } as any, key, len * 8));
}

async function vapidJwt(endpoint: string) {
  const aud = new URL(endpoint).origin;
  const h = b64u(te.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const b = b64u(te.encode(JSON.stringify({ aud, exp: Math.floor(Date.now() / 1000) + 43200, sub: 'mailto:admin@users.kalima.app' })));
  const key = await crypto.subtle.importKey('jwk', { ...VAPID_JWK, ext: true }, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, te.encode(h + '.' + b));
  return h + '.' + b + '.' + b64u(sig);
}

async function encryptPayload(sub: any, payloadStr: string) {
  const uaPub = fromB64u(sub.keys.p256dh);
  const auth = fromB64u(sub.keys.auth);
  const local = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const localPub = new Uint8Array(await crypto.subtle.exportKey('raw', local.publicKey));
  const uaKey = await crypto.subtle.importKey('raw', uaPub as BufferSource, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', namedCurve: 'P-256', public: uaKey } as any, local.privateKey, 256));
  const keyInfo = concat(te.encode('WebPush: info\0'), uaPub, localPub);
  const ikm = await hkdf(auth, shared, keyInfo, 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, te.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, te.encode('Content-Encoding: nonce\0'), 12);
  const aesKey = await crypto.subtle.importKey('raw', cek as BufferSource, 'AES-GCM', false, ['encrypt']);
  const plain = concat(te.encode(payloadStr), new Uint8Array([2]));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce as BufferSource }, aesKey, plain as BufferSource));
  const rs = new Uint8Array(4); new DataView(rs.buffer).setUint32(0, 4096);
  return concat(salt, rs, new Uint8Array([localPub.length]), localPub, ct);
}

async function sendPush(sub: any, payload: any) {
  const body = await encryptPayload(sub, JSON.stringify(payload));
  const jwt = await vapidJwt(sub.endpoint);
  const res = await fetch(sub.endpoint, {
    method: 'POST',
    headers: { Authorization: `vapid t=${jwt}, k=${VAPID_PUBLIC}`, 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: '86400' },
    body,
  });
  return res.status;
}

const sb = async (path: string, method = 'GET', body?: any) => {
  const r = await fetch(SB_URL + '/rest/v1/' + path, { method, headers: { apikey: SB_KEY, Authorization: 'Bearer ' + SB_KEY, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  return r.ok ? r.json() : [];
};
const getSubs = (uid?: string) => sb('push_subs?select=id,user_id,sub' + (uid ? '&user_id=eq.' + uid : ''));
const delSub = (id: number) => sb('push_subs?id=eq.' + id, 'DELETE');
const getName = async (uid: string) => {
  const r = await sb('profiles?id=eq.' + uid + '&select=username,display_name');
  return r[0] ? (r[0].display_name || r[0].username) : 'حد';
};

Deno.serve(async (req) => {
  try {
    if (req.headers.get('x-push-secret') !== PUSH_SECRET) return new Response('unauthorized', { status: 401 });
    const p = await req.json();
    let targets: any[] = []; let title = 'كلمة'; let msg = ''; let url = '/vocab-next/';
    if (p.kind === 'daily') {
      targets = await getSubs(); title = 'كلمة';
      const ids = [...new Set(targets.map((s: any) => s.user_id))];
      const meta = ids.length ? await sb('review_meta?select=user_id,due_count&user_id=in.(' + ids.join(',') + ')') : [];
      const due: Record<string, number> = {}; for (const m of meta || []) due[m.user_id] = m.due_count;
      let sent = 0; const gone: number[] = [];
      for (const s of targets) {
        const n = due[s.user_id] || 0;
        const m2 = n > 0 ? `عندك ${n} كلمة مستنيين المراجعة 📚 خمس دقايق؟` : 'كلمة اليوم مستنياك 📖 خمس دقايق تمرين دلوقتي؟';
        try {
          const st = await sendPush(s.sub, { title: n > 0 ? 'مراجعة النهارده' : 'كلمة اليوم', body: m2, url: n > 0 ? '/vocab-next/#/review' : '/vocab-next/' });
          if (st === 201) sent++; else if (st === 404 || st === 410) gone.push(s.id);
        } catch (e) { console.log('send err', String(e)); }
      }
      for (const id of gone) await delSub(id);
      return new Response(JSON.stringify({ sent, removed: gone.length }), { headers: { 'content-type': 'application/json' } });
    } else if (p.kind === 'test' && p.user_id) {
      targets = await getSubs(p.user_id); title = 'تجربة'; msg = 'الإشعارات شغالة ✅';
    } else if (p.type === 'INSERT' && p.table === 'messages') {
      const r = p.record; if (!r || !r.recipient) return new Response('skip');
      const name = await getName(r.sender);
      targets = await getSubs(r.recipient); title = name;
      msg = r.media_kind ? (r.media_kind === 'image' ? '📷 بعتلك صورة' : '🎤 بعتلك صوت') : String(r.body || '').slice(0, 100);
      url = '/vocab-next/#/friends';
    } else if (p.type === 'INSERT' && p.table === 'follows' && p.record && p.record.status === 'pending') {
      const name = await getName(p.record.follower);
      targets = await getSubs(p.record.followee); title = 'طلب متابعة'; msg = name + ' عايز يتابعك';
      url = '/vocab-next/#/friends';
    } else return new Response('skip');
    let sent = 0; const gone: number[] = [];
    for (const s of targets) {
      try {
        const st = await sendPush(s.sub, { title, body: msg, url });
        if (st === 201) sent++; else if (st === 404 || st === 410) gone.push(s.id);
        else console.log('push status', st);
      } catch (e) { console.log('send err', String(e)); }
    }
    for (const id of gone) await delSub(id);
    return new Response(JSON.stringify({ sent, removed: gone.length }), { headers: { 'content-type': 'application/json' } });
  } catch (e) { return new Response('err ' + String(e), { status: 500 }); }
});
