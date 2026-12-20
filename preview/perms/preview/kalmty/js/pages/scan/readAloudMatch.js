// منطق مطابقة الكلام المقروء بالنص. دوال نقية بدون DOM، اتفصلت من js/pages/scan.js
// نفس الكود حرفيًا: أي تغيير في السلوك هنا باج مش تحسين.
import { accentFold, egSkel } from '../../../services/speechService.js';

const RA_CONTR = { "don't": ['do', 'not'], "doesn't": ['does', 'not'], "didn't": ['did', 'not'], "can't": ['can', 'not'], cannot: ['can', 'not'], "won't": ['will', 'not'], "isn't": ['is', 'not'], "aren't": ['are', 'not'], "wasn't": ['was', 'not'], "weren't": ['were', 'not'], "haven't": ['have', 'not'], "hasn't": ['has', 'not'], "hadn't": ['had', 'not'], "couldn't": ['could', 'not'], "shouldn't": ['should', 'not'], "wouldn't": ['would', 'not'], "mustn't": ['must', 'not'], "i'm": ['i', 'am'], "you're": ['you', 'are'], "we're": ['we', 'are'], "they're": ['they', 'are'], "he's": ['he', 'is'], "she's": ['she', 'is'], "it's": ['it', 'is'], "that's": ['that', 'is'], "there's": ['there', 'is'], "what's": ['what', 'is'], "who's": ['who', 'is'], "i've": ['i', 'have'], "we've": ['we', 'have'], "they've": ['they', 'have'], "you've": ['you', 'have'], "i'll": ['i', 'will'], "you'll": ['you', 'will'], "he'll": ['he', 'will'], "she'll": ['she', 'will'], "we'll": ['we', 'will'], "they'll": ['they', 'will'], "i'd": ['i', 'would'], "you'd": ['you', 'would'], "he'd": ['he', 'would'], "she'd": ['she', 'would'], "we'd": ['we', 'would'], "they'd": ['they', 'would'], "let's": ['let', 'us'], gonna: ['going', 'to'], wanna: ['want', 'to'], gotta: ['got', 'to'] };
const RA_NUM = { zero: 0, oh: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90, hundred: 100, thousand: 1000 };
const RA_HOM_GROUPS = [['right', 'write', 'rite', 'wright'], ['their', 'there'], ['to', 'too', 'two'], ['hear', 'here'], ['no', 'know'], ['one', 'won'], ['for', 'four', 'fore'], ['see', 'sea'], ['son', 'sun'], ['week', 'weak'], ['peace', 'piece'], ['flour', 'flower'], ['hour', 'our'], ['buy', 'by', 'bye'], ['cell', 'sell'], ['wear', 'where'], ['wood', 'would'], ['blue', 'blew'], ['threw', 'through'], ['meat', 'meet'], ['whole', 'hole'], ['bare', 'bear'], ['brake', 'break'], ['ate', 'eight'], ['eye', 'i'], ['red', 'read'], ['be', 'bee'], ['way', 'weigh'], ['wait', 'weight'], ['sent', 'cent', 'scent'], ['pair', 'pear'], ['plain', 'plane'], ['rain', 'rein', 'reign'], ['road', 'rode'], ['sale', 'sail'], ['scene', 'seen'], ['so', 'sew'], ['some', 'sum'], ['tail', 'tale'], ['which', 'witch'], ['whether', 'weather'], ['knew', 'new'], ['night', 'knight'], ['not', 'knot'], ['heal', 'heel'], ['hi', 'high'], ['made', 'maid'], ['male', 'mail'], ['morning', 'mourning'], ['pail', 'pale'], ['pain', 'pane'], ['been', 'bin'], ['you', 'ewe'], ['you', 'u'], ['are', 'r'], ['why', 'y'], ['be', 'b'], ['see', 'c']];
const RA_HOM = new Map(); RA_HOM_GROUPS.forEach((g, i) => g.forEach((w) => { if (!RA_HOM.has(w)) RA_HOM.set(w, i); }));
function raNorm(w) { return String(w || '').toLowerCase().replace(/[’‘]/g, "'").replace(/[^a-z0-9']/g, ''); }
function raNumVal(w) { if (/^\d+$/.test(w)) return String(parseInt(w, 10)); if (w in RA_NUM) return String(RA_NUM[w]); return null; }
function raLev(a, b) { const m = a.length, n = b.length; if (!m) return n; if (!n) return m; let prev = Array.from({ length: n + 1 }, (_, i) => i); for (let i = 1; i <= m; i++) { const cur = [i]; for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); prev = cur; } return prev[n]; }
// Core word equality: exact, simple plurals/stems, one-letter difference on longer words, known homophones,
// accent spelling variants (colour~color), and a coarse sound skeleton that forgives Egyptian-accent confusions (th->s/z, p->b, v/w).
function raWordEq(a, b) {
  if (!a || !b) return false; a = accentFold(a); b = accentFold(b);
  if (a === b) return true;
  if (a + 's' === b || a === b + 's' || a + 'es' === b || a === b + 'es' || a + "'s" === b || a === b + "'s") return true;
  if (a.length > 3 && b.length > 3 && (a.startsWith(b) || b.startsWith(a))) return true;
  if (Math.min(a.length, b.length) >= 4 && raLev(a, b) <= 1) return true;
  const ha = RA_HOM.get(a), hb = RA_HOM.get(b); if (ha !== undefined && ha === hb) return true;
  const sa = egSkel(a), sb = egSkel(b); if (sa && sa === sb) return true;
  if (Math.min(sa.length, sb.length) >= 3 && raLev(sa, sb) <= 1) return true;
  // Last resort: consonant skeleton (drop vowels). Vowels are what accented speakers and recognizers confuse most
  // (books~bucks, bad~bed), so this forgives a near-miss instead of flashing red.
  const ca = sa.replace(/[aeiou]/g, ''), cb = sb.replace(/[aeiou]/g, '');
  if (ca.length >= 2 && ca === cb) return true;
  if (Math.min(ca.length, cb.length) >= 3 && raLev(ca, cb) <= 1) return true;
  return false;
}
function raEntryEq(slotWord, hw) { return raWordEq(slotWord, hw.raw) || (hw.num !== null && (slotWord === hw.num || raWordEq(slotWord, hw.num) || raNumVal(slotWord) === hw.num)); }
// Heard words: normalize, expand contractions, merge number runs ("twenty five" -> 25).
function raHeardStream(transcript) {
  const words = String(transcript || '').split(/\s+/).map(raNorm).filter(Boolean);
  const out = [];
  for (let i = 0; i < words.length; i++) {
    const w = words[i]; const ex = RA_CONTR[w];
    if (ex) { for (const x of ex) out.push({ raw: x, num: raNumVal(x) }); continue; }
    if (w in RA_NUM) {
      // Merge only valid compound numbers ("twenty five" -> 25, "two hundred thirty" -> 230). A list like "one two three" stays separate.
      let j = i, cur = 0, lastScale = false;
      while (j < words.length && words[j] in RA_NUM) {
        const v = RA_NUM[words[j]];
        if (j === i) { cur = v; lastScale = v === 100 || v === 1000; j++; continue; }
        if ((v === 100 || v === 1000) && cur > 0 && cur < 100 && !lastScale) { cur *= v; lastScale = true; j++; continue; }
        if (lastScale && v < 100) { cur += v; lastScale = false; j++; continue; }
        if (cur >= 20 && cur < 100 && cur % 10 === 0 && v > 0 && v < 10) { cur += v; j++; continue; }
        break;
      }
      out.push({ raw: w, num: String(cur) }); i = j - 1; continue;
    }
    out.push({ raw: w, num: /^\d+$/.test(w) ? String(parseInt(w, 10)) : null });
  }
  return out;
}
// Target slots: one per word; a contraction token expands to its parts so both "don't" and "do not" are accepted.
function raSlots(toks) { const out = []; toks.forEach((tok, ti) => { const w = raNorm(tok.dataset.w); const ex = RA_CONTR[w]; if (ex) ex.forEach((x) => out.push({ ti, word: x })); else out.push({ ti, word: w }); }); return out; }
// Feed heard entries through the matcher. Mutates st { ptr, slotState }.
// soft = recognition was not confident: skipped words become 'unsure' (orange) instead of 'bad' (red).
function raFeed(st, entries, soft = false) {
  if (!st.pending) st.pending = [];
  for (const hw of entries) {
    // 1) real progress: the word appears just ahead
    let hit = -1;
    if (st.ptr < st.slots.length) {
      for (let k = st.ptr; k < Math.min(st.ptr + 5, st.slots.length); k++) if (st.slotState[k] === null && raEntryEq(st.slots[k].word, hw)) { hit = k; break; }
      if (hit >= 0) {
        for (let k = st.ptr; k < hit; k++) if (st.slotState[k] === null) { st.slotState[k] = soft ? 'unsure' : 'bad'; if (st.heard && st.pending.length) st.heard[k] = st.pending.shift(); }
        st.pending = [];
        st.slotState[hit] = 'ok'; if (st.heard) st.heard[hit] = hw.raw; st.ptr = hit + 1; continue;
      }
    }
    // 2) went back and read a missed word correctly: flip it to green (works even after the pointer reached the end)
    let retry = -1;
    for (let k = Math.max(0, st.ptr - 4); k < st.ptr; k++) if ((st.slotState[k] === 'bad' || st.slotState[k] === 'unsure') && raEntryEq(st.slots[k].word, hw)) { retry = k; break; }
    if (retry >= 0) { st.slotState[retry] = 'ok'; if (st.heard) st.heard[retry] = hw.raw; st.pending = []; continue; }
    // 3) re-read an already-correct word (stutter/self-correction): ignore
    // 4) a wrong word that matches nothing: remember it, so a skipped word can show what the recognizer heard instead
    if (st.pending.length < 6) st.pending.push(hw.raw);
  }
}
function raScore(st) {
  const n = st.toks.length; let ok = 0, bad = 0, unsure = 0;
  for (let ti = 0; ti < n; ti++) {
    const sl = []; for (let i = 0; i < st.slots.length; i++) if (st.slots[i].ti === ti) sl.push(st.slotState[i]);
    if (!sl.length || sl.every((x) => x === null)) continue;
    if (sl.every((x) => x === 'ok')) ok++; else if (sl.some((x) => x === 'bad')) bad++; else unsure++;
  }
  return { ok, bad, unsure };
}

export { RA_CONTR, RA_NUM, raNorm, raNumVal, raLev, raWordEq, raEntryEq, raHeardStream, raSlots, raFeed, raScore };
