import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, EyeOff, Loader2, RefreshCw, Settings as SettingsIcon, X } from 'lucide-react';
import bundledDays from 'virtual:study-data';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Progress } from '@/components/ui/progress';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { cn } from '@/lib/utils';
import {
  clearCachedDriveDays,
  fetchDriveDays,
  isWebApp,
  loadCachedDriveDays,
  loadDriveConfig,
  loadLocalFlags,
  saveCachedDriveDays,
  saveDriveConfig,
  saveLocalFlags,
  syncRowFlag,
} from '@/lib/driveSync';
import { isMeaningCorrect, isWordCorrect, shuffle } from '@/lib/grade';
import type { DayData, DriveConfig, QuizMode, View, WordItem } from './types';

const SETTINGS_KEY = 'eng-study-quiz-v1';

interface Settings {
  view: View;
  day: number;
  mode: QuizMode;
  hideWord: boolean;
  hideMeaning: boolean;
}

function loadSettings(initialDays: DayData[]): Settings {
  const fallback: Settings = {
    view: 'study',
    day: initialDays[0]?.day ?? 1,
    mode: 'word',
    hideWord: false,
    hideMeaning: false,
  };
  try {
    const saved = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? '{}') as Partial<Settings>;
    return {
      view: saved.view === 'test' ? 'test' : 'study',
      day: initialDays.some((d) => d.day === saved.day) ? saved.day! : fallback.day,
      mode: saved.mode === 'meaning' ? 'meaning' : 'word',
      hideWord: saved.hideWord === true,
      hideMeaning: saved.hideMeaning === true,
    };
  } catch {
    return fallback;
  }
}

interface Result {
  correct: boolean;
  given: string;
}

function updateWordInDays(
  days: DayData[],
  wordId: string,
  updater: (w: WordItem) => WordItem,
): DayData[] {
  return days.map((d) => ({
    ...d,
    words: d.words.map((w) => (w.id === wordId ? updater(w) : w)),
  }));
}

