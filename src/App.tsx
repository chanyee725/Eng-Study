import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import manifest from 'virtual:study-data';
import { BottomPlayerBar } from './components/BottomPlayerBar';
import { DayList } from './components/DayList';
import { isPasscodeUnlocked, PasscodeGate } from './components/PasscodeGate';
import { QuizView } from './components/QuizView';
import { StudyView } from './components/StudyView';
import { loadProgress, saveProgress } from './storage';
import type { PlaybackSpeed, StudyProgress, WordItem } from './types';

type ActiveRoute =
  | { view: 'home' }
  | { view: 'study'; day: number }
  | { view: 'quiz'; day: number }
  | { view: 'wrong-study' }
  | { view: 'wrong-quiz'; day?: number };

const SPEEDS: PlaybackSpeed[] = [0.75, 1, 1.25];

export default function App() {
  const [unlocked, setUnlocked] = useState<boolean>(() => isPasscodeUnlocked());
  const [progress, setProgress] = useState<StudyProgress>(() => loadProgress());
  const [route, setRoute] = useState<ActiveRoute>({ view: 'home' });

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
      album: '30일 영단어',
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

  const resetProgress = () => {
    if (window.confirm('학습 진도와 오답 노트를 모두 초기화할까요?')) {
      setProgress({
        studiedIds: [],
        wrongByDay: {},
        wrongCorrectStreak: {},
        speed: progress.speed,
        hideMeaning: progress.hideMeaning,
      });
    }
  };

  const currentDayData =
    route.view === 'study' || route.view === 'quiz'
      ? manifest.days.find((d) => d.day === route.day)
      : undefined;

  if (!unlocked) {
    return <PasscodeGate onUnlock={() => setUnlocked(true)} />;
  }

  return (
    <div className={`app-shell ${activeDay !== null ? 'has-bottom-player' : ''}`}>
      <header className="app-header">
        <button
          type="button"
          className="brand-btn"
          onClick={() => setRoute({ view: 'home' })}
        >
          노랭이 보카
        </button>
        <span className="brand-sub">30일 영단어 학습</span>
      </header>

      <main className="app-main">
        {route.view === 'home' && (
          <DayList
            days={manifest.days}
            studiedSet={studiedSet}
            wrongByDay={progress.wrongByDay}
            activeDay={activeDay}
            isDayPlaying={dayPlaying}
            onSelectDay={(day, mode) => setRoute({ view: mode, day })}
            onPlayDay={(day) => toggleDayAudio(day)}
            onStartWrongReview={(mode) =>
              setRoute({
                view: mode === 'study' ? 'wrong-study' : 'wrong-quiz',
              })
            }
            onResetProgress={resetProgress}
          />
        )}

        {route.view === 'study' && currentDayData && (
          <StudyView
            title={`Day ${String(currentDayData.day).padStart(2, '0')}`}
            words={currentDayData.words}
            dayAudioUrl={currentDayData.dayAudioUrl}
            isDayAudioPlaying={dayPlaying && activeDay === currentDayData.day}
            studiedSet={studiedSet}
            wrongSet={wrongSet}
            speed={progress.speed}
            onChangeSpeed={changeSpeed}
            onToggleDayAudio={() => toggleDayAudio(currentDayData.day)}
            onPauseDayAudio={pauseDayAudio}
            hideMeaning={progress.hideMeaning}
            onToggleHideMeaning={toggleHideMeaning}
            onMarkKnown={markKnown}
            onMarkUnknown={markUnknown}
            onGoQuiz={() => setRoute({ view: 'quiz', day: currentDayData.day })}
            onGoWrongQuiz={() => setRoute({ view: 'wrong-quiz', day: currentDayData.day })}
            onBack={() => setRoute({ view: 'home' })}
          />
        )}

        {route.view === 'wrong-study' && (
          <StudyView
            title="오답 노트 복습"
            words={wrongWords}
            isDayAudioPlaying={false}
            studiedSet={studiedSet}
            wrongSet={wrongSet}
            speed={progress.speed}
            onChangeSpeed={changeSpeed}
            onPauseDayAudio={pauseDayAudio}
            hideMeaning={progress.hideMeaning}
            onToggleHideMeaning={toggleHideMeaning}
            onMarkKnown={markKnown}
            onMarkUnknown={markUnknown}
            onGoQuiz={() => setRoute({ view: 'wrong-quiz' })}
            onBack={() => setRoute({ view: 'home' })}
          />
        )}

        {route.view === 'quiz' && currentDayData && (
          <QuizView
            title={`Day ${String(currentDayData.day).padStart(2, '0')}`}
            words={currentDayData.words}
            allWords={allWords}
            isReviewMode={false}
            onRecordWrong={addWrong}
            onRecordStudied={addStudied}
            onReviewCorrect={recordWrongCorrect}
            onBack={() => setRoute({ view: 'home' })}
          />
        )}

        {route.view === 'wrong-quiz' && (
          <QuizView
            title={route.day != null ? `Day ${String(route.day).padStart(2, '0')} 오답` : '오답 노트'}
            words={route.day != null ? dayWrongWords(route.day) : wrongWords}
            allWords={allWords}
            isReviewMode={true}
            onRecordWrong={addWrong}
            onRecordStudied={addStudied}
            onReviewCorrect={recordWrongCorrect}
            onBack={() => setRoute({ view: 'home' })}
          />
        )}
      </main>

      <audio
        ref={dayAudioRef}
        preload="metadata"
        onPlay={() => setDayPlaying(true)}
        onPause={() => setDayPlaying(false)}
        onEnded={() => setDayPlaying(false)}
        onTimeUpdate={(e) => setDayCurrent(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => {
          setDayDuration(e.currentTarget.duration);
          e.currentTarget.playbackRate = progress.speed;
        }}
      />

      {activeDay !== null && activeDayData?.dayAudioUrl && (
        <BottomPlayerBar
          activeDay={activeDay}
          isPlaying={dayPlaying}
          currentTime={dayCurrent}
          duration={dayDuration}
          speed={progress.speed}
          hasPrevDay={hasPrevAudioDay}
          hasNextDay={hasNextAudioDay}
          onTogglePlay={() => toggleDayAudio()}
          onPrevDay={goPrevAudioDay}
          onNextDay={goNextAudioDay}
          onSeek={seekDayAudio}
          onCycleSpeed={cycleSpeed}
          onOpenDay={(day) => setRoute({ view: 'study', day })}
        />
      )}
    </div>
  );
}
