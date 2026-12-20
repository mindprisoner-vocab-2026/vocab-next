// بيانات قسم القواعد في عالم الألماني: الضمائر، أنواع الأفعال، التصريف، الأدوات، الأسماء.
// كل شرح مكتوب مرتين: ألماني (لو لغة المعاني = لغة الواجهة) وعربي (لو المستخدم اختار عربي).
// كل الأمثلة جمل قصيرة، وكل جملة ليها زرار صوت من السيرفر.

export const PERSONS = ['ich', 'du', 'er/sie/es', 'wir', 'ihr', 'sie/Sie'];

// ── ١. الضمائر ──────────────────────────────────────────────────────────────
export const PRONOUNS = [
  {
    id: 'personal',
    de: 'Personalpronomen',
    ar: 'الضمائر الشخصية',
    noteDe: 'Das Pronomen ersetzt das Nomen. Der Fall kommt vom Verb: helfen + Dativ, sehen + Akkusativ.',
    noteAr: 'الضمير بياخد مكان الاسم. الحالة بتيجي من الفعل: helfen بياخد Dativ وsehen بياخد Akkusativ.',
    head: ['Nominativ', 'Akkusativ', 'Dativ'],
    rows: [
      ['ich', 'mich', 'mir', 'Kannst du mich hören?'],
      ['du', 'dich', 'dir', 'Ich gebe dir das Buch.'],
      ['er', 'ihn', 'ihm', 'Ich kenne ihn gut.'],
      ['sie', 'sie', 'ihr', 'Ich danke ihr.'],
      ['es', 'es', 'ihm', 'Ich habe es gesehen.'],
      ['wir', 'uns', 'uns', 'Er besucht uns morgen.'],
      ['ihr', 'euch', 'euch', 'Ich frage euch später.'],
      ['sie', 'sie', 'ihnen', 'Ich glaube ihnen.'],
      ['Sie', 'Sie', 'Ihnen', 'Wie geht es Ihnen?'],
    ],
  },
  {
    id: 'possessive',
    de: 'Possessivpronomen',
    ar: 'ضمائر الملكية',
    noteDe: 'Sie bekommen dieselben Endungen wie ein/eine: mein Bruder, meine Tasche, mein Kind, meine Eltern.',
    noteAr: 'بتاخد نفس نهايات ein/eine: mein Bruder، meine Tasche، mein Kind، meine Eltern.',
    head: ['Person', 'Possessiv'],
    rows: [
      ['ich', 'mein', 'mein Bruder, meine Tasche'],
      ['du', 'dein', 'dein Heft liegt hier'],
      ['er / es', 'sein', 'sein Auto ist neu'],
      ['sie', 'ihr', 'ihr Fahrrad ist rot'],
      ['wir', 'unser', 'unser Haus ist alt'],
      ['ihr', 'euer', 'euer Garten ist groß'],
      ['sie', 'ihr', 'ihr Plan klingt gut'],
      ['Sie', 'Ihr', 'Ihr Platz ist hier'],
    ],
  },
  {
    id: 'demonstrative',
    de: 'Demonstrativpronomen',
    ar: 'ضمائر الإشارة',
    noteDe: 'dieser = هذا القريب. der/die/das تستخدم للإشارة أيضا: Der Film war gut.',
    noteAr: 'dieser يعني القريب. وder/die/das بتنفع للإشارة كمان: Der Film war gut.',
    head: ['Nominativ', 'Akkusativ', 'Dativ'],
    rows: [
      ['dieser', 'diesen', 'diesem', 'Dieser Film ist gut.'],
      ['diese', 'diese', 'dieser', 'Diese Frau kenne ich.'],
      ['dieses', 'dieses', 'diesem', 'Dieses Buch ist neu.'],
      ['diese (Pl.)', 'diese', 'diesen', 'Diese Schuhe gefallen mir.'],
    ],
  },
  {
    id: 'interrogative',
    de: 'Interrogativpronomen',
    ar: 'ضمائر الاستفهام',
    noteDe: 'wer fragt nach Personen, was nach Sachen, welcher nach einer Auswahl.',
    noteAr: 'wer بيسأل عن أشخاص، was عن حاجات، welcher عن اختيار من مجموعة.',
    head: ['Nominativ', 'Akkusativ', 'Dativ', 'Genitiv'],
    rows: [
      ['wer', 'wen', 'wem', 'wessen', 'Wer kommt heute?'],
      ['welcher', 'welchen', 'welchem', 'welches', 'Welchen Zug nimmst du?'],
      ['was', 'was', '—', '—', 'Was machst du heute?'],
    ],
  },
  {
    id: 'reflexive',
    de: 'Reflexivpronomen',
    ar: 'الضمائر الانعكاسية',
    noteDe: 'Das Reflexivpronomen zeigt zurück auf das Subjekt: Ich wasche mich. Viele Verben sind reflexiv.',
    noteAr: 'الضمير الانعكاسي بيرجع على الفاعل نفسه: Ich wasche mich. في أفعال كتير انعكاسية.',
    head: ['Person', 'Akkusativ', 'Dativ'],
    rows: [
      ['ich', 'mich', 'mir', 'Ich wasche mich.'],
      ['du', 'dich', 'dir', 'Du freust dich.'],
      ['er/sie/es', 'sich', 'sich', 'Er freut sich.'],
      ['wir', 'uns', 'uns', 'Wir treffen uns.'],
      ['ihr', 'euch', 'euch', 'Ihr beeilt euch.'],
      ['sie/Sie', 'sich', 'sich', 'Sie freuen sich.'],
    ],
  },
  {
    id: 'relative',
    de: 'Relativpronomen',
    ar: 'الضمائر الموصولة',
    noteDe: 'Das Relativpronomen steht direkt nach dem Nomen und richtet sich nach ihm in Genus und Numerus.',
    noteAr: 'الضمير الموصول بييجي بعد الاسم على طول، وبياخد جنسه وعدده، وحالته من الجملة اللي جواه.',
    head: ['Nominativ', 'Akkusativ', 'Dativ', 'Genitiv'],
    rows: [
      ['der', 'den', 'dem', 'dessen', 'Der Mann, der dort steht, ist mein Lehrer.'],
      ['die', 'die', 'der', 'deren', 'Die Frau, die ich kenne, wohnt hier.'],
      ['das', 'das', 'dem', 'dessen', 'Das Kind, das singt, ist meine Nichte.'],
      ['die (Pl.)', 'die', 'denen', 'deren', 'Die Leute, die hier wohnen, sind freundlich.'],
    ],
  },
];

