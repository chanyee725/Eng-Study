import { useEffect, useMemo, useRef, useState } from 'react';
import days from 'virtual:study-data';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { isMeaningCorrect, isWordCorrect, shuffle } from '@/lib/grade';
import type { QuizMode, WordItem } from './types';

const SETTINGS_KEY = 'eng-study-quiz-v1';

interface Settings {
  day: number;
  mode: QuizMode;
}

function loadSettings(): Settings {
  const fallback: Settings = { day: days[0]?.day ?? 1, mode: 'word' };
  try {
    const saved = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? '{}') as Partial<Settings>;
    return {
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
    start(days.find((d) => d.day === merged.day)?.words ?? []);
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
      <main className="p-4 text-sm text-muted-foreground">
        <p className="font-medium text-foreground">단어 파일이 없어요.</p>
        <p className="mt-2">
          <code>data/</code> 폴더에 <code>Day - 1.xlsx</code> 같은 엑셀 파일을 넣고{' '}
          <code>npm run build</code> 후 확장 프로그램을 새로고침하세요.
        </p>
      </main>
    );
  }

  return (
    <main className="flex min-h-screen flex-col gap-3 p-3 text-sm">
      <header className="flex items-center gap-2">
        <select
          aria-label="Day"
          className="h-8 rounded-md border border-input bg-background px-2 text-sm"
          value={settings.day}
          onChange={(e) => change({ day: Number(e.target.value) })}
        >
          {days.map((d) => (
            <option key={d.day} value={d.day}>
              Day {d.day} ({d.words.length})
            </option>
          ))}
        </select>
        <div className="ml-auto flex rounded-md border border-input p-0.5" role="group" aria-label="문제 방식">
          {(
            [
              ['word', '단어 → 뜻'],
              ['meaning', '뜻 → 단어'],
            ] as const
          ).map(([mode, label]) => (
            <button
              key={mode}
              type="button"
              aria-pressed={settings.mode === mode}
              onClick={() => settings.mode !== mode && change({ mode })}
              className={cn(
                'rounded px-2 py-1 text-xs transition-colors',
                settings.mode === mode
                  ? 'bg-primary text-primary-foreground'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {label}
            </button>
          ))}
        </div>
      </header>

      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <div className="h-1 flex-1 overflow-hidden rounded bg-muted">
          <div
            className="h-full bg-primary transition-[width]"
            style={{ width: `${queue.length ? (Math.min(index, queue.length) / queue.length) * 100 : 0}%` }}
          />
        </div>
        <span>
          {Math.min(index + (finished ? 0 : 1), queue.length)} / {queue.length}
        </span>
        <span className="text-success">✓ {correctCount}</span>
        <span className="text-destructive">✗ {wrong.length}</span>
      </div>

      {finished ? (
        <section className="rounded-lg border p-4 text-center">
          <p className="text-base font-semibold">
            {queue.length - wrong.length} / {queue.length} 맞음
          </p>
          {wrong.length > 0 && (
            <ul className="mt-3 space-y-1 text-left text-xs">
              {wrong.map((w) => (
                <li key={w.id} className="flex gap-2">
                  <span className="font-medium">{w.word}</span>
                  <span className="text-muted-foreground">{w.meaning}</span>
                </li>
              ))}
            </ul>
          )}
          <div className="mt-4 flex justify-center gap-2">
            {wrong.length > 0 && (
              <Button size="sm" onClick={() => start(wrong)}>
                틀린 것만 다시
              </Button>
            )}
            <Button size="sm" variant="outline" onClick={() => start(dayWords)}>
              처음부터
            </Button>
          </div>
        </section>
      ) : item ? (
        <section className="flex flex-col gap-2">
          <div className="flex min-h-24 items-center justify-center rounded-lg border bg-card px-3 py-4 text-center text-lg font-semibold break-keep">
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
              placeholder={settings.mode === 'word' ? '뜻 입력 후 Enter' : '단어 입력 후 Enter'}
              lang={settings.mode === 'word' ? 'ko' : 'en'}
              autoComplete="off"
              spellCheck={false}
              aria-invalid={result ? !result.correct : undefined}
            />
          </form>

          {result && (
            <div
              className={cn(
                'rounded-md px-3 py-2 text-xs',
                result.correct ? 'bg-success/10 text-success' : 'bg-destructive/10 text-destructive',
              )}
            >
              <p className="font-medium">{result.correct ? '정답' : result.given ? '오답' : '모름'}</p>
              <p className="mt-1 text-foreground">
                <span className="font-medium">{item.word}</span> — {item.meaning}
              </p>
              {item.note && <p className="mt-1 text-muted-foreground">{item.note}</p>}
            </div>
          )}

          <div className="flex gap-2">
            {result ? (
              <>
                {!result.correct && result.given && (
                  <Button size="sm" variant="outline" onClick={markCorrect}>
                    맞은 걸로
                  </Button>
                )}
                <Button size="sm" className="ml-auto" onClick={next}>
                  다음 (Enter)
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
                  확인 (Enter)
                </Button>
              </>
            )}
          </div>
        </section>
      ) : (
        <p className="text-muted-foreground">이 Day에는 단어가 없어요.</p>
      )}
    </main>
  );
}
