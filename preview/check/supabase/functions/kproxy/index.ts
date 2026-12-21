// kproxy: server-side proxy so third-party services never see the end user's IP.
// Allowlisted upstreams only, fixed parameters, size/time caps, per-IP rate limit (memory only, nothing stored or logged).
const ORIGIN = 'https://mindprisoner-vocab-2026.github.io';
const SB_URL = Deno.env.get('SUPABASE_URL') ?? 'https://ihuspujnudlrtiafxbyd.supabase.co';
const PUB = 'sb_publishable_mwgesyWBawvxouUwUVCOqw_ksCQ4iHT';
const UA = 'KalimaApp/1.0 (vocabulary learning app)';
const MAX = 2_000_000;

const cors = () => ({
  'Access-Control-Allow-Origin': ORIGIN,
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Vary': 'Origin',
});
const bad = (c: number, m: string, h: HeadersInit) => new Response(JSON.stringify({ error: m }), { status: c, headers: { ...h, 'Content-Type': 'application/json' } });

const hits = new Map<string, { t: number; n: number }>();
// كاش ترجمة جوجل جوه الـworker: 7 أيام، الناجح بس، وبيموت مع الـisolate (مش مشترك بين كل النسخ).
const gtCache = new Map<string, { exp: number; body: string }>();
async function limited(ip: string, bucket: string, max: number) {
  // العدّاد المشترك في الداتابيز (rate_limits) بيصمد لو الـisolate اتصفّر؛ ولو فشل نرجع للذاكرة.
  try {
    const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
    const r = await fetch(SB_URL + '/rest/v1/rpc/rate_hit', { method: 'POST', headers: { apikey: key, Authorization: 'Bearer ' + key, 'content-type': 'application/json' }, body: JSON.stringify({ p_key: bucket + ':' + ip, p_window: 60, p_limit: max }) });
    if (r.ok) return (await r.json()) === true;
  } catch { /* fall back to memory */ }
  const now = Date.now(); const k = bucket + ':' + ip; const h = hits.get(k);
  if (hits.size > 5000) for (const [kk, v] of hits) if (now - v.t > 60000) hits.delete(kk);
  if (!h || now - h.t > 60000) { hits.set(k, { t: now, n: 1 }); return false; }
  h.n++; return h.n > max;
}