// ── ٢. أنواع الأفعال ────────────────────────────────────────────────────────
export const VERB_TYPES = [
  {
    id: 'schwach',
    de: 'Schwaches Verb', ar: 'الفعل العادي (schwach)',
    ruleDe: 'Der Stamm bleibt gleich. Präteritum mit -te, Partizip II mit ge-…-t.',
    ruleAr: 'جذر الفعل ما بيتغيرش. الماضي بـ-te، واسم المفعول بـge-…-t.',
    markerDe: 'machen → machte → gemacht',
    markerAr: 'machen → machte → gemacht',
    ex: ['Ich mache die Aufgabe.', 'Gestern machte ich Sport.'],
  },
  {
    id: 'stark',
    de: 'Starkes Verb', ar: 'الفعل الشاذ (stark)',
    ruleDe: 'Der Vokal ändert sich im Präteritum und im Partizip. Man lernt sie mit Formen.',
    ruleAr: 'الحرف المتحرك بيتغير في الماضي واسم المفعول، وبتتحفظ بصيغها.',
    markerDe: 'sprechen → sprach → gesprochen',
    markerAr: 'sprechen → sprach → gesprochen',
    ex: ['Ich spreche Deutsch.', 'Gestern sprach ich mit ihm.', 'Ich habe viel gesprochen.'],
  },
  {
    id: 'trennbar',
    de: 'Trennbares Verb', ar: 'الفعل المنفصل (trennbar)',
    ruleDe: 'Die Vorsilbe geht im Hauptsatz ans Satzende: aufstehen → Ich stehe um 7 auf.',
    ruleAr: 'السابقة بتنفصل وتروح آخر الجملة: aufstehen → Ich stehe um 7 auf.',
    markerDe: 'aufstehen, einkaufen, anfangen',
    markerAr: 'aufstehen, einkaufen, anfangen',
    ex: ['Ich stehe um sieben auf.', 'Wir kaufen heute ein.'],
  },
  {
    id: 'reflexiv',
    de: 'Reflexives Verb', ar: 'الفعل الانعكاسي (reflexiv)',
    ruleDe: 'Das Verb braucht ein Reflexivpronomen: sich freuen, sich interessieren, sich setzen.',
    ruleAr: 'الفعل محتاج ضمير انعكاسي معاه: sich freuen، sich interessieren، sich setzen.',
    markerDe: 'sich freuen → ich freue mich',
    markerAr: 'sich freuen → ich freue mich',
    ex: ['Ich freue mich auf den Urlaub.', 'Er interessiert sich für Musik.'],
  },
  {
    id: 'modal',
    de: 'Modalverb', ar: 'الفعل المودال (Modalverb)',
    ruleDe: 'können, müssen, wollen, sollen, dürfen, mögen. Das zweite Verb steht im Infinitiv am Ende.',
    ruleAr: 'können، müssen، wollen، sollen، dürfen، mögen. والفعل التاني بييجي مصدر في آخر الجملة.',
    markerDe: 'Ich kann heute nicht kommen.',
    markerAr: 'Ich kann heute nicht kommen.',
    ex: ['Ich muss jetzt gehen.', 'Du darfst hier parken.', 'Wir wollen Deutsch lernen.'],
  },
  {
    id: 'hilfs',
    de: 'Hilfsverb', ar: 'الفعل المساعد (Hilfsverb)',
    ruleDe: 'haben, sein, werden: بناء الأزمنة المركبة والمبني للمجهول.',
    ruleAr: 'haben، sein، werden: بيهم بيتكوّن الماضي المركب والمبني للمجهول.',
    markerDe: 'Ich habe gearbeitet. Ich bin gefahren. Es wird gemacht.',
    markerAr: 'Ich habe gearbeitet. Ich bin gefahren. Es wird gemacht.',
    ex: ['Ich habe geschlafen.', 'Sie ist nach Berlin gefahren.'],
  },
];

