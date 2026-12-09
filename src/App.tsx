import { useEffect, useMemo, useRef, useState } from 'react';
import days from 'virtual:study-data';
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
import { isMeaningCorrect, isWordCorrect, shuffle } from '@/lib/grade';
import type { QuizMode, View, WordItem } from './types';

const SETTINGS_KEY = 'eng-study-quiz-v1';

interface Settings {
  view: View;
  day: number;
  mode: QuizMode;
}

function loadSettings(): Settings {
  const fallback: Settings = { view: 'study', day: days[0]?.day ?? 1, mode: 'word' };
  try {
    const saved = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? '{}') as Partial<Settings>;
    return {
      view: saved.view === 'test' ? 'test' : 'study',
      day: days.some((d) => d.day === saved.day) ? saved.day! : fallback.day,
      mode: saved.mode === 'meaning' ? 'meaning' : 'word',
    };
  } catch {
    return fallback;
  }
}

interface Result {
  correct: boolean;
  given: string;
}

export default function App() {
  const [settings, setSettings] = useState(loadSettings);
  const dayWords = useMemo(
    () => days.find((d) => d.day === settings.day)?.words ?? [],
    [settings.day],
  );

  const [queue, setQueue] = useState<WordItem[]>(() => shuffle(dayWords));
  const [index, setIndex] = useState(0);
  const [answer, setAnswer] = useState('');
  const [result, setResult] = useState<Result | null>(null);
  const [wrong, setWrong] = useState<WordItem[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  }, [settings]);

  const start = (items: WordItem[]) => {
    setQueue(shuffle(items));
    setIndex(0);
    setAnswer('');
    setResult(null);
    setWrong([]);
    requestAnimationFrame(() => inputRef.current?.focus());
  };

  const change = (next: Partial<Settings>) => {
    const merged = { ...settings, ...next };
    setSettings(merged);
    // Switching between 암기 and 시험 keeps the test where it was
    if (merged.day !== settings.day || merged.mode !== settings.mode) {
      start(days.find((d) => d.day === merged.day)?.words ?? []);
    }
  };

  const item = queue[index];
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
    setWrong((w) => w.filter((x) => x.id !== item.id));
    next();
  };

  if (days.length === 0) {
    return (
      <main className="p-3">
        <Card className="gap-2 py-4">
          <CardHeader className="px-4">
            <CardTitle>단어 파일이 없어요</CardTitle>
            <CardDescription>
              <code>data/</code> 폴더에 <code>Day - 1.xlsx</code> 같은 엑셀 파일을 넣고{' '}
              <code>npm run build</code> 후 확장 프로그램을 새로고침하세요.
            </CardDescription>
          </CardHeader>
        </Card>
      </main>
    );
  }

  const shown = Math.min(index + (finished ? 0 : 1), queue.length);

  return (
    <main className="flex min-h-screen flex-col gap-3 p-3 text-sm">
      <Tabs value={settings.view} onValueChange={(v) => change({ view: v as View })}>
        <TabsList className="w-full">
          <TabsTrigger value="study">암기</TabsTrigger>
          <TabsTrigger value="test">시험</TabsTrigger>
        </TabsList>
      </Tabs>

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
        {settings.view === 'test' && (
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
        <WordList words={dayWords} />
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
                    {wrong.map((w) => (
                      <li key={w.id} className="flex gap-2 px-3 py-2">
                        <span className="font-medium">{w.word}</span>
                        <span className="text-muted-foreground">{w.meaning}</span>
                      </li>
                    ))}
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
                    <p
                      className={cn(
                        'font-medium',
                        result.correct ? 'text-success' : 'text-destructive',
                      )}
                    >
                      {result.correct ? '정답' : result.given ? '오답' : '모름'}
                    </p>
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
    </main>
  );
}

function WordList({ words }: { words: WordItem[] }) {
  if (words.length === 0) {
    return <p className="text-muted-foreground">이 Day에는 단어가 없어요.</p>;
  }
  return (
    <Card className="gap-0 py-0">
      <ol className="divide-y">
        {words.map((w, i) => (
          <li key={w.id} className="flex gap-3 px-4 py-2.5">
            <span className="w-6 shrink-0 pt-px text-right text-xs text-muted-foreground tabular-nums">
              {i + 1}
            </span>
            <div className="min-w-0 flex-1">
              <p className="font-medium">{w.word}</p>
              <p className="text-muted-foreground break-keep">{w.meaning}</p>
              {w.note && <p className="mt-0.5 text-xs text-muted-foreground/70">{w.note}</p>}
            </div>
          </li>
        ))}
      </ol>
    </Card>
  );
}
