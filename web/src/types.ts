export interface SheetRowRef {
  fileId?: string;
  sheetName: string;
  /** 1-based row number in the Google Sheet */
  row: number;
}

export interface WordItem {
  id: string;
  day: number;
  word: string;
  meaning: string;
  /** Any other filled column of the sheet row, e.g. a pronunciation memo */
  note?: string;
  example?: string;
  example_ko?: string;
  audioUrl?: string;
  /** Yellow row in Google Sheets: a weak word (오답) */
  flagged?: boolean;
  sheet?: SheetRowRef;
}

export interface DayData {
  day: number;
  words: WordItem[];
}

export interface SheetConfig {
  scriptUrl: string;
  token: string;
}

export type PlaybackSpeed = 0.75 | 1 | 1.25;

/** Which side of the study card stays covered until tapped */
export type HideTarget = 'none' | 'meaning' | 'word';

export interface StudyProgress {
  /** Word IDs marked as studied/known */
  studiedIds: string[];
  /** Unknown (wrong) word IDs stored per day (keyed by day number string) */
  wrongByDay: Record<string, string[]>;
  /** Consecutive correct answer count per word ID in wrong-answer quiz */
  wrongCorrectStreak: Record<string, number>;
  /** Preferred audio playback speed */
  speed: PlaybackSpeed;
  /** Side of the study card covered until revealed (default 'none') */
  hide: HideTarget;
  /** Days whose first learning pass (just next, no known/unknown) is finished */
  learnedDays: number[];
}

/** learn: flip through to memorize; check: mark each word known or unknown */
export type StudyMode = 'learn' | 'check';
