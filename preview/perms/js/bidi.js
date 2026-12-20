// عزل النص الأجنبي جوه واجهة عربية (والعكس): النقطة والأقواس ما تقفزش لأول السطر.
// من غير ما نلمس css/styles.css (فيه كود مستني موافقة).
const CSS = `
[dir="ltr"]{direction:ltr;unicode-bidi:isolate;text-align:left}
[dir="rtl"]{direction:rtl;unicode-bidi:isolate;text-align:right}
[dir="rtl"]{unicode-bidi:isolate}
[lang="de"],[lang="fr"],[lang="en"]{unicode-bidi:isolate}
html[dir="rtl"] [dir="ltr"]{text-align:left}
html[dir="ltr"] [dir="rtl"]{text-align:right}
`;
export function ensureBidiCss() {
  if (document.getElementById('bidi-css')) return;
  const s = document.createElement('style'); s.id = 'bidi-css'; s.textContent = CSS; document.head.append(s);
}
