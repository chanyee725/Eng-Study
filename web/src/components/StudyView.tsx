import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, EyeOff, Pause, Play, Settings, Volume2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { cn } from '@/lib/utils';
import type { HideTarget, PlaybackSpeed, StudyMode, WordItem } from '../types';

interface StudyViewProps {
  title: string;
  words: WordItem[];
  dayAudioUrl?: string;
  isDayAudioPlaying: boolean;
  studiedSet: Set<string>;
  wrongSet: Set<string>;
  speed: PlaybackSpeed;
  hide: HideTarget;
  index: number;
  onIndexChange: (index: number) => void;
  mode: StudyMode;
  onModeChange: (mode: StudyMode) => void;
  /** Called once the learn pass reaches the end of the words */
  onLearnComplete?: () => void;
  onChangeSpeed: (speed: PlaybackSpeed) => void;
  onChangeHide: (hide: HideTarget) => void;
  onToggleDayAudio?: () => void;
  onPauseDayAudio: () => void;
  onMarkKnown: (word: WordItem) => void;
  onMarkUnknown: (word: WordItem) => void;
  onGoQuiz: () => void;
  onGoWrongQuiz?: () => void;
  onBack: () => void;
}

const SPEEDS: PlaybackSpeed[] = [0.75, 1, 1.25];
const HIDE_OPTIONS: { value: HideTarget; label: string }[] = [
  { value: 'none', label: '없음' },
  { value: 'meaning', label: '뜻' },
  { value: 'word', label: '단어' },
];
const SWIPE_THRESHOLD = 72;

