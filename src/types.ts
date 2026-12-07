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
  /** Word IDs in the wrong-word review list */
  wrongIds: string[];
  /** Preferred audio playback speed */
  speed: PlaybackSpeed;
}
