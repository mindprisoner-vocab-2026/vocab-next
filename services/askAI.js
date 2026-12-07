// services/askAI.js — العميل بتاع الأسئلة (Q&A / تعريفات / اشرحلي الغلط).
// بيروح لـCloudflare Worker بتاعنا، والـWorker هو اللي بيكلم Workers AI. مفيش أي مفتاح في الويب.
// البرومبتات كلها من data/ai-config.json -> ask.
import { pronHint } from './grammarCoach.js';

let cfgPromise = null;
const loadCfg = (url = new URL('../data/ai-config.json', import.meta.url)) => {
  cfgPromise = cfgPromise || fetch(url, { cache: 'no-cache' }).then((r) => r.json());
  return cfgPromise;
};

// بيقرا SSE من الـWorker ويبعث كل قطعة نص لوحده. بيرجّع النص الكامل في الآخر.
// بيرجع نص فاضي أحيانًا (موديلات reasoning). بنعيد مرة واحدة بموديل بديل قبل ما نستسلم.
export async function askStream(opts) {
  const first = await streamOnce(opts);
  if (first && first.trim()) return first;
  const cfg = opts.config || await loadCfg();
  const fb = (cfg.ask && cfg.ask.models && cfg.ask.models.fallback) || [];
  const alt = fb.map((k) => (cfg.ask.models.allow || {})[k]).filter(Boolean)[0];
  if (!alt) return first;
  return streamOnce({ ...opts, modelOverride: alt });   // emptyRetry
}

async function streamOnce({ messages, onToken, signal, config, modelOverride }) {
  const cfg = config || await loadCfg();
  const a = cfg.ask || {};
  const url = a.worker_url;
  if (!url || url.includes('REPLACE_ME')) throw new Error('ASK worker URL مش متظبط في ai-config.json');
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ messages, model: modelOverride || a.model, max_tokens: a.max_tokens || 400 }),
    signal,
  });
  if (!res.ok) throw new Error('HTTP ' + res.status + ' ' + (await res.text()).slice(0, 120));
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = '', full = '';
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    const lines = buf.split('\n');
    buf = lines.pop() || '';
    for (const line of lines) {
      const t = line.trim();
      if (!t.startsWith('data:')) continue;
      const data = t.slice(5).trim();
      if (!data || data === '[DONE]') continue;
      try {
        const j = JSON.parse(data);
        const piece = j.response || (j.choices && j.choices[0] && j.choices[0].delta && j.choices[0].delta.content) || '';
        if (piece) { full += piece; onToken && onToken(piece, full); }
      } catch { /* heartbeat */ }
    }
  }
  return full;
}

const fill = (tpl, vars) => String(tpl || '').replace(/\{(\w+)\}/g, (_, k) => (vars[k] == null ? '' : vars[k]));

// 1) اسأل عن الكلمة: تعريف + مثال + فرق عن كلمة قريبة
export async function askWord(term, { onToken, signal, config, level = 'A2' } = {}) {
  const cfg = config || await loadCfg();
  const a = cfg.ask || {};
  const msgs = [
    { role: 'system', content: fill(a.system, { lang: a.reply_lang || 'Arabic (Egyptian)' }) },
    { role: 'user', content: fill(a.word_prompt, { term, level }) },
  ];
  return askStream({ messages: msgs, onToken, signal, config: cfg });
}

// تصحيح أونلاين لما موديل الجهاز مقفول: بنطلب الجملة المصحّحة بس (بدون JSON) عشان مخرجات
// الموديل الصغيرة بتكسر الـJSON؛ والأخطاء بتتحسب من الفرق بين الجملتين في الواجهة.
export async function askCorrect(sentence, { signal, config } = {}) {
  const cfg = config || await loadCfg();
  const msgs = [
    { role: 'system', content: 'You correct English sentences for an Arabic speaker at A2 level. Reply with the corrected sentence only, in one line, no quotes, no explanation, no JSON.' },
    { role: 'user', content: String(sentence || '').slice(0, 600) },
  ];
  const out = await askStream({ messages: msgs, signal, config: cfg });
  let fix = String(out || '').trim();
  fix = fix.replace(/^```[a-z]*\s*/i, '').replace(/```$/, '').trim();
  const m = fix.match(/["']?fix["']?\s*:\s*["']?([^"'}\n]+)/i);
  if (m) fix = m[1].trim();
  fix = fix.replace(/^["'“”]+|["'“”]+$/g, '').split('\n')[0].trim();
  return { corrected: fix, raw: out };
}

// 2) اشرحلي الغلط: بياخد الجملة والتصحيح والأخطاء من المصحّح المحلي
export async function askExplain(original, corrected, mistakes, { onToken, signal, config } = {}) {
  const cfg = config || await loadCfg();
  const a = cfg.ask || {};
  const list = (mistakes || []).map((m) => `${m.wrong} -> ${m.right} (${m.type})`).join('; ');
  const msgs = [
    { role: 'system', content: fill(a.system, { lang: a.reply_lang || 'Arabic (Egyptian)' }) },
    { role: 'user', content: fill(a.explain_prompt, { original, corrected, mistakes: list }) },
  ];
  return askStream({ messages: msgs, onToken, signal, config: cfg });
}

// 3) سؤال حر
export async function askFree(question, { onToken, signal, config, context = '' } = {}) {
  const cfg = config || await loadCfg();
  const a = cfg.ask || {};
  const msgs = [
    { role: 'system', content: fill(a.system, { lang: a.reply_lang || 'Arabic (Egyptian)' }) },
    { role: 'user', content: fill(a.free_prompt, { question, context }) },
  ];
  return askStream({ messages: msgs, onToken, signal, config: cfg });
}

export { pronHint };
