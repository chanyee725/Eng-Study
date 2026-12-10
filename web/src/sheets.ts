import type { DayData, SheetConfig, WordItem } from './types';

const CONFIG_KEY = 'eng-study-web-sheet-config-v1';
const CACHE_KEY = 'eng-study-web-sheet-cache-v1';

const DEFAULT_CONFIG: SheetConfig = {
  scriptUrl: (import.meta.env.VITE_SCRIPT_URL ?? '').trim(),
  token: (import.meta.env.VITE_SCRIPT_TOKEN ?? '').trim(),
};

export function loadSheetConfig(): SheetConfig {
  try {
    const raw = JSON.parse(localStorage.getItem(CONFIG_KEY) ?? 'null') as Partial<SheetConfig> | null;
    if (!raw || typeof raw.scriptUrl !== 'string' || !raw.scriptUrl.trim()) return DEFAULT_CONFIG;
    return {
      scriptUrl: raw.scriptUrl.trim(),
      token: typeof raw.token === 'string' ? raw.token.trim() : '',
    };
  } catch {
    return DEFAULT_CONFIG;
  }
}

export function saveSheetConfig(config: SheetConfig): void {
  localStorage.setItem(
    CONFIG_KEY,
    JSON.stringify({ scriptUrl: config.scriptUrl.trim(), token: config.token.trim() }),
  );
}

export function loadCachedDays(): DayData[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(CACHE_KEY) ?? '[]') as unknown;
    return Array.isArray(parsed) ? (parsed as DayData[]) : [];
  } catch {
    return [];
  }
}

export function saveCachedDays(days: DayData[]): void {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(days));
  } catch {
    // ignore storage quota errors
  }
}

async function readJson<T>(res: Response): Promise<T> {
  const text = await res.text();
  if (!res.ok) throw new Error(`서버 응답 오류 (${res.status})`);
  try {
    return JSON.parse(text) as T;
  } catch {
    if (text.includes('accounts.google.com') || /<!doctype html>/i.test(text)) {
      throw new Error(
        'Apps Script 응답이 JSON이 아니에요. 최신 Code.gs로 다시 배포했는지, 액세스 권한이 "모든 사용자"인지 확인하세요.',
      );
    }
    throw new Error('Apps Script 응답을 읽지 못했어요. 웹 앱 URL(.../exec)을 확인하세요.');
  }
}

interface SheetWord {
  id: string;
  word: string;
  meaning: string;
  note?: string;
  flagged?: boolean;
  sheet?: WordItem['sheet'];
}

export async function fetchDays(config: SheetConfig): Promise<DayData[]> {
  const url = new URL(config.scriptUrl);
  url.searchParams.set('api', '1');
  if (config.token) url.searchParams.set('token', config.token);
  const res = await fetch(url.toString(), { method: 'GET', redirect: 'follow' });
  const data = await readJson<{ ok: boolean; days?: { day: number; words: SheetWord[] }[]; error?: string }>(res);
  if (!data.ok || !Array.isArray(data.days)) {
    throw new Error(data.error || 'Google 시트 단어를 불러오지 못했어요.');
  }
  return data.days.map((d) => ({
    day: d.day,
    words: d.words.map((w) => ({ ...w, day: d.day })),
  }));
}

/** Paint (or clear) the word's sheet row yellow. */
export async function syncFlag(
  config: SheetConfig,
  item: WordItem,
  flagged: boolean,
): Promise<{ row: number; flagged: boolean }> {
  if (!item.sheet) throw new Error('시트 위치 정보가 없는 단어예요. 새로고침 후 다시 시도하세요.');
  // text/plain skips the CORS preflight (Apps Script doesn't answer OPTIONS)
  const res = await fetch(config.scriptUrl, {
    method: 'POST',
    redirect: 'follow',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({
      action: 'setFlag',
      token: config.token,
      fileId: item.sheet.fileId ?? '',
      sheetName: item.sheet.sheetName,
      row: item.sheet.row,
      word: item.word,
      flagged,
    }),
  });
  const data = await readJson<{ ok: boolean; row?: number; flagged?: boolean; error?: string }>(res);
  if (!data.ok) throw new Error(data.error || 'Google 시트 노란색 반영에 실패했어요.');
  return { row: data.row ?? item.sheet.row, flagged: data.flagged ?? flagged };
}
