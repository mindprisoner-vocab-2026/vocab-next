// مصحّح ألماني بالقواعد (مش موديل). أول قاعدتين: كابيتال الأسماء + أداة التعريف der/die/das.
// القائمة اليدوية دي هي مصدر الحقيقة للجنس، فمبنعلنش عن غلطة إلا لو الكلمة موجودة فيها.
const NOUNS = {
  Mann: 'der', Frau: 'die', Kind: 'das', Haus: 'das', Buch: 'das', Tisch: 'der', Stuhl: 'der',
  Tür: 'die', Fenster: 'das', Auto: 'das', Stadt: 'die', Land: 'das', Straße: 'die', Wasser: 'das',
  Brot: 'das', Milch: 'die', Kaffee: 'der', Tee: 'der', Apfel: 'der', Banane: 'die', Ei: 'das',
  Schule: 'die', Lehrer: 'der', Lehrerin: 'die', Schüler: 'der', Universität: 'die', Arbeit: 'die',
  Beruf: 'der', Firma: 'die', Chef: 'der', Kollege: 'der', Geld: 'das', Zeit: 'die', Tag: 'der',
  Woche: 'die', Monat: 'der', Jahr: 'das', Stunde: 'die', Minute: 'die', Morgen: 'der', Abend: 'der',
  Nacht: 'die', Wetter: 'das', Sonne: 'die', Regen: 'der', Schnee: 'der', Wind: 'der', Baum: 'der',
  Blume: 'die', Garten: 'der', Zimmer: 'das', Küche: 'die', Bad: 'das', Bett: 'das', Stuhl2: 'der',
  Computer: 'der', Telefon: 'das', Handy: 'das', Fernseher: 'der', Musik: 'die', Film: 'der',
  Sprache: 'die', Wort: 'das', Satz: 'der', Frage: 'die', Antwort: 'die', Problem: 'das',
  Beispiel: 'das', Meinung: 'die', Idee: 'die', Leben: 'das', Freund: 'der', Freundin: 'die',
  Familie: 'die', Mutter: 'die', Vater: 'der', Bruder: 'der', Schwester: 'die', Hund: 'der',
  Katze: 'die', Bahnhof: 'der', Zug: 'der', Bus: 'der', Flugzeug: 'das', Reise: 'die', Urlaub: 'der',
  Hotel: 'das', Restaurant: 'das', Essen: 'das', Getränk: 'das', Arzt: 'der', Krankenhaus: 'das',
  Gesundheit: 'die', Körper: 'der', Kopf: 'der', Hand: 'die', Auge: 'das', Ohr: 'das', Fuß: 'der',
  Kleidung: 'die', Hemd: 'das', Hose: 'die', Schuh: 'der', Jacke: 'die', Farbe: 'die', Bild: 'das',
  Geschichte: 'die', Spiel: 'das', Sport: 'der', Ball: 'der', Woche2: 'die', Kühlschrank: 'der',
  Schlüssel: 'der', Tasche: 'die', Brief: 'der', Karte: 'die', Fehler: 'der', Prüfung: 'die',
  Aufgabe: 'die', Übung: 'die', Größe: 'die', Preis: 'der', Geschäft: 'das', Markt: 'der',
};
delete NOUNS.Stuhl2; delete NOUNS.Woche2;
for (const k of ['Morgen', 'Abend', 'Nacht']) delete NOUNS[k]; // بتستخدم ظروف زمن كمان، فبتعمل إنذارات كاذبة
const LOWER = Object.fromEntries(Object.keys(NOUNS).map((k) => [k.toLowerCase(), k]));
const ARTICLES = { der: 1, die: 1, das: 1 }; // den/dem/des بيتبعوا حالة إعراب، فمش بنحكم عليهم
const PREPS = { in: 1, an: 1, auf: 1, mit: 1, bei: 1, nach: 1, von: 1, zu: 1, aus: 1, seit: 1, für: 1, über: 1, unter: 1, vor: 1, hinter: 1, neben: 1, zwischen: 1 };
const POSSESSIVE = { mein: 1, dein: 1, sein: 1, ihr: 1, unser: 1, euer: 1, kein: 1, keine: 1, meinen: 1, deinen: 1, seinen: 1 };
const WORD = /[A-Za-zÄÖÜäöüß]+/g;

// بيرجّع [{ kind, word, suggest, msg }]
export function checkDe(text) {
  const out = [];
  const src = String(text || '');
  const toks = [];
  WORD.lastIndex = 0;
  let m;
  while ((m = WORD.exec(src))) toks.push({ w: m[0], i: m.index });
  for (let k = 0; k < toks.length; k++) {
    const tok = toks[k];
    const prev = toks[k - 1] ? toks[k - 1].w.toLowerCase() : '';
    const sentenceStart = k === 0 || /[.!?]\s*$/.test(src.slice(Math.max(0, tok.i - 3), tok.i));
    const noun = LOWER[tok.w.toLowerCase()];
    // ١) الاسم لازم يبدأ بحرف كبير
    if (noun && !sentenceStart && tok.w[0] === tok.w[0].toLowerCase() && tok.w[0] !== tok.w[0].toUpperCase()) {
      out.push({ kind: 'capital', word: tok.w, suggest: noun, msg: 'الأسماء في الألماني بتبدأ بحرف كبير: ' + noun });
      continue;
    }
    // ٢) أداة التعريف لازم تطابق جنس الاسم
    const head = tok.w[0] === tok.w[0].toUpperCase() ? tok.w : noun;
    if (head && NOUNS[head] && !PREPS[toks[k - 2] ? toks[k - 2].w.toLowerCase() : '']) {
      const need = NOUNS[head];
      const art = ARTICLES[prev] ? prev : (POSSESSIVE[prev] ? null : null);
      if (art) {
        const base = art === 'den' || art === 'dem' ? (need === 'der' ? 'den/dem' : need) : (art === 'des' ? 'des' : need);
        const ok = need === 'der' ? (art === 'der' || art === 'den' || art === 'dem' || art === 'des')
          : need === 'die' ? (art === 'die')
            : (art === 'das' || art === 'des');
        if (!ok) out.push({ kind: 'article', word: art + ' ' + head, suggest: need + ' ' + head, msg: 'الصح: ' + need + ' ' + head });
      }
    }
  }
  return out;
}
export const deNounCount = Object.keys(NOUNS).length;