// ── ٣. التصريف ──────────────────────────────────────────────────────────────
// لكل فعل: مضارع (٦ أشخاص)، ماضي بسيط (٦)، الماضي المركب، المستقبل، الأمر، وجملة مثال.
export const VERBS = [
  { inf: 'sein', kind: 'Hilfsverb', pres: ['bin', 'bist', 'ist', 'sind', 'seid', 'sind'], prat: ['war', 'warst', 'war', 'waren', 'wart', 'waren'], perf: 'ist gewesen', fut: 'wird sein', imp: 'Sei!', ex: 'Ich bin müde.' },
  { inf: 'haben', kind: 'Hilfsverb', pres: ['habe', 'hast', 'hat', 'haben', 'habt', 'haben'], prat: ['hatte', 'hattest', 'hatte', 'hatten', 'hattet', 'hatten'], perf: 'hat gehabt', fut: 'wird haben', imp: 'Hab!', ex: 'Ich habe Zeit.' },
  { inf: 'werden', kind: 'Hilfsverb', pres: ['werde', 'wirst', 'wird', 'werden', 'werdet', 'werden'], prat: ['wurde', 'wurdest', 'wurde', 'wurden', 'wurdet', 'wurden'], perf: 'ist geworden', fut: 'wird werden', imp: 'Werde!', ex: 'Es wird kalt.' },
  { inf: 'gehen', kind: 'stark', pres: ['gehe', 'gehst', 'geht', 'gehen', 'geht', 'gehen'], prat: ['ging', 'gingst', 'ging', 'gingen', 'gingt', 'gingen'], perf: 'ist gegangen', fut: 'wird gehen', imp: 'Geh!', ex: 'Ich gehe nach Hause.' },
  { inf: 'machen', kind: 'schwach', pres: ['mache', 'machst', 'macht', 'machen', 'macht', 'machen'], prat: ['machte', 'machtest', 'machte', 'machten', 'machtet', 'machten'], perf: 'hat gemacht', fut: 'wird machen', imp: 'Mach!', ex: 'Ich mache die Aufgabe.' },
  { inf: 'sprechen', kind: 'stark', pres: ['spreche', 'sprichst', 'spricht', 'sprechen', 'sprecht', 'sprechen'], prat: ['sprach', 'sprachst', 'sprach', 'sprachen', 'spracht', 'sprachen'], perf: 'hat gesprochen', fut: 'wird sprechen', imp: 'Sprich!', ex: 'Ich spreche Deutsch.' },
  { inf: 'fahren', kind: 'stark', pres: ['fahre', 'fährst', 'fährt', 'fahren', 'fahrt', 'fahren'], prat: ['fuhr', 'fuhrst', 'fuhr', 'fuhren', 'fuhrt', 'fuhren'], perf: 'ist gefahren', fut: 'wird fahren', imp: 'Fahr!', ex: 'Ich fahre mit dem Zug.' },
  { inf: 'arbeiten', kind: 'schwach', pres: ['arbeite', 'arbeitest', 'arbeitet', 'arbeiten', 'arbeitet', 'arbeiten'], prat: ['arbeitete', 'arbeitetest', 'arbeitete', 'arbeiteten', 'arbeitetet', 'arbeiteten'], perf: 'hat gearbeitet', fut: 'wird arbeiten', imp: 'Arbeite!', ex: 'Ich arbeite von zu Hause.' },
  { inf: 'sich freuen', kind: 'reflexiv', pres: ['freue mich', 'freust dich', 'freut sich', 'freuen uns', 'freut euch', 'freuen sich'], prat: ['freute mich', 'freutest dich', 'freute sich', 'freuten uns', 'freutet euch', 'freuten sich'], perf: 'hat sich gefreut', fut: 'wird sich freuen', imp: 'Freu dich!', ex: 'Ich freue mich auf dich.' },
];

