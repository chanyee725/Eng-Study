import type { WordItem } from '../types';

function normalizeWord(s: string): string {
  return s
    .toLowerCase()
    .replace(/[’‘`]/g, "'")
    .replace(/[.!?]+$/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Spaces, brackets and punctuation removed, so "공석,결원" matches "공석, 결원". */
function squash(s: string): string {
  return s.replace(/[\s()[\]{}~.,;:/·'"-]/g, '').toLowerCase();
}

/**
 * Accepted meanings: the whole text, and each comma/semicolon/slash part,
 * each with and without the bracketed notes ("( 요구 ) 만족시키다" → "만족시키다").
 */
export function meaningParts(meaning: string): string[] {
  const noBrackets = meaning.replace(/\([^)]*\)/g, ' ');
  const parts = new Set<string>();
  for (const text of [meaning, noBrackets]) {
    parts.add(squash(text));
    for (const part of text.split(/[,;/]/)) parts.add(squash(part));
  }
  parts.delete('');
  return [...parts];
}

/**
 * Word shown, meaning typed: any listed meaning counts, also from another row
 * of the same word (a word can appear twice in a day with different meanings).
 */
export function isMeaningCorrect(answer: string, item: WordItem, dayWords: WordItem[]): boolean {
  const a = squash(answer);
  if (!a) return false;
  const word = normalizeWord(item.word);
  return dayWords.some(
    (w) => (w.id === item.id || normalizeWord(w.word) === word) && meaningParts(w.meaning).includes(a),
  );
}

/**
 * Meaning shown, word typed. Several words of a day can share one meaning
 * (satisfy / fulfill), so any word with the same meaning counts.
 */
export function isWordCorrect(answer: string, item: WordItem, dayWords: WordItem[]): boolean {
  const a = normalizeWord(answer);
  if (!a) return false;
  const sameMeaning = squash(item.meaning);
  return dayWords.some(
    (w) => (w.id === item.id || squash(w.meaning) === sameMeaning) && normalizeWord(w.word) === a,
  );
}

export function shuffle<T>(items: T[]): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}
