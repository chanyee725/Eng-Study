import { useMemo, useState } from 'react';
import type { WordItem } from '../types';

type QuizMode = 'choice' | 'spelling';

interface QuizViewProps {
  title: string;
  words: WordItem[];
  allWords: WordItem[];
  isReviewMode: boolean;
  onRecordWrong: (id: string) => void;
  onRecordStudied: (id: string) => void;
  /** Wrong-quiz only: returns true when this correct answer removed the word from the wrong list */
  onReviewCorrect: (id: string) => boolean;
  onBack: () => void;
}

function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function QuizView({
  title,
  words,
  allWords,
  isReviewMode,
  onRecordWrong,
  onRecordStudied,
  onReviewCorrect,
  onBack,
}: QuizViewProps) {
  const [mode, setMode] = useState<QuizMode>('choice');
  const [sessionKey, setSessionKey] = useState(0);
  const [index, setIndex] = useState(0);
  const [selectedChoice, setSelectedChoice] = useState<string | null>(null);
  const [spellingInput, setSpellingInput] = useState('');
  const [answered, setAnswered] = useState(false);
  const [isCorrect, setIsCorrect] = useState(false);
  const [removedFromWrong, setRemovedFromWrong] = useState(false);
  const [correctCount, setCorrectCount] = useState(0);
  const [wrongSessionWords, setWrongSessionWords] = useState<WordItem[]>([]);
  const [finished, setFinished] = useState(false);

  const questions = useMemo(() => {
    void sessionKey;
    return shuffle(words);
  }, [words, sessionKey]);

  const current = questions[index];

  const choices = useMemo(() => {
    if (!current || mode !== 'choice') return [];
    const pool = (allWords.length >= 4 ? allWords : words).filter(
      (w) => w.word.toLowerCase() !== current.word.toLowerCase(),
    );
    const distractors = shuffle(pool).slice(0, 3);
    return shuffle([current, ...distractors]);
  }, [current, mode, allWords, words]);

  const restart = (nextMode?: QuizMode) => {
    if (nextMode) setMode(nextMode);
    setSessionKey((k) => k + 1);
    setIndex(0);
    setSelectedChoice(null);
    setSpellingInput('');
    setAnswered(false);
    setIsCorrect(false);
    setCorrectCount(0);
    setWrongSessionWords([]);
    setFinished(false);
  };

  const handleAnswer = (correct: boolean) => {
    if (!current || answered) return;
    setAnswered(true);
    setIsCorrect(correct);

    if (correct) {
      setCorrectCount((c) => c + 1);
      onRecordStudied(current.id);
      if (isReviewMode) {
        setRemovedFromWrong(onReviewCorrect(current.id));
      }
    } else {
      setWrongSessionWords((prev) => [...prev, current]);
      onRecordWrong(current.id);
    }
  };

  const handleChoiceClick = (wordText: string) => {
    if (answered || !current) return;
    setSelectedChoice(wordText);
    handleAnswer(wordText.toLowerCase() === current.word.toLowerCase());
  };

  const handleSpellingSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!current) return;
    if (answered) {
      goNext();
      return;
    }
    const normalized = spellingInput.trim().toLowerCase();
    if (!normalized) return;
    handleAnswer(normalized === current.word.trim().toLowerCase());
  };

  const goNext = () => {
    if (index + 1 >= questions.length) {
      setFinished(true);
    } else {
      setIndex((i) => i + 1);
      setSelectedChoice(null);
      setSpellingInput('');
      setAnswered(false);
      setIsCorrect(false);
      setRemovedFromWrong(false);
    }
  };

  if (words.length === 0) {
    return (
      <div className="container">
        <div className="view-header">
          <button type="button" className="btn btn-ghost" onClick={onBack}>
            ← 목록으로
          </button>
          <h2>{title} 퀴즈</h2>
        </div>
        <div className="empty-banner">퀴즈를 풀 단어가 없습니다.</div>
      </div>
    );
  }

  return (
    <div className="container study-container">
      <div className="view-header">
        <button type="button" className="btn btn-ghost" onClick={onBack}>
          ← 목록으로
        </button>
        <h2>{title} 퀴즈</h2>
        <div className="mode-toggle">
          <button
            type="button"
            className={`btn btn-xs ${mode === 'choice' ? 'btn-primary' : 'btn-ghost'}`}
            onClick={() => restart('choice')}
          >
            객관식
          </button>
          <button
            type="button"
            className={`btn btn-xs ${mode === 'spelling' ? 'btn-primary' : 'btn-ghost'}`}
            onClick={() => restart('spelling')}
          >
            스펠링
          </button>
        </div>
      </div>

      {finished ? (
        <div className="word-card quiz-result">
          <h2>퀴즈 완료!</h2>
          <p className="result-score">
            정답률: <strong>{correctCount}</strong> / {questions.length} (
            {Math.round((correctCount / questions.length) * 100)}%)
          </p>
          {wrongSessionWords.length > 0 ? (
            <div className="wrong-summary">
              <p className="muted">틀린 단어는 오답 노트에 저장되었습니다.</p>
              <ul className="wrong-list">
                {wrongSessionWords.map((w) => (
                  <li key={w.id}>
                    <strong>{w.word}</strong> — {w.meaning}
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <p className="success-text">모든 단어를 맞혔습니다!</p>
          )}
          <div className="card-nav">
            <button type="button" className="btn btn-secondary" onClick={onBack}>
              목록으로
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => restart()}
            >
              다시 풀기
            </button>
          </div>
        </div>
      ) : (
        current && (
          <div className="word-card">
            <div className="word-card-top">
              <span className="counter-pill">
                문제 {index + 1} / {questions.length}
              </span>
              <span className="muted-label">
                {mode === 'choice' ? '뜻 보고 단어 고르기' : '뜻 보고 스펠링 쓰기'}
              </span>
            </div>

            <div className="quiz-prompt">
              <p className="meaning-text">{current.meaning}</p>
            </div>

            {mode === 'choice' ? (
              <div className="choice-grid">
                {choices.map((opt) => {
                  const isTarget =
                    opt.word.toLowerCase() === current.word.toLowerCase();
                  const isPicked = selectedChoice === opt.word;
                  let cls = 'choice-btn';
                  if (answered) {
                    if (isTarget) cls += ' choice-correct';
                    else if (isPicked) cls += ' choice-wrong';
                  }
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      className={cls}
                      disabled={answered}
                      onClick={() => handleChoiceClick(opt.word)}
                    >
                      {opt.word}
                    </button>
                  );
                })}
              </div>
            ) : (
              <form className="spelling-form" onSubmit={handleSpellingSubmit}>
                <input
                  type="text"
                  className="spelling-input"
                  value={spellingInput}
                  onChange={(e) => setSpellingInput(e.target.value)}
                  placeholder="영어 단어를 입력하세요"
                  autoFocus
                  autoComplete="off"
                  autoCapitalize="none"
                  spellCheck={false}
                />
                <button type="submit" className="btn btn-primary">
                  {answered ? '다음 문제 →' : '확인'}
                </button>
              </form>
            )}

            {answered && (
              <div
                className={`quiz-feedback ${isCorrect ? 'feedback-ok' : 'feedback-err'}`}
              >
                <p>
                  {isCorrect
                    ? isReviewMode
                      ? (removedFromWrong
                        ? '정답입니다! 2번 연속 정답 → 오답 노트에서 제외'
                        : '정답입니다! 한 번 더 맞히면 오답 노트에서 제외')
                      : '정답입니다!'
                    : `오답입니다. 정답: ${current.word}`}
                </p>
                {current.example && (
                  <p className="example-text">{current.example}</p>
                )}
                {mode === 'choice' && (
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={goNext}
                  >
                    {index + 1 >= questions.length ? '결과 보기' : '다음 문제 →'}
                  </button>
                )}
              </div>
            )}
          </div>
        )
      )}
    </div>
  );
}
