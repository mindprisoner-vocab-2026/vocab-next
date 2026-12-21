// ثيمات المستند: ستة أشكال لصفحة النص والمستند بس (مش للتطبيق كله). بتتطبّق على body وقت ما تكون الشاشة نص/مستند، وبتتشال أول ما المستخدم يخرج.
// الكلمة القابلة للضغط، كارت الكلمة، ونافذة اختيار المعنى كلهم بياخدوا نفس المتغيرات لأنهم جوه body.
// الخط: لو المستخدم اختار خط بنفسه من «المظهر» (خط التطبيق أو العربي) خطه هو اللي يمشي على نص المستند، وإلا بياخد خط الثيم.
import { mixHex, contrast, hexA, readableOn } from '../components/themeChooser.js';
import { getSettings, worldSettings } from './store.js';
import { eyeTint } from '../components/eyeComfort.js';

const SERIF = 'Georgia,"Times New Roman","Noto Naskh Arabic",serif';
const SANS = 'ui-sans-serif,system-ui,-apple-system,"Segoe UI","Noto Sans Arabic",sans-serif';
export const DOC_THEMES = [
  { id: 'paper', dark: false, bg: '#f4efe4', surface: '#faf6ec', text: '#241f17', muted: '#6b6152', p: '#8a5a1f', border: '#ded4c0', radius: 4, shadow: 'none', font: SERIF },
  { id: 'night', dark: true, bg: '#12100e', surface: '#1b1815', text: '#e8ddc8', muted: '#a4977f', p: '#d9a94a', border: '#2c2723', radius: 16, shadow: 'none', font: SERIF },
  { id: 'minimal', dark: false, bg: '#ffffff', surface: '#ffffff', text: '#111111', muted: '#6b6b6b', p: '#111111', border: '#e8e8e8', radius: 0, shadow: 'none', font: SANS },
  { id: 'warm', dark: false, bg: '#fff7f2', surface: '#ffffff', text: '#2a1f1a', muted: '#7b6a61', p: '#b8461f', border: '#f2e0d5', radius: 22, shadow: '0 6px 18px rgba(180,90,50,.10)', font: SANS },
  { id: 'magazine', dark: false, bg: '#fbf9f4', surface: '#ffffff', text: '#141414', muted: '#5c5c5c', p: '#9b1c1c', border: '#e8e2d6', radius: 2, shadow: 'none', font: SERIF },
  { id: 'mint', dark: false, bg: '#f2f7f4', surface: '#ffffff', text: '#16241d', muted: '#5f7469', p: '#1f7a5a', border: '#d8e6de', radius: 18, shadow: '0 2px 10px rgba(20,70,50,.06)', font: SANS },
];
export const docThemeIds = ['default', ...DOC_THEMES.map((x) => x.id)];
const VARS = ['--bg', '--surface', '--text', '--muted', '--primary', '--primary-d', '--primary-soft', '--on-primary', '--primary-text', '--border', '--radius', '--shadow', '--ok', '--bad', '--warn', '--learning', '--learned', '--dt-font'];
const DOC_ROUTES = new Set(['scan', 'document', 'doc']);
let metaBefore = null;

export function clearDocTheme() {
  const b = document.body; if (!b) return;
  for (const v of VARS) b.style.removeProperty(v);
  b.style.removeProperty('color-scheme'); delete b.dataset.doctheme;
  if (metaBefore !== null) { const m = document.querySelector('meta[name=theme-color]'); if (m) m.content = metaBefore; metaBefore = null; }
}
export function applyDocTheme(id, userFont, settings) {
  const th = DOC_THEMES.find((x) => x.id === id); if (!th) { clearDocTheme(); return null; }
  const b = document.body; const st = b.style; const { p, dark } = th; const tt = eyeTint({ bg: th.bg, surf: th.surface, border: th.border, text: th.text }, settings, dark, mixHex, contrast); const { bg, surf, text, border } = tt;
  const grounds = [bg, surf, mixHex(bg, text, 0.1), mixHex(surf, text, 0.1), mixHex(bg, p, dark ? 0.24 : 0.13), mixHex(surf, p, dark ? 0.24 : 0.13)];
  const safe = (c, min) => { for (let k = 0; k <= 1.001; k += 0.04) { const o = k ? mixHex(c, text, k) : c; if (grounds.every((g) => contrast(o, g) >= min)) return o; } return text; };
  st.setProperty('--bg', bg); st.setProperty('--surface', surf); st.setProperty('--text', text); st.setProperty('--border', border);
  st.setProperty('--muted', safe(th.muted, 4.8));
  st.setProperty('--primary', p); st.setProperty('--primary-d', mixHex(p, dark ? '#ffffff' : '#000000', 0.18));
  st.setProperty('--primary-soft', hexA(p, dark ? 0.24 : 0.13)); st.setProperty('--on-primary', readableOn(p)); st.setProperty('--primary-text', safe(p, 4.8));
  st.setProperty('--radius', th.radius + 'px'); st.setProperty('--shadow', th.shadow);
  const SEM = dark ? { ok: '#4cc28f', bad: '#ff8a8a', warn: '#ffcf70', learning: '#e6aa4c', learned: '#4cc28f' } : { ok: '#1f8a5b', bad: '#c93c3c', warn: '#8a5a00', learning: '#b7791f', learned: '#1f8a5b' };
  for (const [k, v] of Object.entries(SEM)) st.setProperty('--' + k, safe(v, 4.8));
  if (userFont) st.removeProperty('--dt-font'); else st.setProperty('--dt-font', th.font);
  st.setProperty('color-scheme', dark ? 'dark' : 'light'); b.dataset.doctheme = th.id;
  const m = document.querySelector('meta[name=theme-color]'); if (m) { if (metaBefore === null) metaBefore = m.content; m.content = bg; }
  return th;
}
// بيتنادى من الراوتر عند كل تنقل، ومن اختيار المستخدم.
export async function syncDocTheme(routeName) {
  if (!DOC_ROUTES.has(routeName)) { clearDocTheme(); return; }
  const s = await getSettings(); const userFont = (s.font && s.font !== 'system') || (s.fontAr && s.fontAr !== 'system');
  applyDocTheme(worldSettings(s).docTheme || 'default', userFont, s);
}
export const themeStats = () => DOC_THEMES.map((th) => ({ id: th.id, text: contrast(th.text, th.bg), muted: contrast(th.muted, th.bg), primary: contrast(th.p, th.surface) }));
