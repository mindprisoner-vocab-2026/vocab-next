// المعاني اللي الكويز مسموح يسأل عنها.
// القاعدة: المعنى الأول (اللي صفحة الكلمة بتفتح بيه) دايمًا، وأي معنى تاني بشرط إنه مش مؤرخ
// وليه مثال استخدام خاص بيه في القاموس.
// سبب الباج (QA 70): ويكشنري بتحط علامة archaic/obsolete في HTML بره نص التعريف، فالفلتر النصي
// ما بيشوفهاش، فكلمة drowsy كان بيتسأل عن المعنى القديم «Boring.» والطالب اللي يعرف «sleepy» يتعلم غلط.
// الكويز دلوقتي ما بيسألش عن معنى غير الأول، والمعاني التانية بتدخل بس لو عندها دليل استخدام.
export const NO_DEF = 'No dictionary entry was found. This is the translation.';
export const realDef = (m) => !!(m && m.def_en && !m.noDef && m.def_en !== NO_DEF);
// النص اللي بيتعرض للمستخدم كتعريف إنجليزي: نص داخلي زي NO_DEF عمره ما يظهر في الواجهة.
export const shownDef = (m) => (m && m.def_en && m.def_en !== NO_DEF ? m.def_en : '');

const DATED = /\b(archaic|obsolete|dated|historical|now rare|phonograph|gramophone)\b/i;
// العلامات بتيجي أحيانًا في نص التعريف نفسه، وأحيانًا في labels لو المصدر وفرها.
export const isDatedSense = (m) => DATED.test(String((m && m.def_en) || '')) || (Array.isArray(m && m.labels) && m.labels.some((l) => DATED.test(String(l))));
// تعريف يصلح يكون إجابة كويز: مش سطر صيانة من ويكشنري، ومش قصير أوي.
export const reliableDef = (m) => realDef(m) && String(m.def_en).trim().length >= 12 && !/^(can we add|this sense|used to indicate)/i.test(String(m.def_en).trim());

// مثال حقيقي خاص بالمعنى: لازم يكون مختلف عن أمثلة المعاني التانية في نفس الكلمة.
// الأمثلة المنسوخة من معنى تاني (donor) مش دليل على المعنى ده.
export function ownExample(entry, m) {
  const own = Array.isArray(m && m.examples) ? m.examples.filter((x) => x && x.en && !x.donor) : [];
  if (!own.length) return false;
  const others = new Set();
  for (const o of (entry && entry.meanings) || []) {
    if (o === m) continue;
    for (const x of (o && o.examples) || []) if (x && x.en) others.add(String(x.en).trim());
  }
  return own.some((x) => !others.has(String(x.en).trim()));
}

// المعنى الأساسي: أول معنى حقيقي مش مؤرخ. ده اللي صفحة الكلمة بتفتح بيه واللي الطالب بيتعلمه.
export function primarySense(entry) {
  const ms = (entry && entry.meanings) || [];
  return ms.find((m) => realDef(m) && !isDatedSense(m)) || ms.find(realDef) || ms[0] || {};
}

// المعاني المسموح الكويز يسأل عنها لهذه الكلمة.
// كلمة معناها عربي بس (شرح أو gloss) من غير تعريف إنجليزي: برضه ليها معنى يتسأل عنه.
const hasAr = (m) => /[\u0600-\u06FF]/.test(String((m && (m.short_ar || m.def_ar || m.ar)) || ''));
export function quizSenses(entry) {
  const ms = (entry && entry.meanings) || [];
  const p = primarySense(entry);
  const out = (realDef(p) || hasAr(p)) ? [p] : [];
  for (const m of ms) {
    if (m === p || !realDef(m)) continue;
    if (!m.common || isDatedSense(m) || !reliableDef(m) || !ownExample(entry, m)) continue;
    out.push(m);
  }
  return out;
}

// أنواع الأسئلة اللي سؤالها عن معنى واحد بس: السؤال بيسأل «إيه معنى الكلمة» من غير جملة توضح المعنى،
// فلو اتسأل عن معنى غير الأول الطالب اللي يعرف المعنى الحقيقي هيتعلم غلط.
export const primaryOnlyKind = (kind) => kind === 'meaning' || kind === 'word' || kind === 'translation' || kind === 'recall';
