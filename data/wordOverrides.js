// تصحيحات محتوى يدوية بتتقدّم على أي قاموس أو ترجمة آلية.
// القاعدة: المعنى الأشيع الأول، ومفيش معاني فاضية أو معجمية غريبة، والعربي فصيح ومترجم.
export const OVERRIDES_V = 1;
export const WORD_OVERRIDES = {
  water: {
    term: 'water', type: 'word', v: 1, arV: 2, exV: 2, leadTried: 1, arabicPending: false, leadGloss: 'ماء', phonetic: '/ˈwɔːtə/',
    meanings: [{
      pos: 'Noun', short_ar: 'ماء',
      def_en: 'The clear liquid that falls as rain and fills rivers and seas, and that we drink.',
      def_ar: 'السائل الشفاف اللي بينزل مطر ويملا الأنهار والبحار، واللي بنشربه.',
      common: true,
      examples: [
        { en: 'I drink a glass of water every morning.', ar: 'بشرب كوباية مياه كل صباح.' },
        { en: 'The water in the river is cold.', ar: 'المياه في النهر باردة.' },
      ],
    }],
  },
  run: {
    term: 'run', type: 'word', v: 1, arV: 2, exV: 2, leadTried: 1, arabicPending: false, leadGloss: 'يجري', phonetic: '/rʌn/',
    meanings: [{
      pos: 'Verb', short_ar: 'يجري',
      def_en: 'To move quickly on your feet, faster than walking.',
      def_ar: 'يتحرك بسرعة على رجليه، أسرع من المشي.',
      common: true,
      examples: [
        { en: 'She runs in the park every morning.', ar: 'هي بتجري في الجنينة كل صباح.' },
        { en: 'Run or you will miss the bus.', ar: 'اجري وإلا هتفوّت الأتوبيس.' },
      ],
    }],
  },
  apple: {
    term: 'apple', type: 'word', v: 1, arV: 2, exV: 2, leadTried: 1, arabicPending: false, leadGloss: 'تفاحة', phonetic: '/ˈæpl/',
    meanings: [{
      pos: 'Noun', short_ar: 'تفاحة',
      def_en: 'A round fruit with red or green skin and firm white flesh. Scientific name: Malus domestica.',
      def_ar: 'فاكهة مدورة قشرها أحمر أو أخضر وجواها أبيض. اسمها العلمي: Malus domestica.',
      common: true,
      examples: [
        { en: 'He ate an apple after lunch.', ar: 'أكل تفاحة بعد الغدا.' },
        { en: 'Apples grow on trees.', ar: 'التفاح بينمو على الشجر.' },
      ],
    }],
  },
  a: {
    term: 'a', type: 'word', v: 1, arV: 2, exV: 2, leadTried: 1, arabicPending: false, leadGloss: 'أداة تنكير', phonetic: '/ə/',
    meanings: [{
      pos: 'Article', short_ar: 'أداة تنكير',
      def_en: 'The indefinite article used before a singular countable noun: a book, an apple. Pronounced /ə/.',
      def_ar: 'أداة تنكير بتتقال قبل اسم مفرد معدود: a book، an apple. بتتنطق /ə/.',
      common: true,
      examples: [
        { en: 'I need a pen.', ar: 'محتاج قلم.' },
        { en: 'She is a teacher.', ar: 'هي مدرّسة.' },
      ],
    }],
  },
};
export default WORD_OVERRIDES;
