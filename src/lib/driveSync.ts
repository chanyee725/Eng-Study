import type { DayData, DriveConfig, WordItem } from '@/types';

const CONFIG_KEY = 'eng-study-drive-config-v1';
const CACHE_KEY = 'eng-study-drive-cache-v1';
const LOCAL_FLAGS_KEY = 'eng-study-local-flags-v1';

type ScriptRunner = {
  withSuccessHandler(fn: (value: unknown) => void): ScriptRunner;
  withFailureHandler(fn: (err: Error) => void): ScriptRunner;
} & Record<string, (...args: unknown[]) => void>;

declare const google: { script?: { run?: ScriptRunner } } | undefined;

/** True when the page is served by the Apps Script web app itself (HtmlService). */
export const isWebApp: boolean =
  typeof google !== 'undefined' && typeof google?.script?.run !== 'undefined';

/** Stand-in URL for the Apps Script web app the page is served from. */
export const WEB_APP_URL = 'apps-script:self';

/** Call a server function of the Apps Script project through google.script.run. */
function runServer<T>(fn: string, ...args: unknown[]): Promise<T> {
  return new Promise((resolve, reject) => {
    const runner = google!.script!.run!
      .withSuccessHandler((value) => resolve(value as T))
      .withFailureHandler((err) => reject(err instanceof Error ? err : new Error(String(err))));
    runner[fn](...args);
  });
}

export function loadDriveConfig(): DriveConfig {
  try {
    const raw = JSON.parse(localStorage.getItem(CONFIG_KEY) ?? '{}') as Partial<DriveConfig>;
    return {
      // Served by the Apps Script web app: always connected to that script.
      scriptUrl: isWebApp
        ? WEB_APP_URL
        : typeof raw.scriptUrl === 'string'
          ? raw.scriptUrl.trim()
          : '',
      token: typeof raw.token === 'string' ? raw.token.trim() : '',
    };
  } catch {
    return { scriptUrl: isWebApp ? WEB_APP_URL : '', token: '' };
  }
}

export function saveDriveConfig(config: DriveConfig): void {
  const cleaned: DriveConfig = {
    scriptUrl: config.scriptUrl.trim(),
    token: config.token.trim(),
  };
  localStorage.setItem(CONFIG_KEY, JSON.stringify(cleaned));
}

export function loadCachedDriveDays(): DayData[] | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as DayData[]) : null;
  } catch {
    return null;
  }
}

export function saveCachedDriveDays(days: DayData[]): void {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(days));
  } catch {
    // ignore storage quota errors
  }
}

export function clearCachedDriveDays(): void {
  localStorage.removeItem(CACHE_KEY);
}

export function loadLocalFlags(): Set<string> {
  try {
    const raw = JSON.parse(localStorage.getItem(LOCAL_FLAGS_KEY) ?? '[]') as unknown;
    return new Set(Array.isArray(raw) ? raw.filter((x): x is string => typeof x === 'string') : []);
  } catch {
    return new Set();
  }
}

export function saveLocalFlags(flags: Set<string>): void {
  localStorage.setItem(LOCAL_FLAGS_KEY, JSON.stringify([...flags]));
}

async function parseScriptJson<T>(res: Response): Promise<T> {
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`서버 응답 오류 (${res.status})`);
  }
  try {
    return JSON.parse(text) as T;
  } catch {
    if (text.includes('accounts.google.com') || text.includes('<!DOCTYPE html>')) {
      throw new Error(
        'Apps Script 접근 권한 오류입니다. 배포 시 "액세스 권한이 있는 사용자"를 "모든 사용자"로 설정했는지 확인하세요.',
      );
    }
    throw new Error('Apps Script 응답을 읽지 못했습니다. 웹 앱 URL(.../exec)을 확인하세요.');
  }
}

export async function fetchDriveDays(config: DriveConfig): Promise<DayData[]> {
  let data: { ok: boolean; days?: DayData[]; error?: string };
  if (isWebApp) {
    data = await runServer('apiGetDays', config.token);
  } else {
    const url = new URL(config.scriptUrl);
    // api=1 asks for JSON; without it the web app serves this page as HTML.
    url.searchParams.set('api', '1');
    if (config.token) url.searchParams.set('token', config.token);
    const res = await fetch(url.toString(), { method: 'GET', redirect: 'follow' });
    data = await parseScriptJson(res);
  }
  if (!data.ok || !Array.isArray(data.days)) {
    throw new Error(data.error || 'Google Drive 단어를 불러오지 못했습니다.');
  }
  return data.days;
}

export async function syncRowFlag(
  config: DriveConfig,
  item: WordItem,
  flagged: boolean,
): Promise<{ row: number; flagged: boolean }> {
  if (!item.sheet) {
    throw new Error('시트 위치 정보가 없는 단어입니다. 새로고침 후 다시 시도하세요.');
  }

  const body = {
    action: 'setFlag',
    token: config.token,
    fileId: item.sheet.fileId ?? '',
    sheetName: item.sheet.sheetName,
    row: item.sheet.row,
    word: item.word,
    flagged,
  };

  let data: { ok: boolean; row?: number; flagged?: boolean; error?: string };
  if (isWebApp) {
    data = await runServer('apiSetFlag', body);
  } else {
    // Use text/plain so browsers skip CORS preflight (Apps Script doesn't handle OPTIONS).
    const res = await fetch(config.scriptUrl, {
      method: 'POST',
      redirect: 'follow',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(body),
    });
    data = await parseScriptJson(res);
  }
  if (!data.ok) {
    throw new Error(data.error || 'Google Sheets 배경색 반영에 실패했습니다.');
  }
  return { row: data.row ?? item.sheet.row, flagged: data.flagged ?? flagged };
}
