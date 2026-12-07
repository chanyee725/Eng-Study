import { useCallback, useEffect, useRef, useState } from 'react';
import type { PlaybackSpeed, WordItem } from '../types';

interface StudyViewProps {
  title: string;
  words: WordItem[];
  dayAudioUrl?: string;
  studiedSet: Set<string>;
  wrongSet: Set<string>;
  speed: PlaybackSpeed;
  onChangeSpeed: (speed: PlaybackSpeed) => void;
  onToggleStudied: (id: string) => void;
  onToggleWrong: (id: string) => void;
  onGoQuiz: () => void;
  onBack: () => void;
}

const SPEEDS: PlaybackSpeed[] = [0.75, 1, 1.25];

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function StudyView({
  title,
  words,
  dayAudioUrl,
  studiedSet,
  wrongSet,
  speed,
  onChangeSpeed,
  onToggleStudied,
  onToggleWrong,
  onGoQuiz,
  onBack,
}: StudyViewProps) {
  const [index, setIndex] = useState(0);
  const [showMeaning, setShowMeaning] = useState(false);

  // Per-word audio ref
  const wordAudioRef = useRef<HTMLAudioElement | null>(null);
  const [wordPlaying, setWordPlaying] = useState(false);

  // Whole-day track audio ref & state
  const dayAudioRef = useRef<HTMLAudioElement | null>(null);
  const [dayPlaying, setDayPlaying] = useState(false);
  const [dayCurrent, setDayCurrent] = useState(0);
  const [dayDuration, setDayDuration] = useState(0);

  const safeIndex = Math.min(index, Math.max(0, words.length - 1));
  const currentWord = words[safeIndex];

  useEffect(() => {
    setIndex(0);
    setShowMeaning(false);
  }, [title]);

  useEffect(() => {
    if (wordAudioRef.current) {
      wordAudioRef.current.playbackRate = speed;
    }
    if (dayAudioRef.current) {
      dayAudioRef.current.playbackRate = speed;
    }
  }, [speed]);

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
    if (dayAudioRef.current && !dayAudioRef.current.paused) {
      dayAudioRef.current.pause();
    }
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
  }, [currentWord, speed, speakText]);

  const playExampleAudio = useCallback(() => {
    if (!currentWord?.example) return;
    if (dayAudioRef.current && !dayAudioRef.current.paused) {
      dayAudioRef.current.pause();
    }
    speakText(currentWord.example);
  }, [currentWord, speakText]);

  const toggleDayAudio = useCallback(() => {
    const audio = dayAudioRef.current;
    if (!audio) return;
    if (audio.paused) {
      audio.playbackRate = speed;
      void audio.play().catch(() => setDayPlaying(false));
    } else {
      audio.pause();
    }
  }, [speed]);

  const handlePlayShortcut = useCallback(() => {
    if (currentWord) {
      playWordAudio();
    } else if (dayAudioUrl) {
      toggleDayAudio();
    }
  }, [currentWord, dayAudioUrl, playWordAudio, toggleDayAudio]);

  const goPrev = useCallback(() => {
    setIndex((i) => Math.max(0, i - 1));
    setShowMeaning(false);
  }, []);

  const goNext = useCallback(() => {
    setIndex((i) => Math.min(words.length - 1, i + 1));
    setShowMeaning(false);
  }, [words.length]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (e.code === 'Space') {
        e.preventDefault();
        handlePlayShortcut();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        goPrev();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        goNext();
      } else if (e.key === 'Enter') {
        if (tag === 'BUTTON') return;
        e.preventDefault();
        setShowMeaning((prev) => !prev);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [goNext, goPrev, handlePlayShortcut]);

  useEffect(() => {
    return () => {
      wordAudioRef.current?.pause();
    };
  }, []);

  if (!currentWord) {
    return (
      <div className="container">
        <div className="view-header">
          <button type="button" className="btn btn-ghost" onClick={onBack}>
            ← 목록으로
          </button>
          <h2>{title}</h2>
        </div>
        <div className="empty-banner">학습할 단어가 없습니다.</div>
      </div>
    );
  }

  const isStudied = studiedSet.has(currentWord.id);
  const isWrong = wrongSet.has(currentWord.id);

  return (
    <div className="container study-container">
      <div className="view-header">
        <button type="button" className="btn btn-ghost" onClick={onBack}>
          ← 목록으로
        </button>
        <h2>{title}</h2>
        <button type="button" className="btn btn-secondary btn-sm" onClick={onGoQuiz}>
          퀴즈 풀기
        </button>
      </div>

      {/* Speed & Day Track Player */}
      <div className="audio-panel">
        <div className="speed-group" role="group" aria-label="재생 속도">
          <span className="muted-label">속도</span>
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

        {dayAudioUrl && (
          <div className="day-player">
            <audio
              ref={dayAudioRef}
              src={dayAudioUrl}
              onPlay={() => setDayPlaying(true)}
              onPause={() => setDayPlaying(false)}
              onEnded={() => setDayPlaying(false)}
              onTimeUpdate={(e) => setDayCurrent(e.currentTarget.currentTime)}
              onLoadedMetadata={(e) => {
                setDayDuration(e.currentTarget.duration);
                e.currentTarget.playbackRate = speed;
              }}
            />
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={toggleDayAudio}
            >
              {dayPlaying ? '일시정지' : '전체 음원'}
            </button>
            <input
              type="range"
              className="seek-bar"
              min={0}
              max={dayDuration || 0}
              step={0.1}
              value={dayCurrent}
              aria-label="음원 위치 탐색"
              onChange={(e) => {
                const t = Number(e.target.value);
                setDayCurrent(t);
                if (dayAudioRef.current) {
                  dayAudioRef.current.currentTime = t;
                }
              }}
            />
            <span className="time-label">
              {formatTime(dayCurrent)} / {formatTime(dayDuration)}
            </span>
          </div>
        )}
      </div>

      {/* Word Card */}
      <div className="word-card">
        <div className="word-card-top">
          <span className="counter-pill">
            {safeIndex + 1} / {words.length}
          </span>
          <div className="card-status-btns">
            <button
              type="button"
              className={`btn btn-xs ${isStudied ? 'btn-success' : 'btn-ghost'}`}
              onClick={() => onToggleStudied(currentWord.id)}
            >
              {isStudied ? '암기 완료 ✓' : '암기 체크'}
            </button>
            <button
              type="button"
              className={`btn btn-xs ${isWrong ? 'btn-warn' : 'btn-ghost'}`}
              onClick={() => onToggleWrong(currentWord.id)}
            >
              {isWrong ? '오답 등록됨' : '오답 추가'}
            </button>
          </div>
        </div>

        <div className="word-main">
          <h1 className="word-text">{currentWord.word}</h1>
          <button
            type="button"
            className="btn btn-secondary btn-sm audio-word-btn"
            onClick={playWordAudio}
          >
            {wordPlaying ? '재생 중...' : '단어 듣기 (Space)'}
          </button>
        </div>

        <div className="meaning-box">
          {showMeaning ? (
            <>
              <p className="meaning-text">{currentWord.meaning}</p>
              {currentWord.example && (
                <>
                  <p className="example-text">{currentWord.example}</p>
                  {currentWord.example_ko && (
                    <p className="example-ko-text">{currentWord.example_ko}</p>
                  )}
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm audio-word-btn"
                    onClick={playExampleAudio}
                  >
                    예문 듣기
                  </button>
                </>
              )}
            </>
          ) : (
            <button
              type="button"
              className="btn btn-ghost reveal-btn"
              onClick={() => setShowMeaning(true)}
            >
              뜻 & 예문 보기 (Enter)
            </button>
          )}
        </div>

        {showMeaning && (
          <button
            type="button"
            className="btn btn-ghost btn-xs hide-btn"
            onClick={() => setShowMeaning(false)}
          >
            뜻 숨기기 (Enter)
          </button>
        )}
      </div>

      {/* Navigation */}
      <div className="card-nav">
        <button
          type="button"
          className="btn btn-secondary"
          disabled={safeIndex === 0}
          onClick={goPrev}
        >
          ← 이전
        </button>
        <button
          type="button"
          className="btn btn-primary"
          disabled={safeIndex >= words.length - 1}
          onClick={goNext}
        >
          다음 →
        </button>
      </div>

      <p className="shortcut-hint">
        단축키: <kbd>Space</kbd> 듣기 · <kbd>Enter</kbd> 뜻 보기/숨기기 ·{' '}
        <kbd>←</kbd> <kbd>→</kbd> 이전/다음
      </p>
    </div>
  );
}
