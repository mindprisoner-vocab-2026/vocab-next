// services/grammarCoach.js — تصحيح جمل إنجليزي محلي بالكامل: مفيش سيرفر، مفيش مفتاح، مفيش تكلفة.
// الموديل ONNX (T5 مخصوص لتصحيح الجرامر) بيشتغل في Web Worker، والشرح والنطق من قواعد data/ai-config.json.
// الاستخدام:
//   import { createGrammarCoach, buildResult, pronHint } from '../services/grammarCoach.js';
//   const coach = createGrammarCoach({ onProgress: (pct) => … });
//   await coach.ready;                       // بيتحمّل مرة واحدة
//   const { corrected, wallMs } = await coach.correct('I am nurse in hospital');
//   const out = buildResult(original, corrected, coach.config);   // الأخطاء + الشرح

/* ------------------------------- diff + rules ------------------------------- */

const norm = (w) => String(w).toLowerCase().replace(/[^a-z0-9']/g, '');
export const words = (s) => String(s || '').trim().split(/\s+/).filter(Boolean);

export function diffWords(a, b) {
  const n = a.length, m = b.length;
  const dp = Array.from({ length: n + 1 }, () => new Int32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) {
    dp[i][j] = norm(a[i]) === norm(b[j]) ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  }
  const ops = []; let i = 0, j = 0;
  while (i < n && j < m) {
    if (norm(a[i]) === norm(b[j])) { ops.push({ op: 'keep', a: a[i], b: b[j] }); i++; j++; }
    else if (dp[i + 1][j] >= dp[i][j + 1]) { ops.push({ op: 'del', a: a[i] }); i++; }
    else { ops.push({ op: 'ins', b: b[j] }); j++; }
  }
  while (i < n) { ops.push({ op: 'del', a: a[i] }); i++; }
  while (j < m) { ops.push({ op: 'ins', b: b[j] }); j++; }
  return ops;
}

export function editBlocks(ops) {
  const blocks = []; let cur = null;
  for (const o of ops) {
    if (o.op === 'keep') { if (cur) { blocks.push(cur); cur = null; } continue; }
    cur = cur || { wrong: [], right: [], before: '', after: '' };
    if (o.op === 'del') cur.wrong.push(o.a); else cur.right.push(o.b);
  }
  if (cur) blocks.push(cur);
  let wi = 0;
  for (const b of blocks) {
    const idx = ops.findIndex((o, k) => k >= wi && o.op !== 'keep' && o.a === b.wrong[0] && o.b === b.right[0]);
    const start = idx < 0 ? 0 : idx;
    b.before = ops.slice(Math.max(0, start - 2), start).filter((o) => o.op === 'keep').map((o) => o.a).join(' ');
    const end = start + b.wrong.length + b.right.length;
    b.after = ops.slice(end, end + 2).filter((o) => o.op === 'keep').map((o) => o.a).join(' ');
    wi = end;
  }
  return blocks;
}

const PREPS = new Set(['in', 'on', 'at', 'to', 'for', 'of', 'with', 'by', 'from', 'about', 'into', 'over', 'under', 'since', 'during']);
const ARTICLES = new Set(['a', 'an', 'the']);
const IRREG_PAST = new Set(['went', 'saw', 'had', 'took', 'made', 'got', 'came', 'ate', 'said', 'knew', 'did', 'was', 'were', 'gave', 'found', 'told', 'thought', 'bought', 'brought', 'began', 'wrote', 'spoke', 'ran', 'drank', 'felt', 'left', 'met', 'paid', 'read', 'sat', 'slept', 'stood', 'taught', 'understood', 'wore', 'won', 'sent', 'built', 'caught', 'chose', 'drove', 'fell', 'fought', 'flew', 'forgot', 'heard', 'held', 'kept', 'led', 'lost', 'meant', 'rose', 'sold', 'spent', 'swam', 'threw', 'woke']);
const BASE_VERBS = new Set(['go', 'see', 'have', 'take', 'make', 'get', 'come', 'eat', 'say', 'know', 'do', 'give', 'find', 'tell', 'think', 'buy', 'bring', 'begin', 'write', 'speak', 'run', 'drink', 'feel', 'leave', 'meet', 'pay', 'read', 'sit', 'sleep', 'stand', 'teach', 'understand', 'wear', 'win', 'send', 'build', 'catch', 'choose', 'drive', 'fall', 'fight', 'fly', 'forget', 'hear', 'hold', 'keep', 'lead', 'lose', 'mean', 'rise', 'sell', 'spend', 'swim', 'throw', 'wake', 'work', 'study', 'live', 'like', 'want', 'need', 'play', 'watch', 'help', 'start', 'finish', 'call', 'ask', 'answer', 'learn']);

function lev(a, b) {
  const m = a.length, n = b.length;
  const d = Array.from({ length: m + 1 }, (_, i) => [i, ...Array(n).fill(0)]);
  for (let j = 0; j <= n; j++) d[0][j] = j;
  for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) {
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  }
  return d[m][n];
}

export function classify(block) {
  const ww = block.wrong.map(norm), rw = block.right.map(norm);
  if (block.right.length && block.right.every((x) => ARTICLES.has(norm(x)))) return 'article';
  if (block.wrong.length && block.wrong.every((x) => ARTICLES.has(norm(x)))) return 'article';
  if ((block.right.length === 1 && PREPS.has(rw[0])) || (block.wrong.length === 1 && PREPS.has(ww[0]))) return 'prep';
  if (ww.length === 1 && rw.length === 1) {
    const a = ww[0], b = rw[0];
    if (a !== b) {
      if (b === a + 's' || b === a + 'es' || (a === "don't" && b === "doesn't")) return 'agree';
      if (IRREG_PAST.has(b) && BASE_VERBS.has(a)) return 'tense';
      if (b === a + 'ed' || (a.endsWith('y') && b === a.slice(0, -1) + 'ied')) return 'tense';
      if (a === 'is' || a === 'am' || a === 'are') return 'tense';
      if (BASE_VERBS.has(b) && /ed$/.test(a)) return 'verbform';
      if (b === a + 's' || b === a + 'es' || (a.endsWith('y') && b === a.slice(0, -1) + 'ies')) return 'plural';
      if ((a === 'child' && b === 'children') || (a === 'person' && b === 'people')) return 'plural';
      if (lev(a, b) <= 2 && Math.abs(a.length - b.length) <= 2 && a[0] === b[0]) return 'spelling';
      if (lev(a, b) <= 1) return 'spelling';
    }
  }
  if (block.wrong.length && block.right.length === block.wrong.length) {
    const pairs = block.wrong.map((x, k) => [norm(x), norm(block.right[k])]);
    if (pairs.every(([a, b]) => b === a + 's' || b === a + 'es' || (a.endsWith('y') && b === a.slice(0, -1) + 'ies'))) return 'plural';
    if (pairs.every(([a, b]) => IRREG_PAST.has(b) && BASE_VERBS.has(a))) return 'tense';
  }
  return 'word';
}


const VOWEL_START = /^[aeiou]/i;
// تعويض $1..$9 في قاعدة، وتحويل {a} لـ a/an حسب الكلمة اللي بعدها.
function fillFix(fix, m) {
  let out = String(fix).replace(/\$(\d)/g, (_, d) => (m[+d] || ''));
  out = out.replace(/\{a\}\s+(\S+)/g, (_, w) => (VOWEL_START.test(w) ? 'an ' : 'a ') + w);
  return out.replace(/\s+/g, ' ').trim();
}
// نفس الإصلاح لكن على النص كله: بيتستخدم لما الموديل مبيغيّرش حاجة.
export function applyRuleFixes(text, config) {
  let out = String(text || '');
  for (const rule of (config && config.rules) || []) {
    if (!rule.fix) continue;
    let re; try { re = new RegExp(rule.find, 'gi'); } catch { continue; }
    out = out.replace(re, (...args) => fillFix(rule.fix, args.slice(0, -2)));
  }
  return fixContractions(out);
}

export function applyRules(blocks, originalText, config) {
  const out = blocks.map((b) => ({ ...b }));
  for (const rule of (config && config.rules) || []) {
    let re; try { re = new RegExp(rule.find, 'i'); } catch { continue; }
    const hit = originalText.match(re);
    if (!hit) continue;
    const hitText = hit[0].toLowerCase();
    let best = null, bestScore = -1;
    for (const b of out) {
      const w = b.wrong.join(' ').toLowerCase();
      if (rule.attach && !new RegExp(rule.attach, 'i').test((b.wrong.join(' ') + ' ' + b.right.join(' ')).trim())) continue;
      let score = rule.attach ? 2 : 0;
      if (w && hitText.includes(w)) score = Math.max(score, w.length);
      else if (w && w.includes(hitText)) score = Math.max(score, hitText.length);
      else if (hitText.split(/\s+/).some((t) => w.split(/\s+/).includes(t))) score = Math.max(score, 1);
      if (score > bestScore) { bestScore = score; best = b; }
    }
    if (best && bestScore > 0 && !best.ruleId) { best.ruleId = rule.id; best.say = rule.say; }
  }
  // قواعد حتمية (اللي فيها fix): لو الموديل عدّا الغلطة، القاعدة نفسها بتضيفها.
  for (const rule of (config && config.rules) || []) {
    if (!rule.fix) continue;
    let re; try { re = new RegExp(rule.find, 'gi'); } catch { continue; }
    let m;
    while ((m = re.exec(originalText))) {
      const hitText = m[0] || '';
      if (!hitText) { re.lastIndex++; continue; }
      const low = hitText.toLowerCase();
      const covered = out.some((b) => { const w = b.wrong.join(' ').toLowerCase(); return w && (low.includes(w) || w.includes(low)); });
      if (!covered) out.push({ wrong: words(hitText), right: words(fillFix(rule.fix, m)), ruleId: rule.id, say: rule.say, kind: 'article', before: '', after: '' });
    }
  }
  return out;
}

/* -------------------- تصحيح حتمي للاختصارات (مش من الموديل) -------------------- */
// «dont / doesnt / cant…» من غير فاصلة: الموديل بيصلّحها مرة ومرة لأ، فبنصلّحها هنا بقاعدة ثابتة
// بتشتغل في كل تشغيل. اللي مش كلمة إنجليزي أصلًا هو اللي بنلمسه، فمفيش خطر على كلمة صح.
const APOS_FIX = {
  dont: "don't", doesnt: "doesn't", didnt: "didn't", cant: "can't", wont: "won't",
  isnt: "isn't", arent: "aren't", wasnt: "wasn't", werent: "weren't", aint: "ain't",
  havent: "haven't", hasnt: "hasn't", hadnt: "hadn't",
  couldnt: "couldn't", wouldnt: "wouldn't", shouldnt: "shouldn't", mustnt: "mustn't",
  im: "I'm", ive: "I've", youre: "you're", theyre: "they're", weve: "we've", youve: "you've",
  thats: "that's", whats: "what's", wheres: "where's", whos: "who's", heres: "here's", theres: "there's",
  hes: "he's", shes: "she's", whod: "who'd", theyd: "they'd", youd: "you'd", wed: "we'd",
};
// فاعل مفرد غايب: «He dont like it» بتتصحح «doesn't» مش «don't».
const THIRD_PERSON = new Set(['he', 'she', 'it', 'this', 'that', 'who', 'everyone', 'everybody', 'someone', 'somebody',
  'nobody', 'anyone', 'anybody', 'each', 'neither', 'none', 'nothing', 'everything', 'something', 'one']);

const keepCase = (src, out) => (/^[A-Z]/.test(src) ? out.charAt(0).toUpperCase() + out.slice(1) : out);

export function fixContractions(text) {
  const src = String(text || '');
  if (!src) return src;
  return src.replace(/\b([A-Za-z]+)\b/g, (word, _w, offset) => {
    const low = word.toLowerCase();
    const target = APOS_FIX[low];
    if (!target) return word;
    if (low === 'dont') {
      const before = src.slice(0, offset).trimEnd().split(/\s+/).pop() || '';
      const prev = before.toLowerCase().replace(/[^a-z']/g, '');
      if (THIRD_PERSON.has(prev)) return keepCase(word, "doesn't");
      return keepCase(word, "don't");
    }
    return keepCase(word, target);
  });
}

/* ------------------------ حاجز بعد التصحيح (مش من الموديل) ------------------------ */
// كلمة زمن أو ظرف: الموديل ممنوع يغيّرها. تغييرها تغيير معنى مش تصحيح.
export const TIME_WORDS = new Set(['yesterday', 'today', 'tomorrow', 'tonight', 'now', 'then', 'ago', 'last', 'next', 'this', 'morning', 'afternoon', 'evening', 'night', 'week', 'weeks', 'month', 'months', 'year', 'years', 'day', 'days', 'always', 'never', 'sometimes', 'often', 'usually', 'already', 'still', 'yet', 'soon', 'later', 'before', 'after', 'since', 'until', 'till', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday', 'january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december']);

// بيعدّل الـops: (١) يرجّع أي كلمة زمن اتغيّرت، (٢) يرفض أي بلوك بيزوّد أو بيشيل أكتر من كلمة واحدة.
// بيرجّع ops نضيفة + النص النهائي اللي بيتعرض ويتنطق ويتنسخ.
export function guardCorrection(originalText, correctedText) {
  const ops = diffWords(words(originalText), words(correctedText)).map((o) => ({ ...o }));
  for (let i = 0; i < ops.length; i++) {
    const o = ops[i];
    if (o.op !== 'del' || !TIME_WORDS.has(norm(o.a))) continue;
    let j = i + 1;
    while (j < ops.length && ops[j].op === 'del') j++;
    if (j < ops.length && ops[j].op === 'ins') { ops[j] = { op: 'keep', a: o.a, b: o.a }; ops[i] = { op: 'drop' }; }
    else ops[i] = { op: 'keep', a: o.a, b: o.a };
  }
  let k = 0;
  while (k < ops.length) {
    if (ops[k].op === 'keep' || ops[k].op === 'drop') { k++; continue; }
    let e = k; const dels = [], inss = [];
    while (e < ops.length && ops[e].op !== 'keep' && ops[e].op !== 'drop') { (ops[e].op === 'del' ? dels : inss).push(e); e++; }
    if (dels.length > 1 || inss.length > 1) {
      for (const d of dels) ops[d] = { op: 'keep', a: ops[d].a, b: ops[d].a };
      for (const n of inss) ops[n] = { op: 'drop' };
    }
    k = e;
  }
  const clean = ops.filter((o) => o.op !== 'drop');
  const joined = clean.map((o) => (o.op === 'keep' || o.op === 'ins' ? o.b : '')).filter(Boolean).join(' ');
  return { ops: clean, corrected: joined || correctedText };
}

/* ------------------- شرح مطابق للتغيير الفعلي (مش قواعد عشوائية) ------------------- */
// الفعل الماضي لكل فعل شائع، عشان نعرف إذا كان التغيير تصريف للماضي ولا حاجة تانية.
const PAST_OF = new Map(Object.entries({
  go: 'went', see: 'saw', have: 'had', take: 'took', make: 'made', get: 'got', come: 'came', eat: 'ate',
  say: 'said', know: 'knew', do: 'did', give: 'gave', find: 'found', tell: 'told', think: 'thought', buy: 'bought',
  bring: 'brought', begin: 'began', write: 'wrote', speak: 'spoke', run: 'ran', drink: 'drank', feel: 'felt',
  leave: 'left', meet: 'met', pay: 'paid', sit: 'sat', sleep: 'slept', stand: 'stood', teach: 'taught',
  understand: 'understood', wear: 'wore', win: 'won', send: 'sent', build: 'built', catch: 'caught',
  choose: 'chose', drive: 'drove', fall: 'fell', fight: 'fought', fly: 'flew', forget: 'forgot', hear: 'heard',
  hold: 'held', keep: 'kept', lead: 'led', lose: 'lost', mean: 'meant', rise: 'rose', sell: 'sold',
  spend: 'spent', swim: 'swam', throw: 'threw', wake: 'woke', is: 'was', are: 'were', am: 'was',
}));
// أفعال صيغة الماضي فيها زي الأساسي، فمش ينفع نعتبرها غلط لما نلاقيها في جملة ماضية.
const SAME_PAST = new Set(['read', 'put', 'cut', 'hit', 'let', 'set', 'cost', 'shut', 'hurt', 'spread', 'bet', 'quit', 'burst', 'cast', 'fit', 'find']);
const PAST_RE = /\b(yesterday|ago|last\s+[a-z]+|in\s+(19|20)\d{2}|when\s+i\s+was)\b/i;
const HAS_3RD = new Map(Object.entries({ have: 'has', do: 'does', go: 'goes', be: 'is', was: 'is' }));
const isPastOf = (a, b) => PAST_OF.get(a) === b || b === a + 'ed' || b === a + 'd' || (a.endsWith('y') && b === a.slice(0, -1) + 'ied');

// نوع التغيير الحقيقي: هو ده اللي بيحدد الشرح، مش أي قاعدة في الكونفيج.
export function changeKind(block, sentence) {
  const w = block.wrong.map(norm), r = block.right.map(norm);
  const past = PAST_RE.test(String(sentence || ''));
  if (w.length === 1 && r.length === 1) {
    const a = w[0], b = r[0];
    if (a === b) return 'word';
    if (a === "don't" && b === "doesn't") return 'agree3';
    // اختصار من غير فاصلة عليا (dont / cant / im…) أو don't بقت doesn't: نوع لوحده عشان ياخد شرحه.
    if (APOS_FIX[a] && (b === APOS_FIX[a] || (a === 'dont' && b === "doesn't"))) return 'contraction';
    if (HAS_3RD.get(a) === b) return 'agree3';
    // الفعل بياخد s (she works) — لكن الاسم بيتجمع (two books)
    if (b === a + 's' || b === a + 'es' || (a.endsWith('y') && b === a.slice(0, -1) + 'ies')) return past || !BASE_VERBS.has(a) ? 'plural' : 'agree3';
    if (isPastOf(a, b)) return 'past';
    if (PAST_OF.has(b) && (a === b + 's' || a === b + 'es' || a.endsWith('ing'))) return 'present';
    if (b === a + 'ing' || (a.endsWith('e') && b === a.slice(0, -1) + 'ing') || (a.length > 2 && b === a + a.slice(-1) + 'ing')) return 'ing';
    if (PREPS.has(a) || PREPS.has(b)) return 'prep';
    if (ARTICLES.has(a) || ARTICLES.has(b)) return 'article';
    if (lev(a, b) <= 2 && a[0] === b[0]) return 'spelling';
    return 'word';
  }
  if (w.length && r.length && w.join(' ') === r.slice().reverse().join(' ')) return 'wordorder';
  if (r.length && r.every((x) => ARTICLES.has(x))) return 'article';
  if (w.length && w.every((x) => ARTICLES.has(x))) return 'article';
  if (r.length === w.length && r.every((x, k) => isPastOf(w[k], x))) return 'past';
  if (r.length === w.length && r.every((x, k) => x === w[k] + 's' || x === w[k] + 'es')) return past || !w.every((x) => BASE_VERBS.has(x)) ? 'plural' : 'agree3';
  return 'word';
}

const EXPLAIN = {
  contraction: (w, r) => `الاختصار بيتكتب بفاصلة عليا، وبيتبع الفاعل: ${w} → ${r}.`,
  agree3: (w, r) => `الفاعل مفرد غايب (he / she / it)، فالفعل بياخد s: ${w} → ${r}.`,
  past: (w, r) => `الكلام عن حاجة حصلت في الماضي، والفعل بيتصرف للماضي: ${w} → ${r}.`,
  present: (w, r) => `الكلام في المضارع، فالفعل بيرجع لصيغته الأساسية: ${w} → ${r}.`,
  ing: (w, r) => `بعد فعل زي like / enjoy / finish الفعل اللي بعده بياخد -ing: ${w} → ${r}.`,
  plural: (w, r) => `الاسم بعد كلمة بتدل على الجمع بيتجمع: ${w} → ${r}.`,
  prep: (w, r) => `حرف الجر المناسب للفعل هنا: ${w} → ${r}.`,
  article: (w, r) => `أداة التعريف أو التنكير مش مظبوطة: ${w} → ${r}.`,
  spelling: (w, r) => `إملاء: ${w} → ${r}.`,
  wordorder: (w, r) => `ترتيب الكلمات مش مظبوط: ${w} → ${r}.`,
  verbform: (w, r) => `صيغة الفعل مش مظبوطة بعد اللي قبله: ${w} → ${r}.`,
  word: (w, r) => `الكلمة الأنسب في المكان ده: ${w} → ${r}.`,
};
// شرح مايتقالش لو مش مطابق لنوع التغيير اللي حصل فعلًا.
const CONTRADICTS = {
  past: /(المضارع|بياخد\s*s|s\s*في\s*المضارع|حاضر)/,
  present: /(الماضي|بيتصرف\s*للماضي)/,
  agree3: /(الماضي|بيتصرف\s*للماضي)/,
  ing: /(الماضي|بياخد\s*s\b)/,
  plural: /(الماضي|المضارع)/,
};
// الشرح بيتقبل بس لو بيتكلم عن نفس نوع التغيير (مش أي قاعدة تانية).
const POSITIVE = {
  past: /الماضي/, present: /المضارع/, agree3: /(بياخد\s*s|المضارع|الفاعل|مطابق)/,
  ing: /(-?ing|بعد فعل)/, plural: /(الجمع|بيتجمع)/, prep: /حرف الجر/, article: /أداة/,
  spelling: /إملاء/, wordorder: /ترتيب/, verbform: /(صيغة الفعل|ing)/, word: /./,
};
const saysKind = (say, kind) => { const re = POSITIVE[kind]; return !re || re.test(String(say || '')); };
const KIND2TYPE = { agree3: 'agree', past: 'tense', present: 'tense', ing: 'verbform', plural: 'plural', prep: 'prep', article: 'article', spelling: 'spelling', wordorder: 'wordorder', verbform: 'verbform', word: 'word' };
export const sayFits = (say, kind) => { const re = CONTRADICTS[kind]; return !re || !re.test(String(say || '')); };

// أخطاء لسه في الجملة المصححة: بنقولها بصراحة بدل ما نقول «التصحيح كامل».
export function findLeftovers(corrected) {
  const toks = words(corrected);
  const out = [];
  const past = PAST_RE.test(String(corrected || ''));
  for (let i = 1; i < toks.length; i++) {
    const w = norm(toks[i]);
    if (!past || !BASE_VERBS.has(w) || SAME_PAST.has(w) || TIME_WORDS.has(w)) continue;
    if (/ing$/.test(w) || PAST_OF.has(w)) continue; // مصدر بـ-ing أو صيغة ماضي تانية
    const prev = norm(toks[i - 1]);
    if (prev === 'to' || prev === 'and' || prev === 'i' || prev === 'we' || prev === 'they' || prev === 'he' || prev === 'she' || prev === 'you') out.push({ kind: 'past', word: toks[i] });
  }
  for (let i = 0; i < toks.length - 1; i++) {
    const w = norm(toks[i]);
    if (w !== 'many' && w !== 'several' && w !== 'few' && w !== 'two' && w !== 'three') continue;
    const n = norm(toks[i + 1]);
    if (n && !n.endsWith('s') && !/^(much|more|of|people|children|men|women|feet|teeth|money|time|water|food|information|advice)$/.test(n)) out.push({ kind: 'plural', word: toks[i + 1] });
  }
  const seen = new Set();
  return out.filter((x) => { const k = x.kind + x.word; if (seen.has(k)) return false; seen.add(k); return true; });
}

export function buildResult(originalText, correctedText, config) {
  // تصحيح الاختصارات بيتم قبل المقارنة، عشان يظهر في قايمة الأخطاء بشرحه مش يتغيّر في صمت.
  const fixedText = fixContractions(correctedText);
  const g = guardCorrection(originalText, fixedText);
  const ops = g.ops;
  const blocks = applyRules(editBlocks(ops), originalText, config);
  // الموديل مبيغيّرش حاجة؟ يبقى النص الصح هو اللي القواعد الحتمية صلّحته.
  const modelChanged = String(fixedText || '').trim() !== String(originalText || '').trim();
  // قواعد الأدوات حتمية وبتتطبق مرة واحدة بس (بعد التصحيح مش بتلاقي حاجة تصلّحها)
  const corrected = fixContractions(applyRuleFixes(modelChanged ? g.corrected : originalText, config));
  // ops بتتحسب من النص النهائي (بعد قواعد الأدوات) عشان سطر «الجملة الصح» يعرض التصحيح كامل
  const opsFinal = guardCorrection(originalText, corrected).ops;
  const mistakes = blocks.map((b) => {
    const kind = b.kind || changeKind(b, originalText);
    const type = classify(b);
    const wrong = b.wrong.join(' ') || '(ناقص)';
    const right = b.right.join(' ') || '(زيادة)';
    const tpl = ((config && config.types) || {})[KIND2TYPE[kind] || type] || '';
    const cfgSay = tpl.replace('{wrong}', wrong).replace('{right}', right);
    let say = '';
    if (b.say && sayFits(b.say, kind) && saysKind(b.say, kind)) say = b.say;
    if (!say && cfgSay && sayFits(cfgSay, kind) && saysKind(cfgSay, kind)) say = cfgSay;
    if (!say) say = (EXPLAIN[kind] || EXPLAIN.word)(wrong, right); // غير كده: تسمية قاعدة عامة صح
    return { kind, type, wrong, right, say, ruleId: b.ruleId || null, before: b.before || '', after: b.after || '' };
  });
  return { corrected, ops: opsFinal, mistakes, leftover: findLeftovers(corrected) };
}

/* ------------------------------- pronunciation ------------------------------- */

const VOWELS = 'aeiouy';

export function syllabify(word) {
  const w = String(word || '').toLowerCase().replace(/[^a-z']/g, '');
  if (w.length < 4) return [w.toUpperCase()];
  const parts = []; let cur = '';
  const digraphs = ['th', 'sh', 'ch', 'ph', 'wh', 'ck', 'ng', 'gh'];
  for (let i = 0; i < w.length; i++) {
    const c = w[i]; const curV = VOWELS.includes(c);
    cur += c;
    if (!curV) continue;
    let j = i + 1;
    while (j < w.length && !VOWELS.includes(w[j])) j++;
    if (j >= w.length) break;
    const cluster = w.slice(i + 1, j);
    if (!cluster.length) continue;
    let splitAt;
    if (cluster.length === 1) splitAt = i + 1;
    else if (digraphs.includes(cluster.slice(0, 2))) splitAt = i + 1 + (cluster.length > 2 ? 1 : 0);
    else splitAt = i + 1 + cluster.length - 1;
    parts.push(cur);
    cur = w.slice(i + 1, splitAt);
    i = splitAt - 1;
  }
  if (cur) parts.push(cur);
  const last = parts[parts.length - 1];
  if (last && last.length <= 2 && /e$/.test(last) && parts.length > 1) { parts[parts.length - 2] += last; parts.pop(); }
  return parts.filter(Boolean);
}

function scoreWord(word, cfg) {
  const w = word.toLowerCase().replace(/[^a-z']/g, '');
  let s = 0;
  for (const t of cfg.tricky || []) { let re; try { re = new RegExp(t.re, 'i'); } catch { continue; } if (re.test(w)) s += 2; }
  if (cfg.dict && cfg.dict[w]) s += 3;
  if (w.length >= 8) s += 2; else if (w.length >= 6) s += 1;
  if (/\d/.test(word)) s -= 2;
  return s;
}

export function pronHint(sentence, config) {
  const cfg = (config && config.pron) || {};
  const list = String(sentence || '').match(/[A-Za-z][A-Za-z'-]*/g) || [];
  if (!list.length) return null;
  let best = null, bestScore = -1;
  for (const w of list) {
    const sc = scoreWord(w, cfg);
    if (sc > bestScore || (sc === bestScore && w.length > (best || '').length)) { best = w; bestScore = sc; }
  }
  const key = best.toLowerCase();
  const known = cfg.dict && (cfg.dict[key] || cfg.dict[best]);
  const syl = known ? known.syl : syllabify(best).join('-');
  let say = known ? known.say : '';
  if (!say) for (const t of cfg.tricky || []) { let re; try { re = new RegExp(t.re, 'i'); } catch { continue; } if (re.test(key)) { say = t.say; break; } }
  if (!say) say = 'قسّمها مقاطع وابدأ بالشدة: ' + syl;
  return { word: best, syl, say, exact: !!known };
}

/* ------------------------------- worker API ------------------------------- */

/* --------------------- تقسيم النص لجمل + حد أقصى للتوليد --------------------- */
// الموديل أصغر بكتير في الشغل لو خد جملة واحدة: أقل تشويش، ومش بيقصر الجملة الطويلة.
export const SENT_LIMIT = 8; // أقصى عدد جمل في الطلب الواحد، عشان الزمن ما يتضاعفش
export function splitSentences(text) {
  const s = String(text || '').trim();
  if (!s) return [];
  const raw = s.match(/[^.!?\n]+[.!?]*/g) || [s];
  const out = [];
  for (const piece of raw) {
    const p = piece.trim();
    if (!p) continue;
    // جزء قصير (زي «e.g.») أو بيبدأ بحرف صغير = مش بداية جملة، بيرجع يتلزق باللي قبله
    if (out.length && (words(p).length < 3 || /^[a-z0-9]/.test(p))) out[out.length - 1] += ' ' + p;
    else out.push(p);
  }
  return out.length ? out : [s];
}
// الحد الأقصى للكلمات المولدة: على قد الجملة، مش 48 لكل حاجة.
export const maxNewFor = (sentence, cap = 48) => Math.max(16, Math.min(cap, Math.ceil(words(sentence).length * 1.6) + 8));

// بيعمل worker واحد ويعيد استخدامه. الموديل بيتحمّل مرة واحدة ويفضل في الذاكرة.
export function createGrammarCoach(opts = {}) {
  const workerUrl = opts.workerUrl || new URL('../workers/grammar.worker.js', import.meta.url);
  const configUrl = opts.configUrl || new URL('../data/ai-config.json', import.meta.url);
  const onProgress = opts.onProgress || (() => {});
  const worker = new Worker(workerUrl, { type: 'module' });
  let seq = 0;
  const pending = new Map();
  let config = null;

  const ready = (async () => {
    config = await (await fetch(configUrl, { cache: 'no-cache' })).json();
    worker.postMessage({ type: 'load', config });
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('model load timeout')), 180000);
      const onMsg = (e) => {
        const d = e.data || {};
        if (d.type === 'progress') onProgress(Math.min(96, d.pct || 0), d.file);
        else if (d.type === 'ready') { clearTimeout(t); worker.removeEventListener('message', onMsg); onProgress(100); resolve({ loadMs: d.loadMs }); }
        else if (d.type === 'error') { clearTimeout(t); worker.removeEventListener('message', onMsg); reject(new Error(d.error)); }
      };
      worker.addEventListener('message', onMsg);
    });
  })();

  worker.addEventListener('message', (e) => {
    const d = e.data || {};
    if (d.type === 'result' || d.type === 'error') {
      const p = pending.get(d.id); pending.delete(d.id);
      if (p) d.type === 'result' ? p.resolve(d) : p.reject(new Error(d.error));
    }
  });

  const askWorker = (text, maxNew) => {
    const id = ++seq;
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject });
      worker.postMessage({ type: 'correct', id, text, maxNew });
    });
  };

  return {
    get config() { return config; },
    ready,
    // جملة واحدة في المرة: النص بيتقسم، وكل جملة بتتصحح لوحدها، وبعدين بيتجمعوا تاني.
    async correct(text) {
      const t0 = performance.now();
      const cap = (config && config.prompt && config.prompt.max_new_tokens) || 48;
      const parts = splitSentences(text);
      const use = parts.slice(0, SENT_LIMIT);
      const fixed = [];
      let ttft = null;
      for (const piece of use) {
        const d = await askWorker(piece, maxNewFor(piece, cap));
        if (ttft === null && d.ttftMs != null) ttft = d.ttftMs;
        fixed.push(fixContractions(String(d.corrected || piece).trim()));
      }
      const rest = parts.slice(SENT_LIMIT);
      if (rest.length) fixed.push(rest.join(' ')); // زيادة عن الحد: بتفضل زي ما هي بدل ما تتأخر
      return { corrected: fixed.join(' '), ttftMs: ttft, totalMs: Math.round(performance.now() - t0), wallMs: Math.round(performance.now() - t0), parts: parts.length };
    },

    destroy() { worker.terminate(); },
  };
}
