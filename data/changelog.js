// سجل التغييرات اللي بتظهر للمستخدم مرة واحدة لكل إصدار.
// الإصلاحات الصغيرة والتغييرات الجوّانية مش بتتكتب هنا، عشان الإعلان يفضل للحاجات اللي ليها معنى.
// كل سطر: v = نفس VERSION في js/version.js، وitems بأربع لغات.
export const CHANGELOG = [
  {
    v: '2026.12.06',
    date: '2026-12-06',
    items: {
      ar: [
        'شارك ملف من أي مكان على تليفونك، أو افتح PDF ووورد ونص جوّه التطبيق على طول.',
        'إعدادات صوت جديدة في صفحة الكلمة.',
        'شارة نوع الملف بقت صح: ملف النص مكتوب جنبه «نص» مش «وورد».',
        'رجّعنا جمل السياق اللي كانت بتتمسح من تحت الكلمة، والتنضيف بقى ما يمسحهاش تاني.',
        'إشعارات عربية مظبوطة بدل الرموز المشفّرة.',
      ],
      en: [
        'Share a file from anywhere on your phone, or open a PDF, Word file or text and it opens inside the app.',
        'New voice settings on the word page.',
        'The file-type badge is right now: a text file says "text", not "Word".',
        'Context sentences under a word were being deleted; they are back, and cleaning no longer removes them.',
        'Arabic notifications show proper Arabic instead of garbled symbols.',
      ],
      de: [
        'Teile eine Datei von überall auf deinem Handy, oder öffne PDF, Word oder Text direkt in der App.',
        'Neue Stimme-Einstellungen auf der Wortseite.',
        'Die Dateityp-Markierung stimmt jetzt: Eine Textdatei zeigt „Text“, nicht „Word“.',
        'Satzbeispiele unter einem Wort wurden gelöscht; sie sind zurück, und die Bereinigung löscht sie nicht mehr.',
        'Arabische Benachrichtigungen zeigen echtes Arabisch statt Zeichensalat.',
      ],
      fr: [
        'Partage un fichier depuis n’importe où sur ton téléphone, ou ouvre un PDF, un fichier Word ou un texte directement dans l’app.',
        'Nouveaux réglages de voix sur la fiche du mot.',
        'Le badge du type de fichier est juste : un fichier texte affiche « texte », pas « Word ».',
        'Les phrases d’exemple sous un mot étaient supprimées ; elles sont revenues et le nettoyage ne les efface plus.',
        'Les notifications arabes s’affichent en arabe correct au lieu de symboles illisibles.',
      ],
    },
  },
  {
    v: '2026.12.05',
    date: '2026-12-04',
    items: {
      ar: ['كل الطلبات اللي برّه (القاموس والترجمة والتدقيق والمقالات) بقت تعدّي على سيرفرنا، فوانت بتتصفح أو بتدوّر على كلمة أو بتترجم، مفيش خدمة خارجية بتشوف عنوان الـIP بتاعك.',
        'غرف صوتية: اتكلم مع صاحبك صوت من غير سيرفر في النص، والصوت جهاز لجهاز ومحدش بيسجّله. عشان نوصّل المكالمة بنسأل سيرفر عناوين من جوجل شكل جهازك من برّه؛ بيشوف العنوان العام بس، ومش شايل أي صوت.'],
      en: ['Every outside request (dictionary, translation, grammar check, articles) now goes through our own server, so while you browse, look a word up or translate, no outside service sees your IP address.',
        'Voice rooms: talk to your friend by voice with no server in the middle. The audio goes device to device and nobody records it. To set up the call we ask a Google address server what your device looks like from outside; it sees only the public address and carries no audio.'],
      de: ['Alle Anfragen nach außen (Wörterbuch, Übersetzung, Rechtschreibprüfung, Artikel) laufen jetzt über unseren Server. Während du surfst, ein Wort nachschlägst oder übersetzt, sieht kein fremder Dienst deine IP-Adresse.',
        'Sprachräume: Sprich mit deinem Freund per Stimme, ohne Server dazwischen. Der Ton geht von Gerät zu Gerät, niemand nimmt ihn auf. Für den Aufbau der Verbindung fragen wir einen Adressserver von Google, wie dein Gerät von außen aussieht; er sieht nur die öffentliche Adresse und überträgt keinen Ton.'],
      fr: ['Toutes les requêtes externes (dictionnaire, traduction, correction, articles) passent maintenant par notre serveur : pendant que tu navigues, cherches un mot ou traduis, aucun service extérieur ne voit ton adresse IP.',
        'Salons vocaux : parle avec ton ami en vocal sans serveur au milieu. Le son va d’appareil à appareil et personne ne l’enregistre. Pour établir l’appel, nous demandons à un serveur d’adresses de Google à quoi ressemble ton appareil de l’extérieur ; il ne voit que l’adresse publique et ne transporte aucun son.'],
    },
  },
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
  {
    v: '2026.12.03',
    date: '2026-12-03',
    items: {
      ar: [
        'في كارت أي كلمة، قسم «شفتها في نصوصك»: جمل تانية من النصوص اللي انت لزقتها أو صوّرتها فيها نفس الكلمة.',
        'التطبيق كله بقى عربي من اليمين للشمال، والكلمات والجمل الإنجليزية لسه بتتقري من الشمال لليمين زي ما هي.',
        'مسافات الكلمات في صفحة «نص» بقت طبيعية، والكلمة لسه بتتدوس لوحدها.',
        'صندوق النص بيعرف لوحده إذا كان اللي فيه إنجليزي ولا عربي، ولينك المقال بقى مكتوب بالعربي.',
        'التَب بار على الكمبيوتر بقى شريط في آخر الشاشة، والزرار الأساسي في «نص» مش بيتغطى.',
      ],
      en: [
        'On every word card, a "Seen in your texts" section: more sentences from the texts you pasted or scanned that contain the same word.',
        'The whole app now runs right to left in Arabic, while English words and sentences still read left to right.',
        'Word spacing on the Text page is normal again, and each word is still tappable on its own.',
        'The text box now works out by itself whether you typed English or Arabic, and the article link is labelled in Arabic.',
        'On desktop the tab bar is a strip at the bottom of the screen, and the main button on the Text page is no longer covered.',
      ],
      de: [
        'Auf jeder Wortkarte der Bereich „In deinen Texten gesehen“: weitere Sätze aus deinen eingefügten oder gescannten Texten mit demselben Wort.',
        'Die ganze App läuft auf Arabisch von rechts nach links; englische Wörter und Sätze bleiben von links nach rechts.',
        'Die Wortabstände auf der Text-Seite stimmen wieder, und jedes Wort bleibt einzeln antippbar.',
        'Das Textfeld erkennt selbst, ob du Englisch oder Arabisch eingegeben hast, und der Artikel-Link ist auf Arabisch beschriftet.',
        'Am Desktop ist die Tab-Leiste ein Streifen am unteren Rand, und die Hauptschaltfläche auf der Text-Seite wird nicht mehr verdeckt.',
      ],
      fr: [
        'Sur chaque fiche de mot, une section « Vu dans tes textes » : d’autres phrases des textes que tu as collés ou scannés avec le même mot.',
        'Toute l’app passe de droite à gauche en arabe, tandis que les mots et phrases anglaises restent de gauche à droite.',
        'Les espaces entre les mots de la page Texte sont revenus à la normale, et chaque mot reste cliquable.',
        'La zone de texte reconnaît d’elle-même si tu écris en anglais ou en arabe, et le lien de l’article est libellé en arabe.',
        'Sur ordinateur, la barre d’onglets est une bande en bas de l’écran, et le bouton principal de la page Texte n’est plus masqué.',
      ],
    },
  },
];
