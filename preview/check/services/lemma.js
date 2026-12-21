// Small rule-based lemmatiser. Returns candidate base forms (best first). The search page only uses a candidate the dictionary actually knows.
const IRREG = { better: 'good', best: 'good', worse: 'bad', worst: 'bad', ran: 'run', went: 'go', gone: 'go', was: 'be', were: 'be', been: 'be', am: 'be', is: 'be', are: 'be', ate: 'eat', eaten: 'eat', did: 'do', done: 'do', had: 'have', has: 'have', saw: 'see', seen: 'see', took: 'take', taken: 'take', made: 'make', said: 'say', came: 'come', gave: 'give', given: 'give', wrote: 'write', written: 'write', knew: 'know', known: 'know', thought: 'think', bought: 'buy', brought: 'bring', found: 'find', got: 'get', began: 'begin', begun: 'begin', spoke: 'speak', spoken: 'speak', children: 'child', men: 'man', women: 'woman', feet: 'foot', teeth: 'tooth', mice: 'mouse', geese: 'goose', people: 'person', lives: 'life', wives: 'wife', knives: 'knife', leaves: 'leaf' };
const KEEP = new Set(['news', 'series', 'species', 'bus', 'gas', 'glass', 'class', 'pass', 'mass', 'boss', 'kiss', 'miss', 'less', 'chess', 'dress', 'stress', 'process', 'business', 'address', 'success', 'access', 'princess', 'happiness', 'this', 'his', 'yes', 'always', 'perhaps', 'its', 'us', 'plus', 'thus', 'analysis', 'basis', 'crisis', 'lens', 'physics', 'mathematics']);
const CVC = /^[^aeiou]{1,2}[aeiou][^aeiouwxy]$/; // hop, writ, mak -> try +e first (hope, write, make)
export function lemmaCandidates(raw) {
  const w = String(raw || '').trim().toLowerCase(); if (!/^[a-z]{3,}$/.test(w) || KEEP.has(w)) return [];
  if (IRREG[w]) return [IRREG[w]];
  const out = []; const add = (x) => { if (x && x !== w && x.length >= 2 && !out.includes(x)) out.push(x); };
  if (/ies$/.test(w)) add(w.slice(0, -3) + 'y');
  if (/(ches|shes|sses|xes|zes|oes)$/.test(w)) add(w.slice(0, -2));
  if (/s$/.test(w) && !/(ss|us|is)$/.test(w)) add(w.slice(0, -1));
  if (/ied$/.test(w)) add(w.slice(0, -3) + 'y');
  if (/ing$/.test(w) && w.length > 5) { const b = w.slice(0, -3); if (/(.)\1$/.test(b) && !/(ll|ss|zz)$/.test(b)) add(b.slice(0, -1)); if (CVC.test(b)) add(b + 'e'); add(b); add(b + 'e'); }
  if (/ed$/.test(w) && w.length > 4) { const b = w.slice(0, -2); if (/(.)\1$/.test(b) && !/(ll|ss|zz)$/.test(b)) add(b.slice(0, -1)); if (CVC.test(b)) add(b + 'e'); add(b); add(w.slice(0, -1)); add(b + 'e'); }
  // Comparatives: only the unambiguous shapes (happier -> happy, bigger -> big). Plain -er/-est words (reader, water, forest) are never stripped.
  if (/(ier|iest)$/.test(w) && w.length > 5) add(w.replace(/(ier|iest)$/, 'y'));
  else if (/(er|est)$/.test(w) && w.length > 5) { const b = w.replace(/(er|est)$/, ''); if (/([^aeiourlsz])\1$/.test(b)) add(b.slice(0, -1)); }
  return out;
}
