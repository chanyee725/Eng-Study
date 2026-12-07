import { useEffect, useMemo, useState } from 'react';
import manifest from 'virtual:study-data';
import { DayList } from './components/DayList';
import { QuizView } from './components/QuizView';
import { StudyView } from './components/StudyView';
import { loadProgress, saveProgress } from './storage';
import type { PlaybackSpeed, StudyProgress, WordItem } from './types';

type ActiveRoute =
  | { view: 'home' }
  | { view: 'study'; day: number }
  | { view: 'quiz'; day: number }
  | { view: 'wrong-study' }
  | { view: 'wrong-quiz' };

export default function App() {
  const [progress, setProgress] = useState<StudyProgress>(() => loadProgress());
  const [route, setRoute] = useState<ActiveRoute>({ view: 'home' });

  useEffect(() => {
    saveProgress(progress);
  }, [progress]);

  const studiedSet = useMemo(
    () => new Set(progress.studiedIds),
    [progress.studiedIds],
  );
  const wrongSet = useMemo(
    () => new Set(progress.wrongIds),
    [progress.wrongIds],
  );

  const allWords = useMemo<WordItem[]>(
    () => manifest.days.flatMap((d) => d.words),
    [],
  );

  const wrongWords = useMemo(
    () => allWords.filter((w) => wrongSet.has(w.id)),
    [allWords, wrongSet],
  );

  const toggleStudied = (id: string) => {
    setProgress((prev) => {
      const exists = prev.studiedIds.includes(id);
      return {
        ...prev,
        studiedIds: exists
          ? prev.studiedIds.filter((x) => x !== id)
          : [...prev.studiedIds, id],
      };
    });
  };

  const addStudied = (id: string) => {
    setProgress((prev) =>
      prev.studiedIds.includes(id)
        ? prev
        : { ...prev, studiedIds: [...prev.studiedIds, id] },
    );
  };

  const toggleWrong = (id: string) => {
    setProgress((prev) => {
      const exists = prev.wrongIds.includes(id);
      return {
        ...prev,
        wrongIds: exists
          ? prev.wrongIds.filter((x) => x !== id)
          : [...prev.wrongIds, id],
      };
    });
  };

  const addWrong = (id: string) => {
    setProgress((prev) =>
      prev.wrongIds.includes(id)
        ? prev
        : { ...prev, wrongIds: [...prev.wrongIds, id] },
    );
  };

  const removeWrong = (id: string) => {
    setProgress((prev) => ({
      ...prev,
      wrongIds: prev.wrongIds.filter((x) => x !== id),
    }));
  };

  const changeSpeed = (speed: PlaybackSpeed) => {
    setProgress((prev) => ({ ...prev, speed }));
  };

  const resetProgress = () => {
    if (window.confirm('학습 진도와 오답 노트를 모두 초기화할까요?')) {
      setProgress({ studiedIds: [], wrongIds: [], speed: progress.speed });
    }
  };

  const currentDayData =
    route.view === 'study' || route.view === 'quiz'
      ? manifest.days.find((d) => d.day === route.day)
      : undefined;

  return (
    <div className="app-shell">
      <header className="app-header">
        <button
          type="button"
          className="brand-btn"
          onClick={() => setRoute({ view: 'home' })}
        >
          Eng-Study
        </button>
        <span className="brand-sub">30일 개인 영단어 학습</span>
      </header>

      <main className="app-main">
        {route.view === 'home' && (
          <DayList
            days={manifest.days}
            studiedSet={studiedSet}
            wrongSet={wrongSet}
            onSelectDay={(day, mode) => setRoute({ view: mode, day })}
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
            studiedSet={studiedSet}
            wrongSet={wrongSet}
            speed={progress.speed}
            onChangeSpeed={changeSpeed}
            onToggleStudied={toggleStudied}
            onToggleWrong={toggleWrong}
            onGoQuiz={() => setRoute({ view: 'quiz', day: currentDayData.day })}
            onBack={() => setRoute({ view: 'home' })}
          />
        )}

        {route.view === 'wrong-study' && (
          <StudyView
            title="오답 노트 복습"
            words={wrongWords}
            studiedSet={studiedSet}
            wrongSet={wrongSet}
            speed={progress.speed}
            onChangeSpeed={changeSpeed}
            onToggleStudied={toggleStudied}
            onToggleWrong={toggleWrong}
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
            onRemoveFromWrong={removeWrong}
            onBack={() => setRoute({ view: 'home' })}
          />
        )}

        {route.view === 'wrong-quiz' && (
          <QuizView
            title="오답 노트"
            words={wrongWords}
            allWords={allWords}
            isReviewMode={true}
            onRecordWrong={addWrong}
            onRecordStudied={addStudied}
            onRemoveFromWrong={removeWrong}
            onBack={() => setRoute({ view: 'home' })}
          />
        )}
      </main>
    </div>
  );
}