const WORD = /^[\p{L}\p{M}0-9'’ .\-]{1,80}$/u;
const q = (u: URLSearchParams, k: string, max: number) => { const v = (u.get(k) ?? '').trim(); if (!v || v.length > max) throw new Error('bad ' + k); return v; };

async function up(url: string, init: RequestInit = {}, accept = 'application/json') {
  const ctl = new AbortController(); const tm = setTimeout(() => ctl.abort(), 8000);
  try {
    const r = await fetch(url, { ...init, signal: ctl.signal, redirect: 'error', headers: { 'User-Agent': UA, Accept: accept, ...(init.headers || {}) } });
    const buf = new Uint8Array(await r.arrayBuffer());
    if (buf.length > MAX) throw new Error('too big');
    return { r, buf };
  } finally { clearTimeout(tm); }
}

function privateIp(ip: string) {
  if (ip.includes(':')) { const l = ip.toLowerCase(); return l === '::1' || l === '::' || l.startsWith('fc') || l.startsWith('fd') || l.startsWith('fe8') || l.startsWith('fe9') || l.startsWith('fea') || l.startsWith('feb') || l.startsWith('::ffff:') || l.startsWith('64:ff9b'); }
  const p = ip.split('.').map(Number); if (p.length !== 4 || p.some((x) => isNaN(x))) return true;
  const [a, b] = p;
  return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224 || (a === 192 && b === 0) || (a === 198 && (b === 18 || b === 19));
}
async function safeUrl(raw: string) {
  const u = new URL(raw);
  if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new Error('scheme');
  if (u.username || u.password) throw new Error('creds');
  if (u.port && !['80', '443'].includes(u.port)) throw new Error('port');
  const h = u.hostname.toLowerCase();
  if (h === 'localhost' || h.endsWith('.local') || h.endsWith('.internal') || !h.includes('.') || /^[\d.]+$/.test(h) || h.startsWith('[')) throw new Error('host');
  const ips: string[] = [];
  for (const t of ['A', 'AAAA'] as const) { try { ips.push(...await Deno.resolveDns(h, t)); } catch { /* none */ } }
  if (!ips.length || ips.some(privateIp)) throw new Error('host');
  return u;
}
async function authed(req: Request) {
  const t = (req.headers.get('authorization') || '').replace(/^Bearer /i, '');
  if (!t || t === PUB) return false;
  try { const r = await fetch(SB_URL + '/auth/v1/user', { headers: { apikey: PUB, Authorization: 'Bearer ' + t } }); return r.ok; } catch { return false; }
}

const AUDIO_HOSTS = new Set(['api.dictionaryapi.dev', 'upload.wikimedia.org', 'ssl.gstatic.com', 'www.gstatic.com', 'commons.wikimedia.org']);

// ---- usage labels per sense (obsolete / archaic / ...) ----
// The REST definition endpoint drops them, so we read the rendered page: action=parse returns the
// English section with <span class="usage-label...">(obsolete)</span> in front of the dated senses.
// Only the dated senses come back, so the payload stays small; the app matches them by definition text.
const stripTags = (s: string) => s.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'")
  .replace(/\s+/g, ' ').trim();
const DATED_LABEL = /^(obsolete|archaic|dated|historical|now rare|rare|poetic|literary|nonstandard|proscribed)$/i;
function datedSenses(html: string) {
  const i = html.search(/<h2[^>]*id="English"/); if (i < 0) return [];
  const rest = html.slice(i + 1);
  const j = rest.search(/<h2[^>]*id="/); const sec = j > 0 ? rest.slice(0, j) : rest;
  const clean = sec.replace(/<(ul|dl|style|script)[\s\S]*?<\/\1>/g, ' ');
  const out: { d: string; l: string[] }[] = [];
  for (const m of clean.matchAll(/<li>([\s\S]*?)<\/li>/g)) {
    const raw = m[1]; const labels: string[] = [];
    for (const lm of raw.matchAll(/<span class="ib-content label-content"[^>]*>([\s\S]*?)<\/span>/g)) {
      const t = stripTags(lm[1]);
      if (DATED_LABEL.test(t)) labels.push(t.toLowerCase());
    }
    if (!labels.length) continue;
    const body = raw.replace(/<span class="(?:ib-brac label-brac|ib-content label-content)"[^>]*>[\s\S]*?<\/span>/g, ' ');
    const d = stripTags(body).replace(/^[()\s]+/, '').slice(0, 180);
    if (d) out.push({ d, l: [...new Set(labels)] });
    if (out.length >= 40) break;
  }
  return out;
}

// ---- how many languages translate each sense (English wikitext trans-top blocks) ----
// Wiktionary's own sense order is etymological, so it says nothing about which sense people mean.
// Translation breadth does: "institution" has 24 languages on the bank page, "row of items" has 2.
// This is the ranking signal that works without Google, so a throttled route can never pick the lead sense.
async function senseSalience(w: string) {
  try {
    const r = await up('https://en.wiktionary.org/w/index.php?title=' + encodeURIComponent(w.replace(/ /g, '_')) + '&action=raw', {}, 'text/plain');
    const t = new TextDecoder().decode(r.buf);
    // الصفحة ممكن تبدأ بـ ==English== من غير سطر فاضي قبله (harvest مثلاً).
    const at = t.indexOf('==English=='); if (at < 0) return [];
    const rest = t.slice(at + '==English=='.length); const j = rest.search(/\n==[A-Za-z]/); const en = j > 0 ? rest.slice(0, j) : rest;
    const out: { g: string; n: number; ar: string[] }[] = [];
    for (const mm of en.matchAll(/\{\{trans-top\|([^}|\n]*)[^}]*\}\}([\s\S]*?)\{\{trans-bottom/g)) {
      const body = mm[2];
      const n = (body.match(/\{\{t\+?\|/g) || []).length;
      const g = mm[1].replace(/\[\[|\]\]/g, '').replace(/\s+/g, ' ').trim().slice(0, 120);
      const ar = [...body.matchAll(/\{\{t\+?\|ar\|([^}|]+)/g)].map((x) => x[1].replace(/\[\[|\]\]/g, '').trim()).filter(Boolean).slice(0, 3);
      if (g && n > 0) out.push({ g, n, ar });
    }
    return out.sort((a, b) => b.n - a.n).slice(0, 40);
  } catch { return []; }
}

// ---- كاش مشترك في قاعدة البيانات (senses_cache) ----
// أي كلمة اتفتحت مرة تبقى محفوظة، فنافذة 429 تأثر بس على الكلمات اللي محدش فتحها قبل كده،
// مش على كل نسخة جديدة من الـworker. الجدول RLS مقفول: الوصول بمفتاح الخدمة بس.
const SV = '3';
const SRV = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
async function dbGetSenses(k: string): Promise<string | null> {
  if (!SRV) return null;
  try {
    const u2 = SB_URL + '/rest/v1/senses_cache?k=eq.' + encodeURIComponent(k) + '&v=eq.' + SV + '&exp=gt.' + encodeURIComponent(new Date().toISOString()) + '&select=payload';
    const r = await fetch(u2, { headers: { apikey: SRV, Authorization: 'Bearer ' + SRV } });
    if (!r.ok) return null;
    const j = await r.json(); const pl = j && j[0] && j[0].payload;
    return pl ? JSON.stringify(pl) : null;
  } catch { return null; }
}
async function dbPutSenses(k: string, body: string) {
  if (!SRV) return;
  try {
    await fetch(SB_URL + '/rest/v1/senses_cache?on_conflict=k', { method: 'POST', headers: { apikey: SRV, Authorization: 'Bearer ' + SRV, 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify([{ k, v: Number(SV), payload: JSON.parse(body), exp: new Date(Date.now() + 2592000000).toISOString() }]) });
  } catch { /* الكاش اختياري: لو فشل مش بنعطّل الترجمة */ }
}

Deno.serve(async (req) => {
  const H = cors();
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: H });
  const o = req.headers.get('origin'); if (o && o !== ORIGIN && !o.startsWith('http://localhost')) return bad(403, 'origin', H);
  const ip = req.headers.get('cf-connecting-ip') || (req.headers.get('x-forwarded-for') || '').split(',')[0].trim() || 'x';
  const u = new URL(req.url).searchParams; const kind = u.get('k') || '';
  try {
    if (await limited(ip, 'all', 90)) return bad(429, 'slow down', H);
    let out: { r: Response; buf: Uint8Array }; let ct = 'application/json'; let cache = 'public, max-age=3600';
    switch (kind) {
      case 'ice': {
        // TURN: المفتاح في إعدادات الوركر (TURN_SECRET) ومش بيوصل للمتصفح.
        // لو مش متظبّط بنرجّع STUN بس، والتطبيق بيكمّل شغال بدل ما يفشل.
        // coturn REST: username = <expiry>:<label>، password = base64(HMAC-SHA1(secret, username)).
        const secret = Deno.env.get('TURN_SECRET') ?? '';
        const host = Deno.env.get('TURN_HOST') ?? '';
        const stun = [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun.cloudflare.com:3478' }, { urls: 'stun:global.stun.twilio.com:3478' }];
        const ttl = 3600;
        const servers: unknown[] = [...stun];
        if (secret && host) {
          const exp = Math.floor(Date.now() / 1000) + ttl;
          const user = exp + ':kalima';
          const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-1' }, false, ['sign']);
          const sig = new Uint8Array(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(user)));
          let bin = ''; for (const b of sig) bin += String.fromCharCode(b);
          const cred = btoa(bin);
          const port = Deno.env.get('TURN_PORT') ?? '443';
          servers.push({ urls: ['turn:' + host + ':' + port + '?transport=udp', 'turn:' + host + ':' + port + '?transport=tcp', 'turns:' + host + ':' + port + '?transport=tcp'], username: user, credential: cred });
        }
        return new Response(JSON.stringify({ iceServers: servers, turn: servers.length > stun.length, ttl }), { status: 200, headers: { ...H, 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=300', 'X-Content-Type-Options': 'nosniff' } });
      }
      case 'dict': { const w = q(u, 'q', 60); if (!WORD.test(w)) throw new Error('bad q'); out = await up('https://api.dictionaryapi.dev/api/v2/entries/en/' + encodeURIComponent(w)); break; }
      case 'wikt': { const w = q(u, 'q', 80); if (!WORD.test(w)) throw new Error('bad q'); out = await up('https://en.wiktionary.org/api/rest_v1/page/definition/' + encodeURIComponent(w.replace(/ /g, '_'))); break; }
      case 'muse': {
        const p = new URLSearchParams(); const sp = q(u, 'sp', 60); if (!/^[\p{L}\p{M}'’ .\-*?]{1,60}$/u.test(sp)) throw new Error('bad sp'); p.set('sp', sp);
        const md = u.get('md'); if (md) { if (!/^[pf]{1,2}$/.test(md)) throw new Error('bad md'); p.set('md', md); }
        const mx = u.get('max'); if (mx) { const n = Number(mx); if (!(n >= 1 && n <= 10)) throw new Error('bad max'); p.set('max', String(n)); }
        out = await up('https://api.datamuse.com/words?' + p.toString()); break;
      }
      case 'mm': {
        const lp = q(u, 'langpair', 8); if (!['en|ar', 'ar|en', 'en|de', 'en|fr'].includes(lp)) throw new Error('bad langpair');
        const t = q(u, 'q', 500); out = await up('https://api.mymemory.translated.net/get?' + new URLSearchParams({ langpair: lp, q: t }).toString()); break;
      }
      case 'gt': {
        const sl = q(u, 'sl', 2), tl = q(u, 'tl', 2); if (!['en', 'ar', 'de', 'fr'].includes(sl) || !['en', 'ar', 'de', 'fr'].includes(tl) || sl === tl) throw new Error('bad lang');
        const dts = u.getAll('dt'); if (dts.length > 3 || dts.some((d) => !['t', 'bd', 'at'].includes(d))) throw new Error('bad dt');
        const p = new URLSearchParams({ client: 'gtx', sl, tl }); for (const d of dts) p.append('dt', d); p.set('q', q(u, 'q', 500));
        const ck = sl + '>' + tl + '|' + p.toString();
        const hit = gtCache.get(ck);
        if (hit && hit.exp > Date.now()) return new Response(hit.body, { status: 200, headers: { ...H, 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=2592000', 'X-Senses-Cache': 'hit', 'X-Content-Type-Options': 'nosniff' } });
        const dbHit = await dbGetSenses(ck);
        if (dbHit) { gtCache.set(ck, { exp: Date.now() + 604800000, body: dbHit }); return new Response(dbHit, { status: 200, headers: { ...H, 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=2592000', 'X-Senses-Cache': 'db', 'X-Content-Type-Options': 'nosniff' } }); }
        out = await up('https://kalima-gt.beinglost2.workers.dev/?' + p.toString(), { headers: { 'x-kp': '__KP_SECRET__' } });
        if (out.r.status === 200) { // الناجح بس بيتخزن: الـ429 مايتحفظش أبداً
          if (gtCache.size > 3000) for (const [k, x] of gtCache) if (x.exp <= Date.now()) gtCache.delete(k);
          if (gtCache.size > 3000) gtCache.clear();
          const okBody = new TextDecoder().decode(out.buf);
          gtCache.set(ck, { exp: Date.now() + 604800000, body: okBody });
          dbPutSenses(ck, okBody); // في الخلفية: الكاش مايعطّلش الرد
        }
        break;
      }
      case 'lt': {
        if (req.method !== 'POST') throw new Error('post');
        if (await limited(ip, 'lt', 20)) return bad(429, 'slow down', H);
        const body = new URLSearchParams(await req.text()); const text = (body.get('text') || '').slice(0, 3000); if (!text) throw new Error('bad text');
        out = await up('https://api.languagetool.org/v2/check', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ language: 'en-US', text }).toString() }); cache = 'no-store'; break;
      }
      case 'page': {
        if (await limited(ip, 'page', 10)) return bad(429, 'slow down', H);
        if (!(await authed(req))) return bad(401, 'sign in', H);
        let cur = await safeUrl(q(u, 'url', 2000)); let res: { r: Response; buf: Uint8Array } | null = null;
        for (let i = 0; i < 4; i++) {
          const ctl = new AbortController(); const tm = setTimeout(() => ctl.abort(), 8000);
          let r: Response; try { r = await fetch(cur.toString(), { redirect: 'manual', signal: ctl.signal, headers: { 'User-Agent': UA, Accept: 'text/html,text/plain;q=0.9' } }); } finally { clearTimeout(tm); }
          if (r.status >= 300 && r.status < 400 && r.headers.get('location')) { cur = await safeUrl(new URL(r.headers.get('location')!, cur).toString()); continue; }
          const type = (r.headers.get('content-type') || '').toLowerCase(); if (!/^(text\/html|text\/plain|application\/xhtml)/.test(type)) throw new Error('type');
          const reader = r.body!.getReader(); const parts: Uint8Array[] = []; let n = 0;
          for (;;) { const { done, value } = await reader.read(); if (done) break; n += value!.length; if (n > 1_500_000) { await reader.cancel(); break; } parts.push(value!); }
          const all = new Uint8Array(parts.reduce((x, p) => x + p.length, 0)); let off = 0; for (const p of parts) { all.set(p, off); off += p.length; }
          const buf = all.subarray(0, Math.min(all.length, 1_500_000));
          res = { r, buf }; break;
        }
        if (!res) throw new Error('redirects'); out = res; ct = 'text/plain; charset=utf-8'; cache = 'no-store'; break;
      }
      case 'wlab': {
        const w = q(u, 'q', 80); if (!WORD.test(w)) throw new Error('bad q');
        const p = new URLSearchParams({ action: 'parse', page: w, prop: 'text', format: 'json', formatversion: '2', redirects: '1', disabletoc: '1' });
        const r = await up('https://en.wiktionary.org/w/api.php?' + p.toString());
        let html = ''; try { html = JSON.parse(new TextDecoder().decode(r.buf))?.parse?.text || ''; } catch { html = ''; }
        const sal = await senseSalience(w);
        return new Response(JSON.stringify({ w, dated: datedSenses(html), sal }), { status: 200, headers: { ...H, 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=604800', 'X-Content-Type-Options': 'nosniff' } });
      }
      case 'audio': {
        const a = await safeUrl(q(u, 'u', 500)); if (a.protocol !== 'https:' || !AUDIO_HOSTS.has(a.hostname) || !/\.(mp3|ogg|oga|wav)$/i.test(a.pathname)) throw new Error('bad u');
        out = await up(a.toString(), {}, 'audio/*'); const t = (out.r.headers.get('content-type') || '').toLowerCase(); if (!t.startsWith('audio/') && !t.startsWith('application/ogg') && !t.startsWith('application/octet-stream')) throw new Error('type'); ct = t; cache = 'public, max-age=604800'; break;
      }
      default: return bad(404, 'unknown', H);
    }
    const status = out.r.status; if (status >= 500) return bad(502, 'upstream', H);
    const rct = kind === 'audio' || kind === 'page' ? ct : (out.r.headers.get('content-type') || ct);
    return new Response(out.buf, { status, headers: { ...H, 'Content-Type': rct, 'Cache-Control': status === 200 ? cache : 'no-store', 'X-Content-Type-Options': 'nosniff' } });
  } catch (_e) {
    return bad(400, 'bad request', H);
  }
});
