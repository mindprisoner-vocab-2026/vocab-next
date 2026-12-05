// كارت مشاركة: صورة بسيطة فيها عدد الكلمات اللي اتعلمها. بتترسم على كانفس على الجهاز — مفيش سيرفر ولا حساب.
import { h } from '../js/dom.js';
import { icon } from './icons.js';
import { openModal } from './modal.js';
import { t as tr, getLang } from '../js/i18n.js';

const W = 1080; const H = 1350;
// الأرقام العربية بتترسم بخط IBM Plex Sans Arabic Bold (SIL OFL 1.1، الترخيص في fonts/OFL-IBMPlexSansArabic.txt):
// subset فيه ١٠ أرقام بس (~١٫٥ كيلو، متضمّن في الكود). ليه؟ لأن خطوط النظام في الكانفس بترسم الصفر العربي مربع/معيّن
// كبير، وده بيبان كأنه مربع ناقص. Plex بيرسمه نقطة مدورة واضحة.
// من غيره الكانفس بياخد الأرقام من خط النظام، وفي متصفحات مفيش فيها الأرقام العربية بتبان مربعات فاضية.
let fontReady = null;
// خط الأرقام معرّف في css/styles.css؛ هنا بس بنستنى تحميله قبل ما نرسم.
function ensureDigitFont() {
  if (fontReady) return fontReady;
  try { fontReady = document.fonts.load('800 210px KalimaDigits').catch(() => {}); } catch { fontReady = Promise.resolve(); }
  return fontReady;
}
const DIG = '٠١٢٣٤٥٦٧٨٩';
const localNum = (n) => (getLang() === 'ar' ? String(n).replace(/[0-9]/g, (d) => DIG[+d]) : String(n));
const cssVar = (name, fallback) => {
  try { const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim(); return v || fallback; } catch { return fallback; }
};

// بيرسم الكارت ويرجّع canvas. الأرقام واللون بيتبعوا ثيم المستخدم، فالكارت بيطلع بشكل التطبيق اللي هو شايفه.
export async function drawShareCard({ learned, streak = 0, listName = '' }) {
  await ensureDigitFont();
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d');
  const primary = cssVar('--primary', '#2f5bd8'); const surface = cssVar('--surface', '#ffffff'); const text = cssVar('--text', '#161b26'); const muted = cssVar('--muted', '#5a6475');
  const g = x.createLinearGradient(0, 0, W, H); g.addColorStop(0, primary); g.addColorStop(1, '#101a33');
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  // دوائر خفيفة في الخلفية
  x.globalAlpha = 0.10; x.fillStyle = '#fff';
  for (const [cx, cy, r] of [[140, 210, 120], [940, 330, 90], [880, 1180, 150], [120, 1080, 70]]) { x.beginPath(); x.arc(cx, cy, r, 0, Math.PI * 2); x.fill(); }
  x.globalAlpha = 1;
  // الكارت الأبيض
  const pad = 70; const cardY = 300; const cardH = 750;
  x.fillStyle = surface; x.beginPath(); x.roundRect(pad, cardY, W - pad * 2, cardH, 48); x.fill();
  // البراند
  const rtl = getLang() === 'ar';
  x.fillStyle = '#fff'; x.textAlign = 'center'; x.direction = rtl ? 'rtl' : 'ltr';
  x.font = '700 64px "KalimaDigits", system-ui, "Noto Sans Arabic", "Geeza Pro", Tahoma, sans-serif'; x.fillText('كلمة', W / 2, 160);
  x.font = '400 34px "KalimaDigits", system-ui, "Noto Sans Arabic", "Geeza Pro", Tahoma, sans-serif'; x.globalAlpha = 0.85;
  x.fillText(tr('sh.brand_line'), W / 2, 218); x.globalAlpha = 1;
  // الرقم الكبير
  x.fillStyle = primary; x.font = '800 210px "KalimaDigits", system-ui, "Noto Sans Arabic", "Geeza Pro", Tahoma, sans-serif'; x.fillText(localNum(learned), W / 2, cardY + 300);
  x.fillStyle = text; x.font = '700 52px "KalimaDigits", system-ui, "Noto Sans Arabic", "Geeza Pro", Tahoma, sans-serif'; x.fillText(tr('sh.words_learned'), W / 2, cardY + 390);
  if (listName) { x.fillStyle = muted; x.font = '400 34px "KalimaDigits", system-ui, "Noto Sans Arabic", "Geeza Pro", Tahoma, sans-serif'; x.fillText(listName, W / 2, cardY + 448); }
  if (streak > 0) {
    x.fillStyle = muted; x.font = '600 40px "KalimaDigits", system-ui, "Noto Sans Arabic", "Geeza Pro", Tahoma, sans-serif';
    x.fillText(tr('sh.streak', { n: streak }), W / 2, cardY + 540);
  }
  x.fillStyle = muted; x.font = '400 36px "KalimaDigits", system-ui, "Noto Sans Arabic", "Geeza Pro", Tahoma, sans-serif';
  x.fillText(tr('sh.card_footer'), W / 2, cardY + 660);
  // تحت الكارت
  x.fillStyle = '#fff'; x.globalAlpha = 0.9; x.font = '400 30px "KalimaDigits", system-ui, sans-serif';
  x.direction = 'ltr'; x.fillText('mindprisoner-vocab-2026.github.io/vocab-next', W / 2, H - 90); x.globalAlpha = 1;
  return c;
}

function saveBlob(blob, name = 'kalima-card.png') {
  const url = URL.createObjectURL(blob);
  const a = h('a', { href: url, download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

// زرار «كارت المشاركة» + المعاينة. لو المتصفح بيدعم المشاركة بالملفات بنعرض زرار مشاركة، وإلا تنزيل بس.
export function shareCardButton({ learned, streak = 0, listName = '' }) {
  return h('button', {
    class: 'btn', type: 'button', onclick: async () => {
      const canvas = await drawShareCard({ learned, streak, listName });
      const img = h('img', { src: canvas.toDataURL('image/png'), alt: tr('sh.preview_alt'), style: 'width:100%;border-radius:14px;display:block' });
      const blob = await new Promise((res) => canvas.toBlob(res, 'image/png'));
      const file = blob ? new File([blob], 'kalima-card.png', { type: 'image/png' }) : null;
      const actions = [h('button', { class: 'btn', type: 'button', onclick: () => { if (blob) saveBlob(blob); } }, [icon('download'), tr('sh.download')])];
      if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
        actions.push(h('button', {
          class: 'btn primary', type: 'button', onclick: async () => {
            try { await navigator.share({ files: [file], title: tr('sh.share_title') }); } catch { /* المستخدم قفل المشاركة */ }
          }
        }, [icon('share'), tr('sh.share')]));
      }
      openModal({ title: tr('sh.title'), body: h('div', {}, img, h('p', { class: 'muted small' }, tr('sh.lead'))), actions });
    }
  }, [icon('share'), tr('sh.button')]);
}
