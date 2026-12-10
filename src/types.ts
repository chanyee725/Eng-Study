export interface SheetRowRef {
  fileId?: string;
  sheetName: string;
  /** 1-based row number in the Google Sheet */
  row: number;
}

export interface WordItem {
  id: string;
  word: string;
  meaning: string;
  /** Any other filled column of the row, e.g. a pronunciation memo */
  note?: string;
  /** Marked as weak/needs review (yellow background in Google Sheets) */
  flagged?: boolean;
  /** Location in Google Sheets when synced via Apps Script */
  sheet?: SheetRowRef;
}

export interface DayData {
  day: number;
  words: WordItem[];
}

export interface DriveConfig {
  scriptUrl: string;
  token: string;
}

/** word: show the word, type its meaning. meaning: show the meaning, type the word. */
export type QuizMode = 'word' | 'meaning';

/** study: the day's word list to memorize. test: the typed-answer quiz. */
export type View = 'study' | 'test';
