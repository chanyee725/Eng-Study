import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Headphones, Loader2, RefreshCw, Settings, X } from 'lucide-react';
import { Navigate, Route, Routes, useNavigate, useParams, useSearchParams } from 'react-router';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { DayList } from './components/DayList';
import { ListenPanel } from './components/ListenPanel';
import { Logo } from './components/Logo';
import { isPasscodeUnlocked, PasscodeGate } from './components/PasscodeGate';
import { QuizView } from './components/QuizView';
import { StudyView } from './components/StudyView';
import { ThemeToggle } from './components/ThemeToggle';
import {
  fetchDays,
  loadCachedDays,
  loadSheetConfig,
  saveCachedDays,
  saveSheetConfig,
  syncFlag,
} from './sheets';
import { loadProgress, saveProgress } from './storage';
import type {
  DayData,
  HideTarget,
  PlaybackSpeed,
  SheetConfig,
  StudyMode,
  StudyProgress,
  WordItem,
} from './types';

const dayLabel = (day: number) => `Day ${String(day).padStart(2, '0')}`;
const noop = () => {};

/** 오답 노트 = yellow rows in the sheet, grouped by day */
function flaggedByDay(days: DayData[]): Record<string, string[]> {
  const result: Record<string, string[]> = {};
  for (const d of days) {
    const ids = d.words.filter((w) => w.flagged).map((w) => w.id);
    if (ids.length > 0) result[String(d.day)] = ids;
  }
  return result;
}

function setWordFlag(days: DayData[], id: string, patch: Partial<WordItem>): DayData[] {
  return days.map((d) => ({
    ...d,
    words: d.words.map((w) => (w.id === id ? { ...w, ...patch } : w)),
  }));
}

interface AppCtxValue {
  days: DayData[];
  progress: StudyProgress;
  studiedSet: Set<string>;
  wrongSet: Set<string>;
  wrongWords: WordItem[];
  allWords: WordItem[];
  dayWrongWords: (day: number) => WordItem[];
  changeSpeed: (speed: PlaybackSpeed) => void;
  changeHide: (hide: HideTarget) => void;
  markKnown: (word: WordItem) => void;
  markUnknown: (word: WordItem) => void;
  addStudied: (id: string) => void;
  addWrong: (id: string) => void;
  recordWrongCorrect: (id: string) => boolean;
  markDayLearned: (day: number) => void;
}

const AppCtx = createContext<AppCtxValue>(null as unknown as AppCtxValue);

// Route-bound screens: read the day from the URL so reload keeps the screen.
function StudyRoute({ wrongOnly }: { wrongOnly?: boolean }) {
  const c = useContext(AppCtx);
  const navigate = useNavigate();
  const { n } = useParams();
  const [search, setSearch] = useSearchParams();
  const day = Number(n);
  const dayData = c.days.find((d) => d.day === day);
  if (!wrongOnly && !dayData) return <Navigate to="/" replace />;
  const index = Math.max(0, Number.parseInt(search.get('i') ?? '0', 10) || 0);
  // A day starts in learn mode until its first pass is done; the wrong-word review only checks.
  const learned = wrongOnly || c.progress.learnedDays.includes(day);
  const modeParam = search.get('mode');
  const mode: StudyMode =
    modeParam === 'learn' || modeParam === 'check' ? modeParam : learned ? 'check' : 'learn';
  // Pin the mode in the URL so finishing the learn pass doesn't flip the screen to check mode
  if (modeParam !== mode) {
    return <Navigate replace to={{ search: `?i=${index}&mode=${mode}` }} />;
  }
  return (
    <StudyView
      key={wrongOnly ? 'wrong' : day}
      title={wrongOnly ? '오답 노트 복습' : dayLabel(day)}
      words={wrongOnly ? c.wrongWords : dayData!.words}
      isDayAudioPlaying={false}
      studiedSet={c.studiedSet}
      wrongSet={c.wrongSet}
      speed={c.progress.speed}
      hide={c.progress.hide}
      index={index}
      onIndexChange={(i) => setSearch({ i: String(i), mode }, { replace: true })}
      mode={mode}
      onModeChange={(m) => setSearch({ i: '0', mode: m }, { replace: true })}
      onLearnComplete={wrongOnly ? undefined : () => c.markDayLearned(day)}
      onChangeSpeed={c.changeSpeed}
      onChangeHide={c.changeHide}
      onPauseDayAudio={noop}
      onMarkKnown={c.markKnown}
      onMarkUnknown={c.markUnknown}
      onGoQuiz={() => navigate(wrongOnly ? '/wrong' : `/day/${day}/quiz`)}
      onGoWrongQuiz={() => navigate(wrongOnly ? '/wrong' : `/day/${day}/wrong`)}
      onBack={() => navigate('/')}
    />
  );
}