export function StudyView({
  title,
  words,
  dayAudioUrl,
  isDayAudioPlaying,
  studiedSet,
  wrongSet,
  speed,
  hide,
  index,
  onIndexChange,
  mode,
  onModeChange,
  onLearnComplete,
  onChangeSpeed,
  onChangeHide,
  onToggleDayAudio,
  onPauseDayAudio,
  onMarkKnown,
  onMarkUnknown,
  onGoQuiz,
  onGoWrongQuiz,
  onBack,
}: StudyViewProps) {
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

  const learning = mode === 'learn';

  useEffect(() => {
    setRevealed(false);
  }, [index, hide]);

  useEffect(() => {
    if (learning && isCompleted) onLearnComplete?.();
  }, [learning, isCompleted, onLearnComplete]);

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
      // Learn mode: the card flies left to the next word and right back to the previous one
      const step = learning ? (direction === 'left' ? 1 : -1) : 1;
      if (learning && index + step < 0) {
        setIsDragging(false);
        setDragX(0);
        return;
      }
      if (!learning) {
        if (direction === 'right') {
          onMarkKnown(currentWord);
        } else {
          onMarkUnknown(currentWord);
        }
      }
      setExitDirection(direction);
      setIsDragging(false);
      setDragX(direction === 'right' ? 280 : -280);

      if (advanceTimerRef.current !== null) {
        window.clearTimeout(advanceTimerRef.current);
      }
      advanceTimerRef.current = window.setTimeout(() => {
        onIndexChange(index + step);
        setRevealed(false);
        setDragX(0);
        setExitDirection(null);
      }, 150);
    },
    [currentWord, exitDirection, index, learning, onIndexChange, onMarkKnown, onMarkUnknown],
  );

  const handleMarkKnown = useCallback(() => {
    commitChoice('right');
  }, [commitChoice]);

  const handleMarkUnknown = useCallback(() => {
    commitChoice('left');
  }, [commitChoice]);

  const goNext = useCallback(() => commitChoice('left'), [commitChoice]);
  const goPrev = useCallback(() => commitChoice('right'), [commitChoice]);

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
      } else if (e.key === 'Enter') {
        if (!currentWord || hide === 'none') return;
        // Let Enter still press a focused button (reveal, mode tabs, …)
        if ((e.target as HTMLElement | null)?.closest('button, [role="tab"]')) return;
        e.preventDefault();
        setRevealed((r) => !r);
      } else if (e.key === 'h' || e.key === 'H') {
        if (e.metaKey || e.ctrlKey || e.altKey) return;
        e.preventDefault();
        const i = HIDE_OPTIONS.findIndex((o) => o.value === hide);
        onChangeHide(HIDE_OPTIONS[(i + 1) % HIDE_OPTIONS.length].value);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        if (learning) goPrev();
        else handleMarkUnknown();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        if (learning) goNext();
        else handleMarkKnown();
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
    learning,
    goNext,
    goPrev,
    hide,
    onChangeHide,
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
    onIndexChange(0);
    setRevealed(false);
    setDragX(0);
    setIsDragging(false);
    setExitDirection(null);
  };

  const topBar = (
    <div className="flex items-center justify-between gap-2">
      <Button variant="ghost" size="sm" onClick={onBack}>
        <ArrowLeft /> 목록
      </Button>
      <h2 className="truncate text-base font-semibold">{title}</h2>
      <div className="flex items-center gap-1">
        <Sheet>
          <SheetTrigger asChild>
            <Button variant="ghost" size="icon" aria-label="학습 설정">
              <Settings />
            </Button>
          </SheetTrigger>
          <SheetContent side="bottom" className="mx-auto max-w-xl rounded-t-xl">
            <SheetHeader>
              <SheetTitle>학습 설정</SheetTitle>
              <SheetDescription>발음 재생 속도를 바꿉니다.</SheetDescription>
            </SheetHeader>
            <div className="flex flex-col gap-4 px-4 pb-6">
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium">재생 속도</span>
                <Tabs
                  value={String(speed)}
                  onValueChange={(v) => onChangeSpeed(Number(v) as PlaybackSpeed)}
                >
                  <TabsList>
                    {SPEEDS.map((sp) => (
                      <TabsTrigger key={sp} value={String(sp)}>
                        {sp}x
                      </TabsTrigger>
                    ))}
                  </TabsList>
                </Tabs>
              </div>
              {dayAudioUrl && onToggleDayAudio && (
                <Button variant="outline" onClick={onToggleDayAudio}>
                  {isDayAudioPlaying ? <Pause /> : <Play />}
                  {isDayAudioPlaying ? '배경음 일시정지' : '배경음 재생'}
                </Button>
              )}
            </div>
          </SheetContent>
        </Sheet>
        <Button variant="secondary" size="sm" onClick={onGoQuiz}>
          퀴즈
        </Button>
      </div>
    </div>
  );

  if (words.length === 0) {
    return (
      <div className="flex flex-col gap-4">
        {topBar}
        <Card>
          <CardContent className="text-center text-sm text-muted-foreground">
            학습할 단어가 없습니다.
          </CardContent>
        </Card>
      </div>
    );
  }

  const progressCurrent = isCompleted ? words.length : index + 1;
  const progressPct = Math.round((progressCurrent / words.length) * 100);
  const swipeHint = dragX > 24 ? 'right' : dragX < -24 ? 'left' : null;
  const meaningVisible = hide !== 'meaning' || revealed;
  const wordVisible = hide !== 'word' || revealed;

  return (
    <div className="flex flex-col gap-3">
      {topBar}

      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between text-sm">
          <span className="font-medium tabular-nums">
            {progressCurrent} / {words.length}
          </span>
          <Tabs value={mode} onValueChange={(v) => onModeChange(v as StudyMode)}>
            <TabsList>
              <TabsTrigger value="learn">학습</TabsTrigger>
              <TabsTrigger value="check">체크</TabsTrigger>
            </TabsList>
          </Tabs>
        </div>
        {!learning && (
          <div className="flex justify-end gap-1.5">
            <Badge variant="outline" className="border-success/40 text-success">
              알아요 {knownCount}
            </Badge>
            <Badge variant="outline" className="border-destructive/40 text-destructive">
              몰라요 {unknownCount}
            </Badge>
          </div>
        )}
        <Progress value={progressPct} />
        <div className="flex items-center justify-between text-sm">
          <span className="text-muted-foreground">가리기</span>
          <Tabs value={hide} onValueChange={(v) => onChangeHide(v as HideTarget)}>
            <TabsList aria-label="가리기">
              {HIDE_OPTIONS.map((o) => (
                <TabsTrigger key={o.value} value={o.value} className="px-3">
                  {o.label}
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
        </div>
      </div>

      {isCompleted && learning ? (
        <Card className="items-center py-8 text-center">
          <CardContent className="flex flex-col items-center gap-5">
            <h2 className="text-xl font-semibold">{title} 한 바퀴 다 봤어요!</h2>
            <p className="text-sm text-muted-foreground">
              이제 알아요 / 몰라요로 얼마나 외웠는지 체크해 보세요.
            </p>
            <div className="flex flex-wrap justify-center gap-2">
              <Button onClick={() => onModeChange('check')}>알아요 · 몰라요 체크 시작</Button>
              <Button variant="secondary" onClick={restartStudy}>
                한 번 더 보기
              </Button>
              <Button variant="ghost" onClick={onBack}>
                목록으로
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : isCompleted ? (
        <Card className="items-center py-8 text-center">
          <CardContent className="flex flex-col items-center gap-5">
            <h2 className="text-xl font-semibold">{title} 학습 완료!</h2>
            <div className="flex gap-3">
              <div className="rounded-lg bg-muted px-5 py-3 text-success">
                <p className="text-xs">알아요</p>
                <p className="text-2xl font-semibold tabular-nums">{knownCount}</p>
              </div>
              <div className="rounded-lg bg-muted px-5 py-3 text-destructive">
                <p className="text-xs">몰라요</p>
                <p className="text-2xl font-semibold tabular-nums">{unknownCount}</p>
              </div>
            </div>
            <div className="flex flex-wrap justify-center gap-2">
              <Button variant="secondary" onClick={restartStudy}>
                처음부터 다시
              </Button>
              {unknownCount > 0 && onGoWrongQuiz && (
                <Button onClick={onGoWrongQuiz}>오답 퀴즈 ({unknownCount})</Button>
              )}
              <Button variant="ghost" onClick={onBack}>
                목록으로
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : (
        currentWord && (
          <>
            <Card
              className={cn(
                'relative min-h-[22rem] touch-pan-y select-none justify-center gap-6 py-8 text-center',
                !isDragging && 'transition-[transform,opacity] duration-200',
                !learning && swipeHint === 'right' && 'ring-2 ring-success',
                !learning && swipeHint === 'left' && 'ring-2 ring-destructive',
                learning && swipeHint && 'ring-2 ring-primary',
              )}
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
                <Badge
                  className={cn(
                    'absolute top-3',
                    learning
                      ? swipeHint === 'right'
                        ? 'right-3 bg-primary text-primary-foreground'
                        : 'left-3 bg-primary text-primary-foreground'
                      : swipeHint === 'right'
                        ? 'right-3 bg-success text-background'
                        : 'left-3 bg-destructive text-background',
                  )}
                >
                  {learning
                    ? swipeHint === 'right'
                      ? '이전'
                      : '다음'
                    : swipeHint === 'right'
                      ? '알아요'
                      : '몰라요'}
                </Badge>
              )}

              <CardContent className="flex flex-col items-center gap-3">
                {wordVisible ? (
                  <h1 className="break-words text-5xl font-bold tracking-tight">
                    {currentWord.word}
                  </h1>
                ) : (
                  <Button
                    variant="outline"
                    className="h-16 w-full border-dashed text-muted-foreground"
                    onClick={() => setRevealed(true)}
                  >
                    탭하여 단어 보기
                  </Button>
                )}
                <Button
                  variant="ghost"
                  size="sm"
                  className="text-muted-foreground"
                  onClick={playWordAudio}
                  aria-label="단어 발음 듣기"
                >
                  <Volume2 />
                  {wordPlaying ? '재생 중...' : '발음 듣기'}
                </Button>
              </CardContent>

              <CardContent className="flex flex-col items-center gap-3">
                {meaningVisible ? (
                  <>
                    <p className="text-2xl font-semibold">{currentWord.meaning}</p>
                    {currentWord.note && wordVisible && (
                      <p className="text-sm text-muted-foreground">{currentWord.note}</p>
                    )}
                    {currentWord.example && (
                      <div className="flex flex-col items-center gap-1 text-sm text-muted-foreground">
                        {/* The English example gives the hidden word away, so it waits for the reveal */}
                        {wordVisible && <p>{currentWord.example}</p>}
                        {currentWord.example_ko && (
                          <p className="text-xs">{currentWord.example_ko}</p>
                        )}
                        {wordVisible && (
                          <Button variant="ghost" size="xs" onClick={playExampleAudio}>
                            예문 듣기
                          </Button>
                        )}
                      </div>
                    )}
                    {hide !== 'none' && revealed && (
                      <Button
                        variant="ghost"
                        size="xs"
                        className="text-muted-foreground"
                        onClick={() => setRevealed(false)}
                      >
                        <EyeOff /> 다시 가리기
                      </Button>
                    )}
                  </>
                ) : (
                  <Button
                    variant="outline"
                    className="h-16 w-full border-dashed text-muted-foreground"
                    onClick={() => setRevealed(true)}
                  >
                    탭하여 뜻 보기
                  </Button>
                )}
              </CardContent>
            </Card>

            {learning ? (
              <div className="grid grid-cols-2 gap-3">
                <Button
                  variant="outline"
                  size="lg"
                  className="h-14 text-base"
                  disabled={index === 0}
                  onClick={goPrev}
                >
                  <ArrowLeft /> 이전
                </Button>
                <Button size="lg" className="h-14 text-base" onClick={goNext}>
                  다음 <ArrowRight />
                </Button>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3">
                <Button
                  variant="outline"
                  size="lg"
                  className="h-14 border-destructive/40 text-base text-destructive hover:text-destructive"
                  onClick={handleMarkUnknown}
                >
                  <ArrowLeft /> 몰라요
                </Button>
                <Button
                  variant="outline"
                  size="lg"
                  className="h-14 border-success/40 text-base text-success hover:text-success"
                  onClick={handleMarkKnown}
                >
                  알아요 <ArrowRight />
                </Button>
              </div>
            )}

            <p className="hidden text-center text-xs text-muted-foreground md:block">
              {learning ? (
                <>
                  <kbd>←</kbd> 이전 · <kbd>→</kbd> 다음 · <kbd>Space</kbd> 듣기
                  {hide !== 'none' && (
                    <>
                      {' '}
                      · <kbd>Enter</kbd> 보기
                    </>
                  )}{' '}
                  · <kbd>H</kbd> 가리기 전환
                </>
              ) : (
                <>
                  <kbd>←</kbd> 몰라요 · <kbd>→</kbd> 알아요 · <kbd>Space</kbd> 듣기
                  {hide !== 'none' && (
                    <>
                      {' '}
                      · <kbd>Enter</kbd> 보기
                    </>
                  )}{' '}
                  · <kbd>H</kbd> 가리기 전환
                </>
              )}
            </p>
            <p className="text-center text-xs text-muted-foreground md:hidden">
              {learning ? '카드를 왼쪽으로 밀면 다음 단어예요' : '카드를 좌우로 밀어 넘기세요'}
            </p>
          </>
        )
      )}
    </div>
  );
}
