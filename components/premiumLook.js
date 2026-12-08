// الشكل الفخم: خط عناوين لكل عالم، محمّل من ملفات محفوظة مع التطبيق (رخصة OFL معاها في fonts/theme).
// مفتاح واحد في services/flags.js — لما نيجي نخليه مدفوع، بيتقفل بسطر واحد (premiumLook: false).
// الخطوط للعناوين والكلمة نفسها بس، مش لنص الشرح ولا الأمثلة.
import { FLAGS } from '../services/flags.js';

const FONTS = `
@font-face{font-family:'KFraktur';src:url('fonts/theme/unifrakturmaguntia-UnifrakturMaguntia-Book.ttf') format('truetype');font-display:swap;font-weight:400;font-style:normal}
@font-face{font-family:'KScript';src:url('fonts/theme/parisienne-Parisienne-Regular.ttf') format('truetype');font-display:swap;font-weight:400;font-style:normal}
@font-face{font-family:'KRuqaa';src:url('fonts/theme/arefruqaa-ArefRuqaa-Regular.ttf') format('truetype');font-display:swap;font-weight:400;font-style:normal}
`;

const HEAD = {
  de: "'KFraktur', Georgia, 'Times New Roman', serif",
  fr: "'KScript', 'Segoe Script', Georgia, serif",
  ar: "'KRuqaa', 'Aref Ruqaa', Georgia, serif",
};

export function premiumHeadFont(lang) { return HEAD[lang] || ''; }

export function mountPremiumLook() {
  if (!FLAGS.premiumLook) return false;
  const lang = document.documentElement.lang || 'ar';
  const RULES = {
    de: "html[lang=\"de\"] .word-title{font-family:'KFraktur',Georgia,serif}",
    fr: "html[lang=\"fr\"] .word-title{font-family:'KScript','Segoe Script',Georgia,serif}",
    // قواعد styles.css للعربي بتاخد --ar-font-head، و applyTheme بيمسحه مع كل رسمة، فبنحط القاعدة بنفسها بعد الملف
    ar: "html[lang=\"ar\"] .word-title,[dir=rtl] h1,[dir=rtl] h2,[dir=rtl] h3,.ar h1,.ar h2,.ar h3{font-family:'KRuqaa','Aref Ruqaa',Georgia,serif}",
  };
  let s = document.getElementById('premium-fonts');
  if (!s) {
    s = document.createElement('style');
    s.id = 'premium-fonts';
    document.head.append(s);
  }
  const css = FONTS + (RULES[lang] || '');
  if (s.dataset.lang !== lang) { s.textContent = css; s.dataset.lang = lang; }
  const f = HEAD[lang];
  if (f) {
    // العربي بياخد خط العناوين من --ar-font-head (قاعدة [dir=rtl] في styles.css)، واللاتيني من --app-font-head.
    // applyTheme بيكتبهم inline عادي، فبنكتبهم important عشان ما يتلغوش.
    const v = lang === 'ar' ? '--ar-font-head' : '--app-font-head';
    document.documentElement.style.setProperty(v, f, 'important');
    document.documentElement.dataset.premium = '1';
  }
  return true;
}