function QuizRoute({ mode }: { mode: 'day' | 'day-wrong' | 'wrong' }) {
  const c = useContext(AppCtx);
  const navigate = useNavigate();
  const { n } = useParams();
  const day = Number(n);
  const dayData = c.days.find((d) => d.day === day);
  if (mode !== 'wrong' && !dayData) return <Navigate to="/" replace />;
  const words =
    mode === 'day' ? dayData!.words : mode === 'day-wrong' ? c.dayWrongWords(day) : c.wrongWords;
  const title =
    mode === 'day' ? dayLabel(day) : mode === 'day-wrong' ? `${dayLabel(day)} 오답` : '오답 노트';
  return (
    <QuizView
      key={`${mode}-${n ?? ''}`}
      title={title}
      words={words}
      allWords={c.allWords}
      isReviewMode={mode !== 'day'}
      onRecordWrong={c.addWrong}
      onRecordStudied={c.addStudied}
      onReviewCorrect={c.recordWrongCorrect}
      onBack={() => navigate('/')}
    />
  );
}

export default function App() {
  const [unlocked, setUnlocked] = useState<boolean>(() => isPasscodeUnlocked());
  const [progress, setProgress] = useState<StudyProgress>(() => loadProgress());
  const navigate = useNavigate();

  const [config, setConfig] = useState<SheetConfig>(loadSheetConfig);
  const [days, setDays] = useState<DayData[]>(() => (loadSheetConfig().scriptUrl ? loadCachedDays() : []));
  const daysRef = useRef(days);
  daysRef.current = days;
  // Loading from the first render when a sheet is set, so deep links wait for the words
  const [loading, setLoading] = useState(() => loadSheetConfig().scriptUrl.length > 0);
  const [error, setError] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [listenOpen, setListenOpen] = useState(false);
  const [listenBar, setListenBar] = useState(false);
  const [urlDraft, setUrlDraft] = useState(config.scriptUrl);
  const [tokenDraft, setTokenDraft] = useState(config.token);

  const connected = config.scriptUrl.length > 0;

  useEffect(() => {
    saveProgress(progress);
  }, [progress]);

  const updateDays = useCallback((updater: (prev: DayData[]) => DayData[]) => {
    setDays((prev) => {
      const next = updater(prev);
      saveCachedDays(next);
      return next;
    });
  }, []);

  const refresh = useCallback(async (cfg: SheetConfig) => {
    if (!cfg.scriptUrl) return false;
    setLoading(true);
    setError(null);
    try {
      const fetched = await fetchDays(cfg);
      setDays(fetched);
      saveCachedDays(fetched);
      // The sheet's yellow rows are the 오답 노트
      setProgress((prev) => ({ ...prev, wrongByDay: flaggedByDay(fetched) }));
      return true;
    } catch (err) {
      setError((err as Error).message);
      return false;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (config.scriptUrl) void refresh(config);
    // Load once on start; the refresh button and settings reload later.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Paint or clear the word's sheet row; the local 오답 노트 already changed. */
  const pushFlag = useCallback(
    (id: string, flagged: boolean) => {
      const word = daysRef.current.flatMap((d) => d.words).find((w) => w.id === id);
      if (!connected || !word?.sheet || !!word.flagged === flagged) return;
      updateDays((prev) => setWordFlag(prev, id, { flagged }));
      syncFlag(config, word, flagged)
        .then((synced) =>
          updateDays((prev) =>
            setWordFlag(prev, id, {
              flagged: synced.flagged,
              sheet: { ...word.sheet!, row: synced.row },
            }),
          ),
        )
        .catch((err: Error) => {
          updateDays((prev) => setWordFlag(prev, id, { flagged: !flagged }));
          setError(`시트에 반영하지 못했어요: ${err.message}`);
        });
    },
    [config, connected, updateDays],
  );

  const changeSpeed = useCallback((speed: PlaybackSpeed) => {
    setProgress((prev) => ({ ...prev, speed }));
  }, []);

  const studiedSet = useMemo(() => new Set(progress.studiedIds), [progress.studiedIds]);
  const wrongSet = useMemo(
    () => new Set(Object.values(progress.wrongByDay).flat()),
    [progress.wrongByDay],
  );

  const allWords = useMemo<WordItem[]>(() => days.flatMap((d) => d.words), [days]);

  const dayOfWord = useMemo(() => {
    const map = new Map<string, number>();
    for (const d of days) for (const w of d.words) map.set(w.id, d.day);
    return map;
  }, [days]);

  const wrongWords = useMemo(() => allWords.filter((w) => wrongSet.has(w.id)), [allWords, wrongSet]);

  const dayWrongWords = useCallback(
    (day: number) => {
      const ids = new Set(progress.wrongByDay[String(day)] ?? []);
      return allWords.filter((w) => ids.has(w.id));
    },
    [allWords, progress.wrongByDay],
  );

  const addStudied = (id: string) => {
    setProgress((prev) =>
      prev.studiedIds.includes(id) ? prev : { ...prev, studiedIds: [...prev.studiedIds, id] },
    );
  };

  const addWrong = (id: string) => {
    const day = dayOfWord.get(id);
    if (day == null) return;
    setProgress((prev) => {
      const key = String(day);
      const list = prev.wrongByDay[key] ?? [];
      const { [id]: _drop, ...streak } = prev.wrongCorrectStreak;
      void _drop;
      return {
        ...prev,
        wrongByDay: list.includes(id) ? prev.wrongByDay : { ...prev.wrongByDay, [key]: [...list, id] },
        wrongCorrectStreak: streak,
      };
    });
    pushFlag(id, true);
  };

  const markKnown = (word: WordItem) => addStudied(word.id);
  const markUnknown = (word: WordItem) => addWrong(word.id);

  /** Records a correct wrong-quiz answer. Returns true when the word left the wrong list (2nd correct). */
  const recordWrongCorrect = (id: string): boolean => {
    const day = dayOfWord.get(id);
    const streak = (progress.wrongCorrectStreak[id] ?? 0) + 1;
    const removed = streak >= 2;
    setProgress((prev) => {
      const { [id]: _drop, ...rest } = prev.wrongCorrectStreak;
      void _drop;
      if (!removed || day == null) {
        return { ...prev, wrongCorrectStreak: { ...rest, [id]: streak } };
      }
      const key = String(day);
      const list = (prev.wrongByDay[key] ?? []).filter((x) => x !== id);
      const wrongByDay = { ...prev.wrongByDay };
      if (list.length > 0) wrongByDay[key] = list;
      else delete wrongByDay[key];
      return { ...prev, wrongByDay, wrongCorrectStreak: rest };
    });
    if (removed) pushFlag(id, false);
    return removed;
  };

  const changeHide = (hide: HideTarget) => setProgress((prev) => ({ ...prev, hide }));

  const markDayLearned = (day: number) =>
    setProgress((prev) =>
      prev.learnedDays.includes(day) ? prev : { ...prev, learnedDays: [...prev.learnedDays, day] },
    );

  // The 오답 노트 lives in the sheet, so a reset keeps it.
  const resetProgress = () =>
    setProgress((prev) => ({
      ...prev,
      studiedIds: [],
      wrongCorrectStreak: {},
      learnedDays: [],
    }));

  const openSettings = () => {
    setUrlDraft(config.scriptUrl);
    setTokenDraft(config.token);
    setSettingsOpen(true);
  };

  const saveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    const next: SheetConfig = { scriptUrl: urlDraft.trim(), token: tokenDraft.trim() };
    if (!/^https:\/\/script\.google\.com\//i.test(next.scriptUrl)) {
      setError('Google Apps Script 웹 앱 URL(https://script.google.com/.../exec)을 입력하세요.');
      return;
    }
    saveSheetConfig(next);
    setConfig(next);
    if (await refresh(next)) setSettingsOpen(false);
  };

  const ctx: AppCtxValue = {
    days,
    progress,
    studiedSet,
    wrongSet,
    wrongWords,
    allWords,
    dayWrongWords,
    changeSpeed,
    changeHide,
    markKnown,
    markUnknown,
    addStudied,
    addWrong,
    recordWrongCorrect,
    markDayLearned,
  };

  if (!unlocked) {
    return <PasscodeGate onUnlock={() => setUnlocked(true)} />;
  }

  const emptyState = loading ? (
    <Card>
      <CardContent className="flex items-center justify-center gap-2 py-6 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin" /> 단어 불러오는 중...
      </CardContent>
    </Card>
  ) : (
    <Card>
      <CardHeader>
        <CardTitle>
          {!connected ? 'Google 시트를 연결하세요' : error ? '단어를 불러오지 못했어요' : '단어가 없어요'}
        </CardTitle>
        <CardDescription>
          {connected
            ? error
              ? '위 오류를 확인하고 다시 시도하세요. URL이 바뀌었다면 ⚙에서 고칠 수 있어요.'
              : '스프레드시트에 Day 1, Day 2 … 시트가 있는지 확인한 뒤 새로고침하세요.'
            : '단어는 Google 스프레드시트에서 불러와요. Apps Script 웹 앱 URL을 입력하면 바로 시작할 수 있어요.'}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {connected ? (
          <Button variant="secondary" onClick={() => void refresh(config)}>
            <RefreshCw /> 새로고침
          </Button>
        ) : (
          <Button onClick={openSettings}>
            <Settings /> 시트 연결
          </Button>
        )}
      </CardContent>
    </Card>
  );

  // A day screen needs the words: show loading, or go home when there are none
  const waitForDays = (screen: React.ReactNode) =>
    days.length > 0 ? screen : loading ? emptyState : <Navigate to="/" replace />;

  return (
    <AppCtx.Provider value={ctx}>
      <div className="min-h-dvh bg-background">
        <header className="sticky top-0 z-30 border-b bg-background/90 backdrop-blur">
          <div className="mx-auto flex max-w-xl items-center justify-between gap-2 px-4 py-2">
            <button type="button" className="flex items-center gap-2" onClick={() => navigate('/')}>
              <Logo className="size-7" />
              <span className="text-lg font-bold">노랭이 보카</span>
              {days.length > 0 && (
                <span className="text-xs text-muted-foreground">{days.length}일 영단어</span>
              )}
            </button>
            <div className="flex items-center">
              <Button
                variant={listenOpen || listenBar ? 'secondary' : 'ghost'}
                size="icon"
                aria-label="듣기"
                title="듣기"
                aria-expanded={listenOpen}
                onClick={() => setListenOpen(true)}
              >
                <Headphones />
              </Button>
              {connected && (
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="시트에서 새로고침"
                  title="시트에서 새로고침"
                  disabled={loading}
                  onClick={() => void refresh(config)}
                >
                  <RefreshCw className={cn(loading && 'animate-spin')} />
                </Button>
              )}
              <Button
                variant="ghost"
                size="icon"
                aria-label="Google 시트 연결 설정"
                title="Google 시트 연결 설정"
                onClick={openSettings}
              >
                <Settings />
              </Button>
              <ThemeToggle />
            </div>
          </div>
        </header>

        <main
          className={cn(
            'mx-auto w-full max-w-xl px-4 py-4',
            listenBar && 'pb-[calc(5rem+env(safe-area-inset-bottom))]',
          )}
        >
          {error && (
            <div
              role="alert"
              className="mb-4 flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
            >
              <p className="flex-1 break-keep">{error}</p>
              <button
                type="button"
                aria-label="오류 닫기"
                onClick={() => setError(null)}
                className="shrink-0 rounded p-0.5 hover:bg-destructive/10"
              >
                <X className="size-4" />
              </button>
            </div>
          )}

          <Routes>
            <Route
              path="/"
              element={
                <DayList
                  days={days}
                  studiedSet={studiedSet}
                  wrongByDay={progress.wrongByDay}
                  emptyState={emptyState}
                  onSelectDay={(day, mode) =>
                    navigate(`/day/${day}/${mode === 'wrong-quiz' ? 'wrong' : mode}`)
                  }
                  onStartWrongReview={(mode) => navigate(mode === 'study' ? '/wrong/study' : '/wrong')}
                  onResetProgress={resetProgress}
                />
              }
            />
            <Route path="/day/:n/study" element={waitForDays(<StudyRoute />)} />
            <Route path="/day/:n/quiz" element={waitForDays(<QuizRoute mode="day" />)} />
            <Route path="/day/:n/wrong" element={waitForDays(<QuizRoute mode="day-wrong" />)} />
            <Route path="/wrong/study" element={<StudyRoute wrongOnly />} />
            <Route path="/wrong" element={<QuizRoute mode="wrong" />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </main>

        <ListenPanel open={listenOpen} onOpenChange={setListenOpen} onBarChange={setListenBar} />

        <Dialog open={settingsOpen} onOpenChange={setSettingsOpen}>
          <DialogContent>
            <form onSubmit={(e) => void saveSettings(e)} className="flex flex-col gap-4">
              <DialogHeader>
                <DialogTitle>Google 시트 연결</DialogTitle>
                <DialogDescription>
                  Apps Script 웹 앱 URL을 넣으면 시트의 단어를 불러와요. 오답 노트에 들어간 단어는
                  시트에서 노란색으로 표시돼요.
                </DialogDescription>
              </DialogHeader>
              <div className="flex flex-col gap-2">
                <Input
                  value={urlDraft}
                  onChange={(e) => setUrlDraft(e.target.value)}
                  placeholder="https://script.google.com/macros/s/.../exec"
                  aria-label="Apps Script 웹 앱 URL"
                />
                <Input
                  value={tokenDraft}
                  onChange={(e) => setTokenDraft(e.target.value)}
                  placeholder="API 토큰 (선택)"
                  aria-label="API 토큰"
                />
              </div>
              <DialogFooter>
                <Button type="button" variant="ghost" onClick={() => setSettingsOpen(false)}>
                  닫기
                </Button>
                <Button type="submit" disabled={loading}>
                  {loading ? '불러오는 중...' : '저장하고 불러오기'}
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      </div>
    </AppCtx.Provider>
  );
}
