import { icon } from '../../components/icons.js';
import { h, spinner, notice, clear } from '../dom.js';
import { lookupWord, entryFromTranslation } from '../../services/dictionaryService.js';
import { OfflineError, NotFoundError } from '../../services/network.js';
import { renderWordCard } from '../../components/wordCard.js';
import { searchForm } from './home.js';
import { parseTerms } from '../utils.js';
import { kvGet, kvSet } from '../store.js';
import { openAddToList } from '../../components/addToList.js';
import { lemmaCandidates } from '../../services/lemma.js';
import { isArabic, translateToEnglish } from '../../services/translationService.js';

export async function render(host, { arg }) {
  const terms = parseTerms(decodeURIComponent(arg || ''));
  host.append(searchForm(terms.join(', ')));
  if (!terms.length) { host.append(notice('Type a word or phrase to start.')); return; }
  const grid = h('div', { class: 'cards-grid' + (terms.length === 1 ? ' single' : '') });
  const found = [];
  host.append(terms.length > 1 ? h('div', { class: 'row gap wrap bar' }, h('span', { class: 'muted' }, `${terms.length} words`), h('button', { class: 'btn', onclick: () => found.length && openAddToList(found) }, [icon('star'), 'Add all to List'])) : null, grid);
  const slots = terms.map(() => { const s = h('div', { class: 'card' }); grid.append(s); return s; });

  async function searchOne(t, i, pick = null) {
    const slot = slots[i]; clear(slot);
    const label = h('span', {}, terms.length > 1 ? `Searching “${t}”...` : 'Searching...');
    slot.append(h('div', { class: 'loading', role: 'status', 'aria-live': 'polite' }, h('span', { class: 'spin', 'aria-hidden': 'true' }), label));
    const t1 = setTimeout(() => (label.textContent = 'Loading meanings...'), 1500);
    const t2 = setTimeout(() => (label.textContent = 'Still working. Your connection looks slow...'), 6000);
    try {
      let word = t, banner = null;
      if (isArabic(t)) {
        label.textContent = 'Finding the English word...';
        const tr = await translateToEnglish(t); word = pick || tr.words[0];
        banner = h('div', { class: 'ar-banner', role: 'status' }, h('div', {}, h('span', { class: 'ar', dir: 'rtl', lang: 'ar' }, t), ' \u2192 ', h('strong', {}, word)),
          tr.words.length > 1 ? h('div', { class: 'row gap wrap' }, h('span', { class: 'muted small' }, 'Not the right word? Try:'), tr.words.filter((w) => w !== word).slice(0, 4).map((w) => h('button', { class: 'badge link', type: 'button', onclick: () => searchOne(t, i, w) }, w))) : null);
      }
      let normalised = null; let looked = null;
      if (!isArabic(t) && !pick && !/\s/.test(word)) { // inflected form: show the base word (searches -> search), with a way back
        for (const c of lemmaCandidates(word)) { try { looked = await lookupWord(c); normalised = word; word = c; break; } catch { /* not a word: try the next candidate */ } }
      }
      if (normalised) banner = h('div', { class: 'ar-banner', role: 'status' }, h('div', {}, 'Showing results for: ', h('strong', {}, word)), h('div', { class: 'row gap wrap' }, h('span', { class: 'muted small' }, 'Search for exactly '), h('button', { class: 'badge link', type: 'button', onclick: () => searchOne(normalised, i, normalised) }, normalised)));
      let res = looked; let arabicSrc = null;
      if (!res) {
        try { res = await lookupWord(word); }
        catch (err) {
          if (!(err instanceof NotFoundError) || !isArabic(t)) throw err;
          const alts = (banner && !pick) ? (await translateToEnglish(t)).words.filter((w) => w !== word).slice(0, 3) : [];
          for (const w of alts) { try { res = await lookupWord(w); word = w; break; } catch { /* next */ } }
          if (!res) { res = await entryFromTranslation(word, t); arabicSrc = true; }
        }
      }
      const { entry, enrich } = res;
      clearTimeout(t1); clearTimeout(t2);
      if (!found.includes(entry.term)) found.push(entry.term);
      const card = renderWordCard(entry, { enrich });
      if (banner) { const wrap = h('div', { class: 'ar-wrap' }, banner, card); slot.replaceWith(wrap); slots[i] = wrap; } else { slot.replaceWith(card); slots[i] = grid.children[i]; }
    } catch (e) {
      clearTimeout(t1); clearTimeout(t2); console.error('[search]', t, e); clear(slot);
      const kind = e instanceof OfflineError ? 'warn' : (e instanceof NotFoundError ? 'info' : 'error');
      slot.append(h('h3', {}, isArabic(t) ? h('span', { class: 'ar', dir: 'rtl', lang: 'ar' }, t) : t), notice(e.message || 'Something went wrong while searching.', kind));
      if (e instanceof NotFoundError) slot.append(h('p', { class: 'muted small' }, 'Check the spelling, or try the base form of the word.'));
      else slot.append(h('button', { class: 'btn primary', onclick: () => searchOne(t, i) }, [icon('retry'), 'Try again']));
      if (isArabic(t)) { const en = h('input', { class: 'input', type: 'text', placeholder: 'Type the English word', 'aria-label': 'English word', lang: 'en', dir: 'ltr', onkeydown: (ev) => { if (ev.key === 'Enter') go(); } }); const go = () => { const v = en.value.trim(); if (v) searchOne(v, i); };
        slot.append(h('div', { class: 'row gap', style: 'margin-top:.6rem' }, en, h('button', { class: 'btn', type: 'button', onclick: go }, [icon('search'), 'Search']))); }
    }
  }
  await Promise.all(terms.map((t, i) => searchOne(t, i)));
  if (found.length) { const recent = ((await kvGet('recent')) || []).filter((r) => !found.includes(r)); await kvSet('recent', [...found, ...recent].slice(0, 20)); }
}
