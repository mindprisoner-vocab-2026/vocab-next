// سجل التغييرات اللي بتظهر للمستخدم مرة واحدة لكل إصدار.
// الإصلاحات الصغيرة والتغييرات الجوّانية مش بتتكتب هنا، عشان الإعلان يفضل للحاجات اللي ليها معنى.
// كل سطر: v = نفس VERSION في js/version.js، وitems بأربع لغات.
export const CHANGELOG = [
  {
    v: '2026.12.04',
    date: '2026-12-04',
    items: {
      ar: [
        'أيقونة جديدة للتطبيق وشكل أنضف.',
        'تختار لغة الواجهة من الإعدادات: عربي، إنجليزي، ألماني، فرنسي. الصفحات بتتترجم واحدة واحدة.',
        'لوحة مظهر جديدة: ١٧ ثيم، ألوان من عندك، خط وحجم.',
      ],
      en: [
        'A new app icon and a cleaner look.',
        'Pick the interface language in Settings: Arabic, English, German or French. Pages are being translated one by one.',
        'A new appearance panel: 17 themes, your own colours, font and text size.',
      ],
      de: [
        'Neues App-Symbol und ein aufgeräumteres Aussehen.',
        'Die Sprache der Oberfläche wählst du in den Einstellungen: Arabisch, Englisch, Deutsch oder Französisch. Die Seiten werden nach und nach übersetzt.',
        'Neue Aussehen-Leiste: 17 Themen, eigene Farben, Schrift und Textgröße.',
      ],
      fr: [
        'Une nouvelle icône et un look plus net.',
        'Choisis la langue de l’interface dans les réglages : arabe, anglais, allemand ou français. Les pages sont traduites petit à petit.',
        'Un nouveau panneau d’apparence : 17 thèmes, tes propres couleurs, la police et la taille du texte.',
      ],
    },
  },
];
