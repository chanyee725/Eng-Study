import type { PlaybackSpeed, StudyProgress } from './types';

const STORAGE_KEY = 'eng-study-progress-v1';

const DEFAULT_PROGRESS: StudyProgress = {
  studiedIds: [],
  wrongIds: [],
  speed: 1,
};

export function loadProgress(): StudyProgress {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PROGRESS };
    const parsed = JSON.parse(raw) as Partial<StudyProgress>;
    const speed: PlaybackSpeed =
      parsed.speed === 0.75 || parsed.speed === 1 || parsed.speed === 1.25
        ? parsed.speed
        : 1;
    return {
      studiedIds: Array.isArray(parsed.studiedIds) ? parsed.studiedIds : [],
      wrongIds: Array.isArray(parsed.wrongIds) ? parsed.wrongIds : [],
      speed,
    };
  } catch {
    return { ...DEFAULT_PROGRESS };
  }
}

export function saveProgress(progress: StudyProgress): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
  } catch {
    // Ignore storage quota errors
  }
}
