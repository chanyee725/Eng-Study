import { useMemo, useRef, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { cn } from '@/lib/utils';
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

  // Questions are shuffled once per session. The parent may hand a new array on every render
  // (the day audio's time updates re-render the app), which must not reshuffle the quiz.
  const wordsRef = useRef(words);
  wordsRef.current = words;
  const questions = useMemo(() => {
    void sessionKey;
    return shuffle(wordsRef.current);
  }, [sessionKey]);

  const current = questions[index];

  const choices = useMemo(() => {
    if (!current || mode !== 'choice') return [];
    const pool = (allWords.length >= 4 ? allWords : wordsRef.current).filter(
      (w) => w.word.toLowerCase() !== current.word.toLowerCase(),
    );
    const distractors = shuffle(pool).slice(0, 3);
    return shuffle([current, ...distractors]);
  }, [current, mode, allWords]);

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
    setRemovedFromWrong(false);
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

  const header = (
    <div className="flex items-center justify-between gap-2">
      <Button variant="ghost" size="sm" onClick={onBack}>
        <ArrowLeft /> 목록
      </Button>
      <h2 className="truncate text-base font-semibold">{title} 퀴즈</h2>
      <Tabs value={mode} onValueChange={(v) => restart(v as QuizMode)}>
        <TabsList>
          <TabsTrigger value="choice">객관식</TabsTrigger>
          <TabsTrigger value="spelling">스펠링</TabsTrigger>
        </TabsList>
      </Tabs>
    </div>
  );

  if (words.length === 0) {
    return (
      <div className="flex flex-col gap-4">
        {header}
        <Card>
          <CardContent className="text-center text-sm text-muted-foreground">
            퀴즈를 풀 단어가 없습니다.
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      {header}

      {finished ? (
        <Card className="py-8 text-center">
          <CardContent className="flex flex-col items-center gap-4">
            <h2 className="text-xl font-semibold">퀴즈 완료!</h2>
            <p>
              정답률 <strong className="tabular-nums">{correctCount}</strong> / {questions.length} (
              {Math.round((correctCount / questions.length) * 100)}%)
            </p>
            {wrongSessionWords.length > 0 ? (
              <div className="w-full text-left">
                <p className="mb-2 text-sm text-muted-foreground">
                  틀린 단어는 오답 노트에 저장되었습니다.
                </p>
                <ul className="flex flex-col gap-1 text-sm">
                  {wrongSessionWords.map((w) => (
                    <li key={w.id}>
                      <strong>{w.word}</strong> — {w.meaning}
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <p className="text-success">모든 단어를 맞혔습니다!</p>
            )}
            <div className="flex gap-2">
              <Button variant="secondary" onClick={onBack}>
                목록으로
              </Button>
              <Button onClick={() => restart()}>다시 풀기</Button>
            </div>
          </CardContent>
        </Card>
      ) : (
        current && (
          <Card className="gap-5 py-6">
            <CardContent className="flex flex-col gap-5">
              <div className="flex items-center justify-between">
                <Badge variant="outline" className="tabular-nums">
                  문제 {index + 1} / {questions.length}
                </Badge>
                <span className="text-xs text-muted-foreground">
                  {mode === 'choice' ? '뜻 보고 단어 고르기' : '뜻 보고 스펠링 쓰기'}
                </span>
              </div>

              <p className="py-4 text-center text-3xl font-bold">{current.meaning}</p>

              {mode === 'choice' ? (
                <div className="grid grid-cols-1 gap-2">
                  {choices.map((opt) => {
                    const isTarget = opt.word.toLowerCase() === current.word.toLowerCase();
                    const isPicked = selectedChoice === opt.word;
                    return (
                      <Button
                        key={opt.id}
                        variant="outline"
                        size="lg"
                        className={cn(
                          'h-12 justify-start text-base',
                          answered && isTarget && 'border-success bg-success/10 text-success',
                          answered && !isTarget && isPicked && 'border-destructive bg-destructive/10 text-destructive',
                        )}
                        disabled={answered}
                        onClick={() => handleChoiceClick(opt.word)}
                      >
                        {opt.word}
                      </Button>
                    );
                  })}
                </div>
              ) : (
                <form className="flex gap-2" onSubmit={handleSpellingSubmit}>
                  <Input
                    value={spellingInput}
                    onChange={(e) => setSpellingInput(e.target.value)}
                    placeholder="영어 단어를 입력하세요"
                    autoFocus
                    autoComplete="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    className="h-11 text-base"
                  />
                  <Button type="submit" className="h-11">
                    {answered ? '다음' : '확인'}
                  </Button>
                </form>
              )}

              {answered && (
                <div
                  className={cn(
                    'flex flex-col gap-2 rounded-lg border p-3 text-sm',
                    isCorrect ? 'border-success/40 text-success' : 'border-destructive/40 text-destructive',
                  )}
                >
                  <p className="font-medium">
                    {isCorrect
                      ? isReviewMode
                        ? removedFromWrong
                          ? '정답입니다! 2번 연속 정답 → 오답 노트에서 제외'
                          : '정답입니다! 한 번 더 맞히면 오답 노트에서 제외'
                        : '정답입니다!'
                      : `오답입니다. 정답: ${current.word}`}
                  </p>
                  {current.example && (
                    <p className="text-muted-foreground">{current.example}</p>
                  )}
                  {current.note && <p className="text-muted-foreground">{current.note}</p>}
                  {mode === 'choice' && (
                    <Button size="sm" onClick={goNext}>
                      {index + 1 >= questions.length ? '결과 보기' : '다음 문제'}
                    </Button>
                  )}
                </div>
              )}
            </CardContent>
          </Card>
        )
      )}
    </div>
  );
}
