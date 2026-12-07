import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import manifest from 'virtual:study-data';
import { BottomPlayerBar } from './components/BottomPlayerBar';
import { DayList } from './components/DayList';
import { isPasscodeUnlocked, PasscodeGate } from './components/PasscodeGate';
import { QuizView } from './components/QuizView';
import { StudyView } from './components/StudyView';
import { loadProgress, saveProgress } from './storage';
import { Navigate, Route, Routes, useNavigate, useParams, useSearchParams } from 'react-router';
import { ThemeToggle } from './components/ThemeToggle';
import type { PlaybackSpeed, StudyMode, StudyProgress, WordItem } from './types';

const SPEEDS: PlaybackSpeed[] = [0.75, 1, 1.25];

const dayLabel = (day: number) => `Day ${String(day).padStart(2, '0')}`;

interface AppCtxValue {
  progress: StudyProgress;
  studiedSet: Set<string>;
  wrongSet: Set<string>;
  wrongWords: WordItem[];
  allWords: WordItem[];
  dayWrongWords: (day: number) => WordItem[];
  dayPlaying: boolean;
  activeDay: number | null;
  changeSpeed: (speed: PlaybackSpeed) => void;
  toggleHideMeaning: () => void;
  toggleDayAudio: (day?: number) => void;
  pauseDayAudio: () => void;
  markKnown: (word: WordItem) => void;
  markUnknown: (word: WordItem) => void;
  addStudied: (id: string) => void;
  addWrong: (id: string) => void;
  recordWrongCorrect: (id: string) => boolean;
  markDayLearned: (day: number) => void;
}

const AppCtx = createContext<AppCtxValue>(null as unknown as AppCtxValue);