// ── ٤. الأدوات ──────────────────────────────────────────────────────────────
export const ARTICLES = {
  noteDe: 'Jede Zeile ist ein Fall. In jeder Zelle: bestimmt / unbestimmt / Negation / Possessiv.',
  noteAr: 'كل سطر حالة. في كل خانة: المعرّفة / النكرة / النفي / الملكية.',
  head: ['Kasus', 'm', 'f', 'n'],
  legendDe: 'm = maskulin, f = feminin, n = neutral. Plural: die (Nom./Akk.), den + -n (Dativ), der (Genitiv).',
  legendAr: 'm مذكر، f مؤنث، n محايد. الجمع: die في الرفع والنصب، den + n في الجر، der في الإضافة.',
  rows: [
    ['Nominativ', 'der / ein / kein / mein', 'die / eine / keine / meine', 'das / ein / kein / mein'],
    ['Akkusativ', 'den / einen / keinen / meinen', 'die / eine / keine / meine', 'das / ein / kein / mein'],
    ['Dativ', 'dem / einem / keinem / meinem', 'der / einer / keiner / meiner', 'dem / einem / keinem / meinem'],
    ['Genitiv', 'des / eines / keines / meines (+ -s)', 'der / einer / keiner / meiner', 'des / eines / keines / meines (+ -s)'],
  ],
  ex: [
    'Der Mann kauft ein Auto.',
    'Ich sehe den Mann.',
    'Ich gebe dem Mann das Buch.',
    'Das ist das Auto des Mannes.',
    'Ich habe keine Zeit.',
    'Meine Schwester wohnt hier.',
  ],
};

