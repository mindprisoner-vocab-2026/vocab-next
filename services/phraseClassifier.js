// Decides whether a search term is a Word, Phrase, Phrasal Verb, Idiom or Expression.
import { normalizeTerm } from '../js/utils.js';
const PARTICLES = new Set(['up', 'down', 'out', 'off', 'on', 'in', 'over', 'away', 'back', 'after', 'about', 'around', 'through', 'into', 'for', 'along', 'across', 'apart', 'ahead', 'by', 'with', 'to', 'at']);
const LIGHT_VERBS = new Set(['make', 'take', 'have', 'do', 'give', 'get', 'pay', 'keep', 'set', 'catch', 'go', 'come', 'lose', 'break', 'hold', 'put', 'run', 'play']);
const COMMON_VERBS = new Set([...LIGHT_VERBS, 'look', 'turn', 'bring', 'carry', 'figure', 'find', 'pick', 'show', 'work', 'call', 'check', 'fill', 'cut', 'drop', 'end', 'hang', 'let', 'pass', 'point', 'pull', 'push', 'sort', 'stand', 'throw', 'wake', 'sit', 'cheer', 'back', 'clean', 'close', 'cool', 'deal', 'dress', 'eat', 'fall', 'fight', 'grow', 'hand', 'hurry', 'join', 'knock', 'lay', 'log', 'move', 'open', 'sign', 'slow', 'speak', 'try', 'wash', 'watch', 'write']);
const IDIOM_HINTS = ['piece of cake', 'break the ice', 'spill the beans', 'under the weather', 'once in a blue moon', 'hit the nail on the head', 'cost an arm and a leg', 'let the cat out of the bag', 'the ball is in your court', 'bite the bullet', 'call it a day', 'kill two birds with one stone', 'on the fence', 'beat around the bush', 'cut corners', 'a blessing in disguise'];
const EXPRESSION_HINTS = ['by the way', 'as soon as possible', 'no problem', 'of course', 'in fact', 'as a result', 'at least', 'in order to', 'good luck', 'how are you', 'excuse me', 'never mind', 'you are welcome', "you're welcome", 'thank you', 'see you later', 'take care'];
export const TYPE_LABELS = { word: 'wc.word', phrase: 'pos.phrase', phrasal_verb: 'pos.phrasal_verb', idiom: 'type.idiom', expression: 'type.expression' }; // i18n keys
export function classifyTerm(raw) {
  const term = normalizeTerm(raw); const words = term.split(' ');
  if (words.length === 1) return 'word';
  if (IDIOM_HINTS.includes(term)) return 'idiom';
  if (EXPRESSION_HINTS.includes(term)) return 'expression';
  const last = words[words.length - 1];
  if (words.length <= 3 && COMMON_VERBS.has(words[0]) && PARTICLES.has(last) && !['the', 'a', 'an'].includes(words[1])) return 'phrasal_verb';
  if (words.length === 3 && COMMON_VERBS.has(words[0]) && PARTICLES.has(words[1]) && PARTICLES.has(last)) return 'phrasal_verb'; // look forward to / get along with
  if (LIGHT_VERBS.has(words[0])) return 'expression'; // collocation: make a decision, take care of
  if (words.length >= 4 && /^(the|a|an)\b|\b(the|a|an|of|in|on)\b/.test(term)) return 'idiom';
  return 'phrase';
}