// Route-bound screens: read the day from the URL so reload keeps the screen.
// Module-level so their identity is stable across App re-renders (audio ticks).
function StudyRoute({ wrongOnly }: { wrongOnly?: boolean }) {
  const c = useContext(AppCtx);
  const navigate = useNavigate();
  const { n } = useParams();
  const [search, setSearch] = useSearchParams();
  const day = Number(n);
  const dayData = manifest.days.find((d) => d.day === day);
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
      dayAudioUrl={wrongOnly ? undefined : dayData!.dayAudioUrl}
      isDayAudioPlaying={!wrongOnly && c.dayPlaying && c.activeDay === day}
      studiedSet={c.studiedSet}
      wrongSet={c.wrongSet}
      speed={c.progress.speed}
      hideMeaning={c.progress.hideMeaning}
      index={index}
      onIndexChange={(i) => setSearch({ i: String(i), mode }, { replace: true })}
      mode={mode}
      onModeChange={(m) => setSearch({ i: '0', mode: m }, { replace: true })}
      onLearnComplete={wrongOnly ? undefined : () => c.markDayLearned(day)}
      onChangeSpeed={c.changeSpeed}
      onToggleHideMeaning={c.toggleHideMeaning}
      onToggleDayAudio={wrongOnly ? undefined : () => c.toggleDayAudio(day)}
      onPauseDayAudio={c.pauseDayAudio}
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
  const dayData = manifest.days.find((d) => d.day === day);
  if (mode !== 'wrong' && !dayData) return <Navigate to="/" replace />;
  const words =
    mode === 'day' ? dayData!.words : mode === 'day-wrong' ? c.dayWrongWords(day) : c.wrongWords;
  const title = mode === 'day' ? dayLabel(day) : mode === 'day-wrong' ? `${dayLabel(day)} 오답` : '오답 노트';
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

  // Single persistent HTMLAudioElement for background day playback
  const dayAudioRef = useRef<HTMLAudioElement | null>(null);
  const audioDays = useMemo(
    () => manifest.days.filter((d) => Boolean(d.dayAudioUrl)),
    [],
  );
  const [activeDay, setActiveDay] = useState<number | null>(
    () => audioDays[0]?.day ?? null,
  );
  const [dayPlaying, setDayPlaying] = useState(false);
  const [dayCurrent, setDayCurrent] = useState(0);
  const [dayDuration, setDayDuration] = useState(0);
  const [dayError, setDayError] = useState(false);
  const pendingPlayRef = useRef(false);

  useEffect(() => {
    saveProgress(progress);
  }, [progress]);

  const activeDayData = useMemo(
    () => manifest.days.find((d) => d.day === activeDay),
    [activeDay],
  );

  const activeAudioIndex = useMemo(
    () => audioDays.findIndex((d) => d.day === activeDay),
    [audioDays, activeDay],
  );
  const hasPrevAudioDay = activeAudioIndex > 0;
  const hasNextAudioDay =
    activeAudioIndex >= 0 && activeAudioIndex < audioDays.length - 1;

  // Sync playback speed to the persistent audio element
  useEffect(() => {
    if (dayAudioRef.current) {
      dayAudioRef.current.playbackRate = progress.speed;
    }
  }, [progress.speed]);

  // Load new track src when activeDay changes
  useEffect(() => {
    const audio = dayAudioRef.current;
    const url = activeDayData?.dayAudioUrl;
    if (!audio || !url) return;

    const currentSrc = audio.getAttribute('src');
    if (currentSrc !== url) {
      audio.src = url;
      audio.currentTime = 0;
      setDayCurrent(0);
      setDayDuration(0);
      setDayError(false);
    }
    audio.playbackRate = progress.speed;
    if (pendingPlayRef.current) {
      pendingPlayRef.current = false;
      void audio.play().catch(() => setDayPlaying(false));
    }
  }, [activeDayData, progress.speed]);

  const pauseDayAudio = useCallback(() => {
    const audio = dayAudioRef.current;
    if (audio && !audio.paused) {
      audio.pause();
    }
  }, []);

  const toggleDayAudio = useCallback(
    (targetDay?: number) => {
      const dayToUse = targetDay ?? activeDay;
      if (dayToUse == null) return;
      const dayObj = manifest.days.find((d) => d.day === dayToUse);
      if (!dayObj?.dayAudioUrl) return;

      const audio = dayAudioRef.current;
      if (!audio) return;

      if (dayToUse !== activeDay) {
        pendingPlayRef.current = true;
        setActiveDay(dayToUse);
        return;
      }

      if (audio.paused) {
        audio.playbackRate = progress.speed;
        void audio.play().catch(() => setDayPlaying(false));
      } else {
        audio.pause();
      }
    },
    [activeDay, progress.speed],
  );

  const goPrevAudioDay = useCallback(() => {
    if (activeAudioIndex > 0) {
      pendingPlayRef.current = dayPlaying;
      setActiveDay(audioDays[activeAudioIndex - 1].day);
    }
  }, [activeAudioIndex, audioDays, dayPlaying]);

  const goNextAudioDay = useCallback(() => {
    if (activeAudioIndex >= 0 && activeAudioIndex < audioDays.length - 1) {
      pendingPlayRef.current = dayPlaying;
      setActiveDay(audioDays[activeAudioIndex + 1].day);
    }
  }, [activeAudioIndex, audioDays, dayPlaying]);

  const seekDayAudio = useCallback((time: number) => {
    setDayCurrent(time);
    if (dayAudioRef.current) {
      dayAudioRef.current.currentTime = time;
    }
  }, []);

  const changeSpeed = useCallback((speed: PlaybackSpeed) => {
    setProgress((prev) => ({ ...prev, speed }));
  }, []);

  const cycleSpeed = useCallback(() => {
    setProgress((prev) => {
      const idx = SPEEDS.indexOf(prev.speed);
      const next = SPEEDS[(idx + 1) % SPEEDS.length];
      return { ...prev, speed: next };
    });
  }, []);

  // Register Media Session API for lock-screen / background playback controls
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) {
      return;
    }
    if (activeDay == null) return;

    navigator.mediaSession.metadata = new MediaMetadata({
      title: `Day ${activeDay}`,
      artist: '노랭이 보카',
      album: '40일 영단어',
      artwork: [
        { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
        { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
      ],
    });

    const handlePlay = () => {
      const audio = dayAudioRef.current;
      if (!audio) return;
      audio.playbackRate = progress.speed;
      void audio.play().catch(() => setDayPlaying(false));
    };
    const handlePause = () => {
      dayAudioRef.current?.pause();
    };
    const handleSeekBackward = (details: MediaSessionActionDetails) => {
      const audio = dayAudioRef.current;
      if (!audio) return;
      const offset = details.seekOffset ?? 10;
      audio.currentTime = Math.max(0, audio.currentTime - offset);
      setDayCurrent(audio.currentTime);
    };
    const handleSeekForward = (details: MediaSessionActionDetails) => {
      const audio = dayAudioRef.current;
      if (!audio) return;
      const offset = details.seekOffset ?? 10;
      const max = Number.isFinite(audio.duration) ? audio.duration : audio.currentTime + offset;
      audio.currentTime = Math.min(max, audio.currentTime + offset);
      setDayCurrent(audio.currentTime);
    };
    const handlePrevTrack = () => {
      if (activeAudioIndex > 0) {
        pendingPlayRef.current = true;
        setActiveDay(audioDays[activeAudioIndex - 1].day);
      }
    };
    const handleNextTrack = () => {
      if (activeAudioIndex >= 0 && activeAudioIndex < audioDays.length - 1) {
        pendingPlayRef.current = true;
        setActiveDay(audioDays[activeAudioIndex + 1].day);
      }
    };

    navigator.mediaSession.setActionHandler('play', handlePlay);
    navigator.mediaSession.setActionHandler('pause', handlePause);
    navigator.mediaSession.setActionHandler('seekbackward', handleSeekBackward);
    navigator.mediaSession.setActionHandler('seekforward', handleSeekForward);
    navigator.mediaSession.setActionHandler(
      'previoustrack',
      hasPrevAudioDay ? handlePrevTrack : null,
    );
    navigator.mediaSession.setActionHandler(
      'nexttrack',
      hasNextAudioDay ? handleNextTrack : null,
    );

    return () => {
      navigator.mediaSession.setActionHandler('play', null);
      navigator.mediaSession.setActionHandler('pause', null);
      navigator.mediaSession.setActionHandler('seekbackward', null);
      navigator.mediaSession.setActionHandler('seekforward', null);
      navigator.mediaSession.setActionHandler('previoustrack', null);
      navigator.mediaSession.setActionHandler('nexttrack', null);
    };
  }, [
    activeDay,
    activeAudioIndex,
    audioDays,
    hasPrevAudioDay,
    hasNextAudioDay,
    progress.speed,
  ]);

  // Update Media Session playbackState and positionState
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) {
      return;
    }
    navigator.mediaSession.playbackState = dayPlaying ? 'playing' : 'paused';
    if (
      'setPositionState' in navigator.mediaSession &&
      Number.isFinite(dayDuration) &&
      dayDuration > 0
    ) {
      try {
        navigator.mediaSession.setPositionState({
          duration: dayDuration,
          playbackRate: progress.speed,
          position: Math.min(dayCurrent, dayDuration),
        });
      } catch {
        // Ignore invalid position state on transient metadata updates
      }
    }
  }, [dayPlaying, dayDuration, dayCurrent, progress.speed]);

  const studiedSet = useMemo(
    () => new Set(progress.studiedIds),
    [progress.studiedIds],
  );
  const wrongSet = useMemo(
    () => new Set(Object.values(progress.wrongByDay).flat()),
    [progress.wrongByDay],
  );

  const allWords = useMemo<WordItem[]>(
    () => manifest.days.flatMap((d) => d.words),
    [],
  );

  const dayOfWord = useMemo(() => {
    const map = new Map<string, number>();
    for (const d of manifest.days) for (const w of d.words) map.set(w.id, d.day);
    return map;
  }, []);

  const wrongWords = useMemo(
    () => allWords.filter((w) => wrongSet.has(w.id)),
    [allWords, wrongSet],
  );

  const dayWrongWords = useCallback(
    (day: number) => {
      const ids = new Set(progress.wrongByDay[String(day)] ?? []);
      return allWords.filter((w) => ids.has(w.id));
    },
    [allWords, progress.wrongByDay],
  );

  const addStudied = (id: string) => {
    setProgress((prev) =>
      prev.studiedIds.includes(id)
        ? prev
        : { ...prev, studiedIds: [...prev.studiedIds, id] },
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
        wrongByDay: list.includes(id)
          ? prev.wrongByDay
          : { ...prev.wrongByDay, [key]: [...list, id] },
        wrongCorrectStreak: streak,
      };
    });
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
    return removed;
  };

  const toggleHideMeaning = () =>
    setProgress((prev) => ({ ...prev, hideMeaning: !prev.hideMeaning }));

  const markDayLearned = (day: number) =>
    setProgress((prev) =>
      prev.learnedDays.includes(day)
        ? prev
        : { ...prev, learnedDays: [...prev.learnedDays, day] },
    );

  const resetProgress = () => {
    {
      setProgress({
        studiedIds: [],
        wrongByDay: {},
        wrongCorrectStreak: {},
        speed: progress.speed,
        hideMeaning: progress.hideMeaning,
        learnedDays: [],
      });
    }
  };

  const ctx: AppCtxValue = {
    progress,
    studiedSet,
    wrongSet,
    wrongWords,
    allWords,
    dayWrongWords,
    dayPlaying,
    activeDay,
    changeSpeed,
    toggleHideMeaning,
    toggleDayAudio,
    pauseDayAudio,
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

  return (
    <AppCtx.Provider value={ctx}>
    <div className={`min-h-dvh bg-background ${activeDay !== null ? 'pb-32' : ''}`}>
      <header className="sticky top-0 z-30 border-b bg-background/90 backdrop-blur">
        <div className="mx-auto flex max-w-xl items-center justify-between px-4 py-2">
          <button
            type="button"
            className="flex items-baseline gap-2"
            onClick={() => navigate('/')}
          >
            <span className="text-lg font-bold">노랭이 보카</span>
            <span className="text-xs text-muted-foreground">40일 영단어</span>
          </button>
          <ThemeToggle />
        </div>
      </header>

      <main className="mx-auto w-full max-w-xl px-4 py-4">
        <Routes>
          <Route
            path="/"
            element={
              <DayList
                days={manifest.days}
                studiedSet={studiedSet}
                wrongByDay={progress.wrongByDay}
                activeDay={activeDay}
                isDayPlaying={dayPlaying}
                onSelectDay={(day, mode) =>
                  navigate(`/day/${day}/${mode === 'wrong-quiz' ? 'wrong' : mode}`)
                }
                onPlayDay={(day) => toggleDayAudio(day)}
                onStartWrongReview={(mode) =>
                  navigate(mode === 'study' ? '/wrong/study' : '/wrong')
                }
                onResetProgress={resetProgress}
              />
            }
          />
          <Route path="/day/:n/study" element={<StudyRoute />} />
          <Route path="/day/:n/quiz" element={<QuizRoute mode="day" />} />
          <Route path="/day/:n/wrong" element={<QuizRoute mode="day-wrong" />} />
          <Route path="/wrong/study" element={<StudyRoute wrongOnly />} />
          <Route path="/wrong" element={<QuizRoute mode="wrong" />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>

      <audio
        ref={dayAudioRef}
        preload="metadata"
        onPlay={() => setDayPlaying(true)}
        onPause={() => setDayPlaying(false)}
        onEnded={() => setDayPlaying(false)}
        onTimeUpdate={(e) => setDayCurrent(e.currentTarget.currentTime)}
        onError={() => {
          setDayError(true);
          setDayPlaying(false);
        }}
        onLoadedMetadata={(e) => {
          setDayDuration(e.currentTarget.duration);
          setDayError(!Number.isFinite(e.currentTarget.duration));
          e.currentTarget.playbackRate = progress.speed;
        }}
      />

      {activeDay !== null && activeDayData?.dayAudioUrl && (
        <BottomPlayerBar
          activeDay={activeDay}
          isPlaying={dayPlaying}
          currentTime={dayCurrent}
          duration={dayDuration}
          unavailable={dayError}
          speed={progress.speed}
          hasPrevDay={hasPrevAudioDay}
          hasNextDay={hasNextAudioDay}
          onTogglePlay={() => toggleDayAudio()}
          onPrevDay={goPrevAudioDay}
          onNextDay={goNextAudioDay}
          onSeek={seekDayAudio}
          onCycleSpeed={cycleSpeed}
          onOpenDay={(day) => navigate(`/day/${day}/study`)}
        />
      )}
    </div>
    </AppCtx.Provider>
  );
}