// ── ٥. الأسماء ──────────────────────────────────────────────────────────────
export const NOUNS = {
  gender: {
    noteDe: 'Das Genus erkennt man oft an der Endung. Keine Garantie, aber eine gute Faustregel.',
    noteAr: 'الجنس بيتعرف من النهاية في الغالب. مش قاعدة مطلقة، بس بتساعد كتير.',
    groups: [
      { g: 'die (feminin)', ends: '-ung, -heit, -keit, -schaft, -tion, -tät, -ie', ex: ['die Zeitung', 'die Freiheit', 'die Möglichkeit', 'die Freundschaft', 'die Nation'] },
      { g: 'der (maskulin)', ends: '-er, -ling, -or, -ismus, -ant', ex: ['der Lehrer', 'der Frühling', 'der Motor', 'der Tourismus'] },
      { g: 'das (neutral)', ends: '-chen, -lein, -ment, -um', ex: ['das Mädchen', 'das Büchlein', 'das Dokument', 'das Museum'] },
    ],
  },
  plural: {
    noteDe: 'Fünf Muster decken fast alles ab. Das Genus hilft bei der Wahl.',
    noteAr: 'خمس أنماط بتغطي أغلب الكلام. الجنس بيساعد في الاختيار.',
    rows: [
      ['-e', 'der Tisch → die Tische', 'كلمات مذكرة كتير'],
      ['-er (+ Umlaut)', 'das Kind → die Kinder, der Mann → die Männer', 'محايد ومذكر'],
      ['-n / -en', 'die Frau → die Frauen, der Student → die Studenten', 'مؤنث ونهايات -e'],
      ['-s', 'das Auto → die Autos', 'كلمات أجنبية'],
      ['بلا تغيير', 'der Lehrer → die Lehrer, das Mädchen → die Mädchen', 'نهايات -er و-chen'],
    ],
  },
  declension: {
    noteDe: 'Nur maskulin und neutral ändern sich im Genitiv (-s / -es). Dativ Plural bekommt -n.',
    noteAr: 'المذكر والمحايد بس هما اللي بيتغيروا في Genitiv (-s / -es). والجمع في Dativ بياخد -n.',
    head: ['Kasus', 'der Tag', 'die Frau', 'das Kind'],
    rows: [
      ['Nominativ', 'der Tag', 'die Frau', 'das Kind'],
      ['Akkusativ', 'den Tag', 'die Frau', 'das Kind'],
      ['Dativ', 'dem Tag', 'der Frau', 'dem Kind'],
      ['Genitiv', 'des Tages', 'der Frau', 'des Kindes'],
    ],
  },
  genitiv: {
    noteDe: 'Genitiv zeigt Besitz: das Auto meines Vaters. Frage: wessen?',
    noteAr: 'الـGenitiv بيوضّح الملكية: das Auto meines Vaters. السؤال: wessen؟',
    ex: [
      'Das ist das Auto meines Vaters.',
      'Die Farbe des Hauses ist weiß.',
      'Wegen des Regens bleiben wir hier.',
      'Das Buch meiner Schwester liegt hier.',
    ],
  },
};

