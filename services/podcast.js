// بودكاست من نص المستند: صوتين بيتبدلوا، بيتكلموا عن النص نفسه.
// مفيش أي خدمة مدفوعة: السكريبت بيتبني من جمل النص + معاني الكلمات من القاموس اللي عندنا،
// والصوت من متصفح المستخدم (speechSynthesis). مفيش ملف صوت بيتحفظ، التشغيل حي.
import { lookupWord } from './dictionaryService.js';
import { pickVoice } from './speechService.js';

const WPM = 150; // تقدير: سرعة قراءة معقولة

export function splitSentences(text) {
  return String(text || '')
    .replace(/\s+/g, ' ')
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.split(' ').length >= 4);
}

export function estimateMinutes(text) {
  const w = String(text || '').trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round((w / WPM) * 10) / 10);
}

const STOP = new Set('the a an and or but of to in on at for with from as is are was were be been being am do does did have has had i you he she it we they me him her us them my your his its our their this that these those there here what which who whom whose when where why how not no nor so than then too very just also only even still yet can could may might must shall should will would one two three'.split(' '));

// كلمة من الجملة تستاهل إننا نقف عندها: أطول كلمة مش وظيفية.
function pickWord(sentence) {
  const ws = sentence.toLowerCase().match(/[a-z][a-z'-]{3,}/g) || [];
  const cand = ws.filter((w) => !STOP.has(w));
  if (!cand.length) return '';
  return cand.sort((a, b) => b.length - a.length)[0];
}

// سكريبت حوار: A بيقرأ الجملة، B بيوقف عند كلمة ويقول معناها.
export async function buildScript(text, { long = false, onProgress } = {}) {
  const all = splitSentences(text);
  const cap = long ? 40 : 8;
  const sents = all.slice(0, cap);
  const words = sents.map(pickWord);
  // المعاني بتتجاب مع بعض مش واحد ورا التاني، وكل كلمة ليها سقف ٢ ثانية: النص ما يستناش القاموس.
  const gloss = async (w) => {
    if (!w) return '';
    try {
      const job = (async () => {
        const { entry, enrich } = await lookupWord(w, { light: true });
        if (enrich) await enrich;
        return entry?.meanings?.find((m) => m.short_ar)?.short_ar || '';
      })();
      return await Promise.race([job.catch(() => ''), new Promise((r) => setTimeout(() => r(''), 2000))]);
    } catch { return ''; }
  };
  const ars = await Promise.all(words.map(gloss));
  onProgress?.(1);
  const turns = [];
  if (long) turns.push({ who: 'A', lang: 'en-US', say: 'Welcome. We are reading this text together, a few sentences at a time.' });
  sents.forEach((s, i) => {
    turns.push({ who: 'A', lang: 'en-US', say: s });
    const w = words[i]; const ar = ars[i];
    if (w && ar) turns.push({ who: 'B', lang: 'ar-EG', say: 'كلمة ' + w + '، معناها ' + ar + '.' });
    else if (w) turns.push({ who: 'B', lang: 'ar-EG', say: 'كمّل، الجملة اللي بعدها.' });
  });
  if (all.length > cap) turns.push({ who: 'B', lang: 'ar-EG', say: 'وقفنا هنا. لو عايز باقي النص، شغّل النسخة الطويلة.' });
  return turns;
}

let playing = null;

export function stop() {
  try { window.speechSynthesis.cancel(); } catch { /* مش شغال */ }
  playing = null;
}

export function play(turns, { onTurn, onEnd } = {}) {
  stop();
  const synth = window.speechSynthesis;
  if (!synth) { onEnd?.('unsupported'); return; }
  playing = turns;
  let i = 0;
  const next = () => {
    if (playing !== turns) return;
    if (i >= turns.length) { playing = null; onTurn?.(-1); onEnd?.('done'); return; }
    const t = turns[i];
    const u = new SpeechSynthesisUtterance(t.say);
    u.lang = t.lang;
    const v = pickVoice(t.lang);
    if (v) u.voice = v;
    // الصوتين مختلفين: A أسرع وأعلى شوية، B أهدى وأبطأ.
    u.rate = t.who === 'A' ? 0.95 : 0.88;
    u.pitch = t.who === 'A' ? 1.05 : 0.92;
    u.onstart = () => onTurn?.(i);
    u.onend = () => { i++; next(); };
    u.onerror = () => { i++; next(); };
    try { synth.speak(u); } catch { onEnd?.('error'); }
  };
  next();
}

export const isPlaying = () => !!playing;