export default function App() {
  const [driveConfig, setDriveConfig] = useState<DriveConfig>(loadDriveConfig);
  const [driveDays, setDriveDays] = useState<DayData[] | null>(() =>
    loadDriveConfig().scriptUrl ? loadCachedDriveDays() : null,
  );
  const [localFlags, setLocalFlags] = useState<Set<string>>(loadLocalFlags);
  const [pendingFlags, setPendingFlags] = useState<Set<string>>(() => new Set());
  const [syncing, setSyncing] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [urlDraft, setUrlDraft] = useState(driveConfig.scriptUrl);
  const [tokenDraft, setTokenDraft] = useState(driveConfig.token);

  const isDriveConnected = driveConfig.scriptUrl.length > 0;

  const days = useMemo<DayData[]>(() => {
    if (isDriveConnected && driveDays) return driveDays;
    return bundledDays.map((d) => ({
      ...d,
      words: d.words.map((w) => ({ ...w, flagged: localFlags.has(w.id) })),
    }));
  }, [isDriveConnected, driveDays, localFlags]);

  const [settings, setSettings] = useState<Settings>(() => loadSettings(days));

  const dayWords = useMemo(
    () => days.find((d) => d.day === settings.day)?.words ?? [],
    [days, settings.day],
  );
  const wordById = useMemo(() => new Map(dayWords.map((w) => [w.id, w])), [dayWords]);

  const [queue, setQueue] = useState<WordItem[]>(() => shuffle(dayWords));
  const [index, setIndex] = useState(0);
  const [answer, setAnswer] = useState('');
  const [result, setResult] = useState<Result | null>(null);
  const [wrong, setWrong] = useState<WordItem[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  }, [settings]);

  const start = useCallback((items: WordItem[]) => {
    setQueue(shuffle(items));
    setIndex(0);
    setAnswer('');
    setResult(null);
    setWrong([]);
    requestAnimationFrame(() => inputRef.current?.focus());
  }, []);

  const refreshFromDrive = useCallback(
    async (config: DriveConfig) => {
      if (!config.scriptUrl) return false;
      setSyncing(true);
      setSyncError(null);
      try {
        const fetched = await fetchDriveDays(config);
        setDriveDays(fetched);
        saveCachedDriveDays(fetched);
        return true;
      } catch (err) {
        setSyncError((err as Error).message);
        return false;
      } finally {
        setSyncing(false);
      }
    },
    [],
  );

  // Sync fresh words & yellow flags from Google Drive on startup
  useEffect(() => {
    if (driveConfig.scriptUrl) {
      void refreshFromDrive(driveConfig);
    }
    // Only run on initial mount; explicit saves/refresh buttons trigger subsequent fetches.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keep selected day valid when Drive days arrive or change
  useEffect(() => {
    if (days.length === 0) return;
    if (!days.some((d) => d.day === settings.day)) {
      const nextDay = days[0].day;
      setSettings((prev) => ({ ...prev, day: nextDay }));
      start(days[0].words);
    } else if (queue.length === 0 && dayWords.length > 0) {
      start(dayWords);
    }
  }, [days, dayWords, queue.length, settings.day, start]);

  const change = (next: Partial<Settings>) => {
    const merged = { ...settings, ...next };
    setSettings(merged);
    // Switching between 암기 and 시험 keeps the test where it was
    if (merged.day !== settings.day || merged.mode !== settings.mode) {
      start(days.find((d) => d.day === merged.day)?.words ?? []);
    }
  };

  const toggleFlag = async (target: WordItem) => {
    const latest = wordById.get(target.id) ?? target;
    const nextFlagged = !latest.flagged;

    if (!isDriveConnected || !driveDays || !latest.sheet) {
      setLocalFlags((prev) => {
        const next = new Set(prev);
        if (nextFlagged) next.add(latest.id);
        else next.delete(latest.id);
        saveLocalFlags(next);
        return next;
      });
      return;
    }

    if (pendingFlags.has(latest.id)) return;
    setSyncError(null);
    setPendingFlags((prev) => new Set(prev).add(latest.id));

    // Optimistic update
    setDriveDays((prev) => {
      if (!prev) return prev;
      const updated = updateWordInDays(prev, latest.id, (w) => ({ ...w, flagged: nextFlagged }));
      saveCachedDriveDays(updated);
      return updated;
    });

    try {
      const synced = await syncRowFlag(driveConfig, latest, nextFlagged);
      setDriveDays((prev) => {
        if (!prev) return prev;
        const updated = updateWordInDays(prev, latest.id, (w) => ({
          ...w,
          flagged: synced.flagged,
          sheet: w.sheet ? { ...w.sheet, row: synced.row } : w.sheet,
        }));
        saveCachedDriveDays(updated);
        return updated;
      });
    } catch (err) {
      // Revert optimistic update on failure
      setDriveDays((prev) => {
        if (!prev) return prev;
        const reverted = updateWordInDays(prev, latest.id, (w) => ({
          ...w,
          flagged: !nextFlagged,
        }));
        saveCachedDriveDays(reverted);
        return reverted;
      });
      setSyncError((err as Error).message);
    } finally {
      setPendingFlags((prev) => {
        const next = new Set(prev);
        next.delete(latest.id);
        return next;
      });
    }
  };

  const handleSaveDriveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned: DriveConfig = {
      scriptUrl: isWebApp ? driveConfig.scriptUrl : urlDraft.trim(),
      token: tokenDraft.trim(),
    };
    if (!cleaned.scriptUrl) {
      handleDisconnectDrive();
      return;
    }
    if (!isWebApp && !/^https:\/\/script\.google\.com\//i.test(cleaned.scriptUrl)) {
      setSyncError('Google Apps Script 웹 앱 URL(https://script.google.com/...)을 입력하세요.');
      return;
    }
    saveDriveConfig(cleaned);
    setDriveConfig(cleaned);
    const ok = await refreshFromDrive(cleaned);
    if (ok) setSettingsOpen(false);
  };

  const handleDisconnectDrive = () => {
    const empty: DriveConfig = { scriptUrl: '', token: '' };
    saveDriveConfig(empty);
    clearCachedDriveDays();
    setDriveConfig(empty);
    setDriveDays(null);
    setUrlDraft('');
    setTokenDraft('');
    setSyncError(null);
    setSettingsOpen(false);
  };

  const rawItem = queue[index];
  const item = rawItem ? (wordById.get(rawItem.id) ?? rawItem) : undefined;
  const finished = queue.length > 0 && index >= queue.length;
  const correctCount = Math.min(index, queue.length) + (result ? 1 : 0) - wrong.length;

  const submit = (given: string) => {
    if (!item || result) return;
    const correct =
      given.trim().length > 0 &&
      (settings.mode === 'word'
        ? isMeaningCorrect(given, item, dayWords)
        : isWordCorrect(given, item, dayWords));
    setResult({ correct, given });
    if (!correct) setWrong((w) => [...w, item]);
  };

  const next = () => {
    setIndex((i) => i + 1);
    setAnswer('');
    setResult(null);
    requestAnimationFrame(() => inputRef.current?.focus());
  };

  const markCorrect = () => {
    if (!item) return;
    setWrong((w) => w.filter((x) => x.id !== item.id));
    next();
  };

  const shown = Math.min(index + (finished ? 0 : 1), queue.length);

  return (
    <main
      className={cn(
        'flex min-h-screen flex-col gap-3 p-3 text-sm',
        // Web app: same panel look, centered with a readable width on wide screens
        isWebApp && 'mx-auto w-full max-w-xl sm:px-4 sm:py-6',
      )}
    >
      <div className="flex items-center gap-1.5">
        <Tabs
          className="flex-1"
          value={settings.view}
          onValueChange={(v) => change({ view: v as View })}
        >
          <TabsList className="w-full">
            <TabsTrigger value="study">암기</TabsTrigger>
            <TabsTrigger value="test">시험</TabsTrigger>
          </TabsList>
        </Tabs>

        {isDriveConnected && (
          <Button
            type="button"
            size="icon-sm"
            variant="outline"
            aria-label="Google Drive 새로고침"
            title="Google Drive 새로고침"
            disabled={syncing}
            onClick={() => void refreshFromDrive(driveConfig)}
          >
            <RefreshCw className={cn('size-3.5', syncing && 'animate-spin')} />
          </Button>
        )}

        <Button
          type="button"
          size="icon-sm"
          variant={settingsOpen ? 'secondary' : 'outline'}
          aria-label={isWebApp ? 'API 토큰 설정' : 'Google Drive 연동 설정'}
          title={isWebApp ? 'API 토큰 설정' : 'Google Drive 연동 설정'}
          onClick={() => {
            setUrlDraft(driveConfig.scriptUrl);
            setTokenDraft(driveConfig.token);
            setSettingsOpen((o) => !o);
          }}
          className="relative"
        >
          <SettingsIcon className="size-3.5" />
          {isDriveConnected && (
            <span
              aria-hidden="true"
              className="absolute top-1 right-1 size-1.5 rounded-full bg-success"
            />
          )}
        </Button>
      </div>

      {settingsOpen && (
        <Card className="gap-3 py-3">
          <CardHeader className="px-3.5">
            <CardTitle className="text-sm">
              {isWebApp ? 'API 토큰' : 'Google Drive 연동 (Apps Script)'}
            </CardTitle>
            <CardDescription className="text-xs">
              {isWebApp
                ? 'Code.gs에 API_TOKEN을 설정했다면 같은 값을 입력하세요.'
                : '부족한 단어를 체크하면 연결된 Google 스프레드시트 행에 노란색 배경이 반영됩니다.'}
            </CardDescription>
          </CardHeader>
          <form onSubmit={(e) => void handleSaveDriveConfig(e)}>
            <CardContent className="flex flex-col gap-2 px-3.5">
              {!isWebApp && (
                <Input
                  value={urlDraft}
                  onChange={(e) => setUrlDraft(e.target.value)}
                  placeholder="https://script.google.com/macros/s/.../exec"
                  aria-label="Apps Script 웹 앱 URL"
                  className="h-8 text-xs"
                />
              )}
              <Input
                value={tokenDraft}
                onChange={(e) => setTokenDraft(e.target.value)}
                placeholder="API 토큰 (선택사항)"
                aria-label="API 토큰"
                className="h-8 text-xs"
              />
            </CardContent>
            <CardFooter className="mt-3 gap-1.5 px-3.5">
              <Button type="submit" size="sm" disabled={syncing}>
                {syncing ? '동기화 중...' : '저장 및 동기화'}
              </Button>
              {isDriveConnected && !isWebApp && (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="text-destructive hover:text-destructive"
                  onClick={handleDisconnectDrive}
                >
                  연결 해제
                </Button>
              )}
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="ml-auto"
                onClick={() => setSettingsOpen(false)}
              >
                닫기
              </Button>
            </CardFooter>
          </form>
        </Card>
      )}

      {syncError && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs text-destructive"
        >
          <p className="flex-1 break-keep">{syncError}</p>
          <button
            type="button"
            aria-label="오류 닫기"
            onClick={() => setSyncError(null)}
            className="shrink-0 rounded p-0.5 hover:bg-destructive/10"
          >
            <X className="size-3.5" />
          </button>
        </div>
      )}

      {days.length === 0 ? (
        <Card className="gap-2 py-4">
          <CardHeader className="px-4">
            <CardTitle>{syncing ? '단어 불러오는 중...' : '단어 파일이 없어요'}</CardTitle>
            <CardDescription>
              {isDriveConnected ? (
                'Google 스프레드시트에 Day 시트(또는 폴더 내 Day 파일)가 있는지 확인 후 새로고침하세요.'
              ) : (
                <>
                  오른쪽 위 설정 버튼에서 <strong>Apps Script URL</strong>을 연결하거나,{' '}
                  <code>data/</code> 폴더에 엑셀 파일을 넣고 <code>npm run build</code> 하세요.
                </>
              )}
            </CardDescription>
          </CardHeader>
        </Card>
      ) : (
        <>
          <header className="flex items-center gap-2">
            <Select value={String(settings.day)} onValueChange={(v) => change({ day: Number(v) })}>
              <SelectTrigger size="sm" className="w-36" aria-label="Day">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {days.map((d) => (
                  <SelectItem key={d.day} value={String(d.day)}>
                    Day {d.day}
                    <span className="text-muted-foreground">{d.words.length}개</span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {settings.view === 'study' ? (
              <div className="ml-auto flex items-center gap-1.5" role="group" aria-label="가리기">
                <span className="flex items-center gap-1 text-xs text-muted-foreground">
                  <EyeOff className="size-3.5" />
                  <span className="hidden min-[340px]:inline">가리기</span>
                </span>
                <div className="inline-flex h-8 items-center gap-0.5 rounded-lg bg-muted p-[3px] text-muted-foreground">
                  <button
                    type="button"
                    aria-pressed={settings.hideWord}
                    onClick={() => change({ hideWord: !settings.hideWord })}
                    className={cn(
                      'inline-flex h-full items-center rounded-md px-2.5 text-xs font-medium transition-all',
                      settings.hideWord
                        ? 'bg-background text-foreground shadow-sm'
                        : 'text-foreground/60 hover:text-foreground',
                    )}
                  >
                    영어
                  </button>
                  <button
                    type="button"
                    aria-pressed={settings.hideMeaning}
                    onClick={() => change({ hideMeaning: !settings.hideMeaning })}
                    className={cn(
                      'inline-flex h-full items-center rounded-md px-2.5 text-xs font-medium transition-all',
                      settings.hideMeaning
                        ? 'bg-background text-foreground shadow-sm'
                        : 'text-foreground/60 hover:text-foreground',
                    )}
                  >
                    뜻
                  </button>
                </div>
              </div>
            ) : (
              <Tabs
                className="ml-auto"
                value={settings.mode}
                onValueChange={(v) => change({ mode: v as QuizMode })}
              >
                <TabsList className="h-8">
                  <TabsTrigger value="word" className="px-3">
                    단어
                  </TabsTrigger>
                  <TabsTrigger value="meaning" className="px-3">
                    뜻
                  </TabsTrigger>
                </TabsList>
              </Tabs>
            )}
          </header>

          {settings.view === 'study' ? (
            <WordList
              day={settings.day}
              words={dayWords}
              hideWord={settings.hideWord}
              hideMeaning={settings.hideMeaning}
              pendingFlags={pendingFlags}
              onToggleFlag={(w) => void toggleFlag(w)}
            />
          ) : (
            <>
              <div className="flex items-center gap-2">
                <Progress
                  value={queue.length ? (Math.min(index, queue.length) / queue.length) * 100 : 0}
                  className="h-1.5 flex-1"
                />
                <span className="text-xs text-muted-foreground tabular-nums">
                  {shown}/{queue.length}
                </span>
                <Badge variant="secondary" className="tabular-nums text-success">
                  {correctCount}
                </Badge>
                <Badge variant="secondary" className="tabular-nums text-destructive">
                  {wrong.length}
                </Badge>
              </div>

              {finished ? (
                <Card className="gap-3 py-4">
                  <CardHeader className="px-4 text-center">
                    <CardTitle className="text-lg">
                      {queue.length - wrong.length} / {queue.length}
                    </CardTitle>
                    <CardDescription>
                      {wrong.length ? `${wrong.length}개 틀렸어요` : '전부 맞았어요'}
                    </CardDescription>
                  </CardHeader>
                  {wrong.length > 0 && (
                    <CardContent className="px-4">
                      <ul className="divide-y rounded-md border text-xs">
                        {wrong.map((raw) => {
                          const w = wordById.get(raw.id) ?? raw;
                          return (
                            <li
                              key={w.id}
                              className={cn(
                                'flex items-center gap-2 px-3 py-2 transition-colors',
                                w.flagged && 'bg-amber-100/70 dark:bg-amber-400/15',
                              )}
                            >
                              <div className="min-w-0 flex-1">
                                <span className="font-medium">{w.word}</span>
                                <span className="ml-2 text-muted-foreground">{w.meaning}</span>
                              </div>
                              <FlagButton
                                flagged={!!w.flagged}
                                pending={pendingFlags.has(w.id)}
                                label={`${w.word} 부족한 단어 체크`}
                                onClick={() => void toggleFlag(w)}
                              />
                            </li>
                          );
                        })}
                      </ul>
                    </CardContent>
                  )}
                  <CardFooter className="justify-center gap-2 px-4">
                    {wrong.length > 0 && (
                      <Button size="sm" onClick={() => start(wrong)}>
                        틀린 것만 다시
                      </Button>
                    )}
                    <Button size="sm" variant="outline" onClick={() => start(dayWords)}>
                      처음부터
                    </Button>
                  </CardFooter>
                </Card>
              ) : item ? (
                <Card className="gap-3 py-4">
                  <CardContent className="flex flex-col gap-3 px-4">
                    <div className="flex min-h-24 items-center justify-center text-center text-xl font-semibold tracking-tight break-keep">
                      {settings.mode === 'word' ? item.word : item.meaning}
                    </div>
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (result) next();
                        else if (answer.trim()) submit(answer);
                      }}
                    >
                      <Input
                        ref={inputRef}
                        autoFocus
                        value={answer}
                        readOnly={!!result}
                        onChange={(e) => setAnswer(e.target.value)}
                        placeholder={settings.mode === 'word' ? '뜻 입력' : '단어 입력'}
                        lang={settings.mode === 'word' ? 'ko' : 'en'}
                        autoComplete="off"
                        spellCheck={false}
                        aria-invalid={result ? !result.correct : undefined}
                      />
                    </form>

                    {result && (
                      <div
                        className={cn(
                          'rounded-md border px-3 py-2 text-xs',
                          result.correct
                            ? 'border-success/30 bg-success/5'
                            : 'border-destructive/30 bg-destructive/5',
                        )}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <p
                            className={cn(
                              'font-medium',
                              result.correct ? 'text-success' : 'text-destructive',
                            )}
                          >
                            {result.correct ? '정답' : result.given ? '오답' : '모름'}
                          </p>
                          <FlagButton
                            flagged={!!item.flagged}
                            pending={pendingFlags.has(item.id)}
                            label={`${item.word} 부족한 단어 체크`}
                            onClick={() => void toggleFlag(item)}
                          />
                        </div>
                        <p className="mt-1">
                          <span className="font-medium">{item.word}</span>
                          <span className="text-muted-foreground"> · {item.meaning}</span>
                        </p>
                        {item.note && <p className="mt-1 text-muted-foreground">{item.note}</p>}
                      </div>
                    )}
                  </CardContent>
                  <CardFooter className="gap-2 px-4">
                    {result ? (
                      <>
                        {!result.correct && result.given && (
                          <Button size="sm" variant="ghost" onClick={markCorrect}>
                            맞은 걸로
                          </Button>
                        )}
                        <Button size="sm" className="ml-auto" onClick={next}>
                          다음
                          <kbd className="text-[10px] opacity-60">Enter</kbd>
                        </Button>
                      </>
                    ) : (
                      <>
                        <Button size="sm" variant="outline" onClick={() => submit('')}>
                          모름
                        </Button>
                        <Button
                          size="sm"
                          className="ml-auto"
                          disabled={!answer.trim()}
                          onClick={() => submit(answer)}
                        >
                          확인
                          <kbd className="text-[10px] opacity-60">Enter</kbd>
                        </Button>
                      </>
                    )}
                  </CardFooter>
                </Card>
              ) : (
                <p className="text-muted-foreground">이 Day에는 단어가 없어요.</p>
              )}
            </>
          )}
        </>
      )}
    </main>
  );
}