// ── ٦. التدريب ──────────────────────────────────────────────────────────────
// كل تمرين: سؤال + الإجابة الصح + اختيارات. النوع 'order' بيجي بكلمات مبعترة والإجابة جملة كاملة.
export const EXERCISES = {
  article: [
    { q: '___ Mann kauft ein Auto.', a: 'Der', opts: ['Der', 'Den', 'Dem'], ex: 'Der Mann kauft ein Auto.' },
    { q: 'Ich sehe ___ Mann.', a: 'den', opts: ['der', 'den', 'dem'], ex: 'Ich sehe den Mann.' },
    { q: 'Ich gebe ___ Frau das Buch.', a: 'der', opts: ['die', 'der', 'den'], ex: 'Ich gebe der Frau das Buch.' },
    { q: 'Das ist das Auto ___ Kindes.', a: 'des', opts: ['des', 'dem', 'das'], ex: 'Das ist das Auto des Kindes.' },
    { q: 'Ich habe ___ Zeit.', a: 'keine', opts: ['kein', 'keine', 'keinen'], ex: 'Ich habe keine Zeit.' },
    { q: '___ Schwester wohnt hier.', a: 'Meine', opts: ['Mein', 'Meine', 'Meinen'], ex: 'Meine Schwester wohnt hier.' },
  ],
  conj: [
    { q: 'Ich ___ heute keine Zeit. (haben)', a: 'habe', opts: ['habe', 'hat', 'haben'], ex: 'Ich habe heute keine Zeit.' },
    { q: 'Er ___ gut Deutsch. (sprechen)', a: 'spricht', opts: ['spricht', 'spreche', 'sprechen'], ex: 'Er spricht gut Deutsch.' },
    { q: 'Gestern ___ ich zu Hause. (sein)', a: 'war', opts: ['war', 'bin', 'ist'], ex: 'Gestern war ich zu Hause.' },
    { q: 'Wir ___ nach Berlin gefahren. (sein)', a: 'sind', opts: ['sind', 'haben', 'waren'], ex: 'Wir sind nach Berlin gefahren.' },
    { q: 'Du ___ das Buch gestern. (kaufen)', a: 'kauftest', opts: ['kaufst', 'kauftest', 'kaufte'], ex: 'Du kauftest das Buch gestern.' },
    { q: '___ dich auf den Urlaub! (sich freuen)', a: 'Freu', opts: ['Freu', 'Freue', 'Freust'], ex: 'Freu dich auf den Urlaub!' },
  ],
  gender: [
    { w: 'Zeitung', a: 'die', opts: ['der', 'die', 'das'], ex: 'die Zeitung' },
    { w: 'Lehrer', a: 'der', opts: ['der', 'die', 'das'], ex: 'der Lehrer' },
    { w: 'Mädchen', a: 'das', opts: ['der', 'die', 'das'], ex: 'das Mädchen' },
    { w: 'Freiheit', a: 'die', opts: ['der', 'die', 'das'], ex: 'die Freiheit' },
    { w: 'Dokument', a: 'das', opts: ['der', 'die', 'das'], ex: 'das Dokument' },
    { w: 'Motor', a: 'der', opts: ['der', 'die', 'das'], ex: 'der Motor' },
  ],
  plural: [
    { w: 'das Kind', a: 'die Kinder', opts: ['die Kinder', 'die Kinds', 'die Kinde'], ex: 'die Kinder' },
    { w: 'der Tisch', a: 'die Tische', opts: ['die Tische', 'die Tischer', 'die Tischs'], ex: 'die Tische' },
    { w: 'die Frau', a: 'die Frauen', opts: ['die Frauen', 'die Fraus', 'die Fräue'], ex: 'die Frauen' },
    { w: 'das Auto', a: 'die Autos', opts: ['die Autos', 'die Auten', 'die Autoe'], ex: 'die Autos' },
    { w: 'der Lehrer', a: 'die Lehrer', opts: ['die Lehrer', 'die Lehrere', 'die Lehrs'], ex: 'die Lehrer' },
    { w: 'der Mann', a: 'die Männer', opts: ['die Männer', 'die Manner', 'die Manns'], ex: 'die Männer' },
  ],
  order: [
    { words: ['heute', 'Ich', 'arbeite', 'zu', 'Hause'], a: 'Ich arbeite heute zu Hause.', ex: 'Ich arbeite heute zu Hause.' },
    { words: ['ein', 'Er', 'Buch', 'liest'], a: 'Er liest ein Buch.', ex: 'Er liest ein Buch.' },
    { words: ['morgen', 'Wir', 'fahren', 'nach', 'Berlin'], a: 'Wir fahren morgen nach Berlin.', ex: 'Wir fahren morgen nach Berlin.' },
    { words: ['die', 'Ich', 'Zeitung', 'lese'], a: 'Ich lese die Zeitung.', ex: 'Ich lese die Zeitung.' },
  ],
};
