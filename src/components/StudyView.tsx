import { useCallback, useEffect, useRef, useState } from 'react';
import type { PlaybackSpeed, WordItem } from '../types';

interface StudyViewProps {
  title: string;
  words: WordItem[];
  dayAudioUrl?: string;
  isDayAudioPlaying: boolean;
  studiedSet: Set<string>;
  wrongSet: Set<string>;
  speed: PlaybackSpeed;
  hideMeaning: boolean;
  onChangeSpeed: (speed: PlaybackSpeed) => void;
  onToggleHideMeaning: () => void;
  onToggleDayAudio?: () => void;
  onPauseDayAudio: () => void;
  onMarkKnown: (word: WordItem) => void;
  onMarkUnknown: (word: WordItem) => void;
  onGoQuiz: () => void;
  onGoWrongQuiz?: () => void;
  onBack: () => void;
}

const SPEEDS: PlaybackSpeed[] = [0.75, 1, 1.25];
const SWIPE_THRESHOLD = 72;

export function StudyView({
  title,
  words,
  dayAudioUrl,
  isDayAudioPlaying,
  studiedSet,
  wrongSet,
  speed,
  hideMeaning,
  onChangeSpeed,
  onToggleHideMeaning,
  onToggleDayAudio,
  onPauseDayAudio,
  onMarkKnown,
  onMarkUnknown,
  onGoQuiz,
  onGoWrongQuiz,
  onBack,
}: StudyViewProps) {
  const [index, setIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [dragX, setDragX] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [exitDirection, setExitDirection] = useState<'left' | 'right' | null>(null);

  const dragStartRef = useRef<{ x: number; y: number; active: boolean } | null>(null);
  const advanceTimerRef = useRef<number | null>(null);
  const wordAudioRef = useRef<HTMLAudioElement | null>(null);
  const [wordPlaying, setWordPlaying] = useState(false);

  const isCompleted = words.length > 0 && index >= words.length;
  const currentWord = !isCompleted ? words[index] : undefined;

  const knownCount = words.filter((w) => studiedSet.has(w.id)).length;
  const unknownCount = words.filter((w) => wrongSet.has(w.id)).length;

  useEffect(() => {
    setIndex(0);
    setRevealed(false);
    setDragX(0);
    setIsDragging(false);
    setExitDirection(null);
  }, [title]);

  useEffect(() => {
    if (wordAudioRef.current) {
      wordAudioRef.current.playbackRate = speed;
    }
  }, [speed]);

  useEffect(() => {
    return () => {
      wordAudioRef.current?.pause();
      if (advanceTimerRef.current !== null) {
        window.clearTimeout(advanceTimerRef.current);
      }
    };
  }, []);

  const speakText = useCallback(
    (text: string, onEnd?: () => void) => {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
        onEnd?.();
        return;
      }
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = 'en-US';
      utter.rate = speed;
      utter.onend = () => onEnd?.();
      utter.onerror = () => onEnd?.();
      window.speechSynthesis.speak(utter);
    },
    [speed],
  );

  const playWordAudio = useCallback(() => {
    if (!currentWord) return;
    onPauseDayAudio();
    if (!currentWord.audioUrl) {
      setWordPlaying(true);
      speakText(currentWord.word, () => setWordPlaying(false));
      return;
    }
    if (!wordAudioRef.current) {
      wordAudioRef.current = new Audio();
    }
    const audio = wordAudioRef.current;
    audio.src = currentWord.audioUrl;
    audio.playbackRate = speed;
    audio.onplay = () => setWordPlaying(true);
    audio.onended = () => setWordPlaying(false);
    audio.onerror = () => setWordPlaying(false);
    void audio.play().catch(() => setWordPlaying(false));
  }, [currentWord, speed, speakText, onPauseDayAudio]);

  const playExampleAudio = useCallback(() => {
    if (!currentWord?.example) return;
    onPauseDayAudio();
    speakText(currentWord.example);
  }, [currentWord, speakText, onPauseDayAudio]);

  const commitChoice = useCallback(
    (direction: 'left' | 'right') => {
      if (!currentWord || exitDirection !== null) return;
      if (direction === 'right') {
        onMarkKnown(currentWord);
      } else {
        onMarkUnknown(currentWord);
      }
      setExitDirection(direction);
      setIsDragging(false);
      setDragX(direction === 'right' ? 280 : -280);

      if (advanceTimerRef.current !== null) {
        window.clearTimeout(advanceTimerRef.current);
      }
      advanceTimerRef.current = window.setTimeout(() => {
        setIndex((prev) => prev + 1);
        setRevealed(false);
        setDragX(0);
        setExitDirection(null);
      }, 150);
    },
    [currentWord, exitDirection, onMarkKnown, onMarkUnknown],
  );

  const handleMarkKnown = useCallback(() => {
    commitChoice('right');
  }, [commitChoice]);

  const handleMarkUnknown = useCallback(() => {
    commitChoice('left');
  }, [commitChoice]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (e.code === 'Space') {
        e.preventDefault();
        if (currentWord) {
          playWordAudio();
        } else if (dayAudioUrl && onToggleDayAudio) {
          onToggleDayAudio();
        }
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handleMarkUnknown();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        handleMarkKnown();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    currentWord,
    dayAudioUrl,
    onToggleDayAudio,
    playWordAudio,
    handleMarkKnown,
    handleMarkUnknown,
  ]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (exitDirection !== null) return;
    if ((e.target as HTMLElement).closest('button')) return;
    dragStartRef.current = { x: e.clientX, y: e.clientY, active: false };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const start = dragStartRef.current;
    if (!start || exitDirection !== null) return;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;

    if (!start.active) {
      if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy)) {
        start.active = true;
        setIsDragging(true);
      } else if (Math.abs(dy) > 14) {
        dragStartRef.current = null;
        return;
      } else {
        return;
      }
    }

    setDragX(dx);
  };

  const handlePointerUp = () => {
    const start = dragStartRef.current;
    dragStartRef.current = null;
    if (!start) return;

    if (!start.active) {
      setIsDragging(false);
      setDragX(0);
      return;
    }

    if (dragX >= SWIPE_THRESHOLD) {
      commitChoice('right');
    } else if (dragX <= -SWIPE_THRESHOLD) {
      commitChoice('left');
    } else {
      setIsDragging(false);
      setDragX(0);
    }
  };

  const restartStudy = () => {
    setIndex(0);
    setRevealed(false);
    setDragX(0);
    setIsDragging(false);
    setExitDirection(null);
  };

  if (words.length === 0) {
    return (
      <div className="container study-container">
        <div className="view-header">
          <button type="button" className="btn btn-ghost btn-sm" onClick={onBack}>
            ← 목록
          </button>
          <h2>{title}</h2>
          <span />
        </div>
        <div className="empty-banner">학습할 단어가 없습니다.</div>
      </div>
    );
  }

  const progressCurrent = isCompleted ? words.length : index + 1;
  const progressPct = Math.round((progressCurrent / words.length) * 100);
  const swipeHint =
    dragX > 24 ? 'right' : dragX < -24 ? 'left' : null;
  const meaningVisible = !hideMeaning || revealed;

  return (
    <div className="container study-container">
      {/* Top Bar */}
      <div className="study-topbar">
        <button type="button" className="btn btn-ghost btn-sm" onClick={onBack}>
          ← 목록
        </button>
        <h2 className="study-title">{title}</h2>
        <button type="button" className="btn btn-secondary btn-sm" onClick={onGoQuiz}>
          퀴즈
        </button>
      </div>

      {/* Progress Bar & Day Known/Unknown Counts */}
      <div className="study-progress-card">
        <div className="study-progress-meta">
          <span className="counter-pill">
            {progressCurrent} / {words.length}
          </span>
          <div className="study-counts">
            <span className="count-pill known">알아요 {knownCount}</span>
            <span className="count-pill unknown">몰라요 {unknownCount}</span>
          </div>
        </div>
        <div className="progress-track">
          <div className="progress-fill" style={{ width: `${progressPct}%` }} />
        </div>
      </div>

      {/* Settings Row: Hide Meaning Toggle, Speed, Day Audio */}
      <div className="study-controls-bar">
        <label className="toggle-pill">
          <input
            type="checkbox"
            checked={hideMeaning}
            onChange={onToggleHideMeaning}
          />
          <span>뜻 가리기</span>
        </label>

        <div className="speed-group" role="group" aria-label="재생 속도">
          {SPEEDS.map((s) => (
            <button
              key={s}
              type="button"
              className={`btn btn-xs ${speed === s ? 'btn-primary' : 'btn-ghost'}`}
              onClick={() => onChangeSpeed(s)}
            >
              {s}x
            </button>
          ))}
        </div>

        {dayAudioUrl && onToggleDayAudio && (
          <button
            type="button"
            className="btn btn-xs btn-secondary"
            onClick={onToggleDayAudio}
          >
            {isDayAudioPlaying ? '⏸ 배경음' : '▶ 배경음'}
          </button>
        )}
      </div>

      {isCompleted ? (
        <div className="word-card flashcard-done">
          <h2>{title} 학습 완료!</h2>
          <div className="done-stats">
            <div className="done-stat known">
              <span>알아요</span>
              <strong>{knownCount}</strong>
            </div>
            <div className="done-stat unknown">
              <span>몰라요</span>
              <strong>{unknownCount}</strong>
            </div>
          </div>
          <div className="done-actions">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={restartStudy}
            >
              처음부터 다시
            </button>
            {unknownCount > 0 && onGoWrongQuiz && (
              <button
                type="button"
                className="btn btn-primary"
                onClick={onGoWrongQuiz}
              >
                오답 퀴즈 ({unknownCount})
              </button>
            )}
            <button type="button" className="btn btn-ghost" onClick={onBack}>
              목록으로
            </button>
          </div>
        </div>
      ) : (
        currentWord && (
          <>
            {/* Classcard-style Flashcard */}
            <div
              className={`word-card flashcard ${
                isDragging ? 'is-dragging' : ''
              } ${swipeHint === 'right' ? 'swipe-right' : ''} ${
                swipeHint === 'left' ? 'swipe-left' : ''
              }`}
              style={{
                transform: `translateX(${dragX}px) rotate(${dragX * 0.035}deg)`,
                opacity: exitDirection ? 0.25 : 1,
              }}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
            >
              {swipeHint && (
                <div className={`swipe-badge ${swipeHint}`}>
                  {swipeHint === 'right' ? '알아요 ✓' : '몰라요 ✕'}
                </div>
              )}

              <div className="flashcard-center">
                <h1 className="word-text">{currentWord.word}</h1>
                <button
                  type="button"
                  className="btn btn-secondary btn-xs audio-word-btn"
                  onClick={playWordAudio}
                  aria-label="단어 발음 듣기"
                >
                  {wordPlaying ? '🔊 재생 중...' : '🔊 발음 듣기'}
                </button>
              </div>

              {meaningVisible ? (
                <div className="flashcard-meaning">
                  <p className="meaning-text">{currentWord.meaning}</p>
                  {currentWord.example && (
                    <div className="flashcard-example">
                      <p className="example-text">{currentWord.example}</p>
                      {currentWord.example_ko && (
                        <p className="example-ko-text">{currentWord.example_ko}</p>
                      )}
                      <button
                        type="button"
                        className="btn btn-ghost btn-xs example-audio-btn"
                        onClick={playExampleAudio}
                      >
                        예문 듣기
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <button
                  type="button"
                  className="meaning-mask-btn"
                  onClick={() => setRevealed(true)}
                >
                  <span>탭하여 뜻 보기</span>
                </button>
              )}
            </div>

            {/* Bottom Action Buttons: 몰라요 (left) / 알아요 (right) */}
            <div className="flashcard-actions">
              <button
                type="button"
                className="btn action-unknown"
                onClick={handleMarkUnknown}
              >
                ← 몰라요
              </button>
              <button
                type="button"
                className="btn action-known"
                onClick={handleMarkKnown}
              >
                알아요 →
              </button>
            </div>

            <p className="shortcut-hint">
              스와이프 또는 <kbd>←</kbd> 몰라요 · <kbd>→</kbd> 알아요 ·{' '}
              <kbd>Space</kbd> 듣기
            </p>
          </>
        )
      )}
    </div>
  );
}
