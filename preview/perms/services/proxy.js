// All outside requests go through our own Supabase edge function (kproxy), so no third-party service ever sees the user's IP.
// kproxy only talks to a fixed allowlist, has per-IP rate limits, and stores/logs nothing.
const BASE = 'https://ihuspujnudlrtiafxbyd.supabase.co/functions/v1/kproxy';
export const kUrl = (k, params = {}) => BASE + '?' + new URLSearchParams({ k, ...params }).toString();
// علامات المعاني (obsolete/archaic/dated) من صفحة ويكشنري نفسها: راوت واحد للكلمة، بيتكاش أسبوع في المتصفح.
export const wlabUrl = (q) => kUrl('wlab', { q });

// Maps a known upstream URL to the same call through kproxy. Returns null when the URL is not one we proxy.
export function proxied(url) {
  let u; try { u = new URL(url); } catch { return null; }
  if (u.pathname.includes('/functions/v1/kproxy')) return u.href; // نداء بروكسي جاهز: بيعدي زي ما هو (الكاش والحاجز في fetchJson)
  const p = u.searchParams;
  switch (u.hostname) {
    case 'api.dictionaryapi.dev': return kUrl('dict', { q: decodeURIComponent(u.pathname.split('/').pop()) });
    case 'en.wiktionary.org': return kUrl('wikt', { q: decodeURIComponent(u.pathname.split('/').pop()).replace(/_/g, ' ') });
    case 'api.datamuse.com': { const o = { sp: p.get('sp') || '' }; if (p.get('md')) o.md = p.get('md'); if (p.get('max')) o.max = p.get('max'); return kUrl('muse', o); }
    case 'api.mymemory.translated.net': return kUrl('mm', { langpair: p.get('langpair') || '', q: p.get('q') || '' });
    case 'translate.googleapis.com': {
      const sp = new URLSearchParams({ k: 'gt', sl: p.get('sl') || '', tl: p.get('tl') || '' });
      for (const d of p.getAll('dt')) sp.append('dt', d); sp.set('q', p.get('q') || ''); return BASE + '?' + sp.toString();
    }
    default: return null;
  }
}
// Audio files (pronunciations) are streamed through the proxy too, so the browser never contacts the audio host.
export const audioUrl = (src) => { try { const u = new URL(src, location.href); return u.origin === location.origin || u.protocol === 'blob:' || u.protocol === 'data:' ? src : kUrl('audio', { u: u.href }); } catch { return src; } };
