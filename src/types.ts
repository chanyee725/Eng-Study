export interface WordItem {
  id: string;
  day: number;
  word: string;
  meaning: string;
  example: string;
  example_ko?: string;
  audioUrl?: string;
}

export interface DayData {
  day: number;
  words: WordItem[];
  dayAudioUrl?: string;
}

export interface StudyManifest {
  days: DayData[];
  totalWords: number;
  sourceInfo: string;
}

export type PlaybackSpeed = 0.75 | 1 | 1.25;

export interface StudyProgress {
  /** Word IDs marked as studied/known */
  studiedIds: string[];
  /** Unknown (wrong) word IDs stored per day (keyed by day number string) */
  wrongByDay: Record<string, string[]>;
  /** Consecutive correct answer count per word ID in wrong-answer quiz */
  wrongCorrectStreak: Record<string, number>;
  /** Preferred audio playback speed */
  speed: PlaybackSpeed;
  /** Hide meaning until tap in study flashcard mode (default false) */
  hideMeaning: boolean;
  /** Days whose first learning pass (just next, no known/unknown) is finished */
  learnedDays: number[];
}

/** learn: flip through to memorize; check: mark each word known or unknown */
export type StudyMode = 'learn' | 'check';
