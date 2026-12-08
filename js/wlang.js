// لغة كل كلمة، متخزنة مع الكلمة نفسها أول ما تتضاف. مفتاح صغير في localStorage.
const KEY = 'kalima-wlang';
let cache = null;
function read() { if (cache) return cache; try { cache = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch { cache = {}; } return cache; }
function write() { try { localStorage.setItem(KEY, JSON.stringify(cache)); } catch { /* مش حرج */ } }
export const getWL = (w) => read()[String(w || '').trim().toLowerCase()] || '';
export function setWL(w, lang) { const k = String(w || '').trim().toLowerCase(); if (!k || !lang) return; const m = read(); if (m[k] === lang) return; m[k] = lang; write(); }
export const allWL = () => Object.assign({}, read());

// الاختيار اليدوي من الپيل بيتعلّم لوحده، عشان مسحة التصليح ما تلمسوش.
const MKEY = 'kalima-wlang-manual';
let mcache = null;
function mread() { if (mcache) return mcache; try { mcache = JSON.parse(localStorage.getItem(MKEY) || '{}') || {}; } catch { mcache = {}; } return mcache; }
export const isManualWL = (w) => !!mread()[String(w || '').trim().toLowerCase()];
export function markManualWL(w) { const k = String(w || '').trim().toLowerCase(); if (!k) return; const m = mread(); if (m[k]) return; m[k] = 1; try { localStorage.setItem(MKEY, JSON.stringify(m)); } catch { /* ignore */ } }
