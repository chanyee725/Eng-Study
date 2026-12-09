export interface WordItem {
  id: string;
  word: string;
  meaning: string;
  /** Any other filled column of the row, e.g. a pronunciation memo */
  note?: string;
}

export interface DayData {
  day: number;
  words: WordItem[];
}

/** word: show the word, type its meaning. meaning: show the meaning, type the word. */
export type QuizMode = 'word' | 'meaning';

/** study: the day's word list to memorize. test: the typed-answer quiz. */
export type View = 'study' | 'test';