function FlagButton({
  flagged,
  pending,
  label,
  onClick,
}: {
  flagged: boolean;
  pending: boolean;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={flagged}
      aria-label={label}
      title={flagged ? '노란색 체크 해제' : '부족한 단어 체크 (시트 노란색)'}
      disabled={pending}
      onClick={onClick}
      className={cn(
        'inline-flex size-5 shrink-0 items-center justify-center rounded border transition-colors',
        flagged
          ? 'border-amber-400 bg-amber-300 text-amber-950 hover:bg-amber-300/90 dark:border-amber-400/80 dark:bg-amber-400/80 dark:text-amber-950'
          : 'border-input bg-background text-transparent hover:border-amber-400 hover:bg-amber-50 dark:hover:bg-amber-500/10',
        pending && 'opacity-70',
      )}
    >
      {pending ? (
        <Loader2 className="size-3 animate-spin text-amber-700 dark:text-amber-200" />
      ) : (
        <Check className={cn('size-3.5 stroke-[2.5]', !flagged && 'opacity-0')} />
      )}
    </button>
  );
}

function WordList({
  day,
  words,
  hideWord,
  hideMeaning,
  pendingFlags,
  onToggleFlag,
}: {
  day: number;
  words: WordItem[];
  hideWord: boolean;
  hideMeaning: boolean;
  pendingFlags: Set<string>;
  onToggleFlag: (word: WordItem) => void;
}) {
  const [revealedWords, setRevealedWords] = useState<Set<string>>(() => new Set());
  const [revealedMeanings, setRevealedMeanings] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    setRevealedWords(new Set());
  }, [day, hideWord]);

  useEffect(() => {
    setRevealedMeanings(new Set());
  }, [day, hideMeaning]);

  if (words.length === 0) {
    return <p className="text-muted-foreground">이 Day에는 단어가 없어요.</p>;
  }

  const toggle = (setter: React.Dispatch<React.SetStateAction<Set<string>>>, id: string) => {
    setter((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <Card className="gap-0 overflow-hidden py-0">
      <ol className="divide-y">
        {words.map((w, i) => {
          const wordHidden = hideWord && !revealedWords.has(w.id);
          const meaningHidden = hideMeaning && !revealedMeanings.has(w.id);
          const noteHidden = wordHidden || meaningHidden;

          return (
            <li
              key={w.id}
              className={cn(
                'flex items-start gap-3 px-4 py-2.5 transition-colors',
                w.flagged && 'bg-amber-100/70 dark:bg-amber-400/15',
              )}
            >
              <span className="w-6 shrink-0 pt-0.5 text-right text-xs text-muted-foreground tabular-nums">
                {i + 1}
              </span>
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                {hideWord ? (
                  <button
                    type="button"
                    aria-label={wordHidden ? `${i + 1}번 영어 보기` : `${i + 1}번 영어 가리기`}
                    onClick={() => toggle(setRevealedWords, w.id)}
                    className={cn(
                      'relative -mx-2 block w-[calc(100%+1rem)] rounded px-2 py-0.5 text-left font-medium transition-colors',
                      wordHidden
                        ? w.flagged
                          ? 'bg-amber-200/70 hover:bg-amber-200 dark:bg-amber-500/25'
                          : 'bg-muted hover:bg-muted/80'
                        : 'hover:bg-muted/40',
                    )}
                  >
                    <span className={wordHidden ? 'invisible select-none' : undefined}>
                      {w.word}
                    </span>
                    {wordHidden && (
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0 flex items-center px-2 text-xs font-normal text-muted-foreground/70"
                      >
                        영어
                      </span>
                    )}
                  </button>
                ) : (
                  <p className="font-medium">{w.word}</p>
                )}

                {hideMeaning ? (
                  <button
                    type="button"
                    aria-label={meaningHidden ? `${i + 1}번 뜻 보기` : `${i + 1}번 뜻 가리기`}
                    onClick={() => toggle(setRevealedMeanings, w.id)}
                    className={cn(
                      'relative -mx-2 block w-[calc(100%+1rem)] rounded px-2 py-0.5 text-left text-muted-foreground break-keep transition-colors',
                      meaningHidden
                        ? w.flagged
                          ? 'bg-amber-200/70 hover:bg-amber-200 dark:bg-amber-500/25'
                          : 'bg-muted hover:bg-muted/80'
                        : 'hover:bg-muted/40',
                    )}
                  >
                    <span className={meaningHidden ? 'invisible select-none' : undefined}>
                      {w.meaning}
                    </span>
                    {meaningHidden && (
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0 flex items-center px-2 text-xs font-normal text-muted-foreground/70"
                      >
                        뜻
                      </span>
                    )}
                  </button>
                ) : (
                  <p className="text-muted-foreground break-keep">{w.meaning}</p>
                )}

                {w.note && !noteHidden && (
                  <p className="text-xs text-muted-foreground/70">{w.note}</p>
                )}
              </div>
              <div className="pt-0.5">
                <FlagButton
                  flagged={!!w.flagged}
                  pending={pendingFlags.has(w.id)}
                  label={`${i + 1}번 ${w.word} 부족한 단어 체크`}
                  onClick={() => onToggleFlag(w)}
                />
              </div>
            </li>
          );
        })}
      </ol>
    </Card>
  );
}
