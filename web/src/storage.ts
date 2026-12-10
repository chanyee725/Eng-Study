import type { HideTarget, PlaybackSpeed, StudyProgress } from './types';

const STORAGE_KEY = 'eng-study-web-progress-v2';

const DEFAULT_PROGRESS: StudyProgress = {
  studiedIds: [],
  wrongByDay: {},
  wrongCorrectStreak: {},
  speed: 1,
  hide: 'none',
  learnedDays: [],
};

// Older saves only had a boolean hideMeaning flag
function sanitizeHide(parsed: Record<string, unknown>): HideTarget {
  const hide = parsed.hide;
  if (hide === 'none' || hide === 'meaning' || hide === 'word') return hide;
  return parsed.hideMeaning === true ? 'meaning' : 'none';
}

function sanitizeWrongByDay(raw: unknown): Record<string, string[]> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const result: Record<string, string[]> = {};
  for (const [dayKey, ids] of Object.entries(raw as Record<string, unknown>)) {
    if (Array.isArray(ids)) {
      const validIds = ids.filter((id): id is string => typeof id === 'string');
      if (validIds.length > 0) {
        result[dayKey] = Array.from(new Set(validIds));
      }
    }
  }
  return result;
}

function sanitizeStreak(raw: unknown): Record<string, number> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const result: Record<string, number> = {};
  for (const [id, count] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof count === 'number' && Number.isFinite(count) && count > 0) {
      result[id] = Math.floor(count);
    }
  }
  return result;
}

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
      wrongByDay: sanitizeWrongByDay(parsed.wrongByDay),
      wrongCorrectStreak: sanitizeStreak(parsed.wrongCorrectStreak),
      speed,
      hide: sanitizeHide(parsed as Record<string, unknown>),
      learnedDays: Array.isArray(parsed.learnedDays)
        ? Array.from(
            new Set(parsed.learnedDays.filter((d): d is number => Number.isInteger(d))),
          )
        : [],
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
