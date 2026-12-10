import { useState, type ReactNode } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Progress } from '@/components/ui/progress';
import { cn } from '@/lib/utils';
import type { DayData } from '../types';

interface DayListProps {
  days: DayData[];
  studiedSet: Set<string>;
  wrongByDay: Record<string, string[]>;
  /** Shown instead of the day cards when there are no words (loading, not connected, error) */
  emptyState?: ReactNode;
  onSelectDay: (day: number, mode: 'study' | 'quiz' | 'wrong-quiz') => void;
  onStartWrongReview: (mode: 'study' | 'quiz') => void;
  onResetProgress: () => void;
}

export function DayList({
  days,
  studiedSet,
  wrongByDay,
  emptyState,
  onSelectDay,
  onStartWrongReview,
  onResetProgress,
}: DayListProps) {
  const totalWords = days.reduce((sum, d) => sum + d.words.length, 0);
  const totalStudied = days.reduce(
    (sum, d) => sum + d.words.filter((w) => studiedSet.has(w.id)).length,
    0,
  );
  const wrongCount = Object.values(wrongByDay).reduce(
    (sum, ids) => sum + ids.length,
    0,
  );

  const [confirmReset, setConfirmReset] = useState(false);

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardContent className="flex flex-col gap-3">
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-lg bg-muted px-3 py-2">
              <p className="text-xs text-muted-foreground">전체 학습</p>
              <p className="text-lg font-semibold tabular-nums">
                {totalStudied} / {totalWords}
              </p>
            </div>
            <div className="rounded-lg bg-muted px-3 py-2">
              <p className="text-xs text-muted-foreground">오답 노트</p>
              <p className="text-lg font-semibold tabular-nums">{wrongCount}단어</p>
            </div>
          </div>
          {(wrongCount > 0 || totalStudied > 0) && (
            <div className="flex flex-wrap gap-2">
              {wrongCount > 0 && (
                <>
                  <Button size="sm" onClick={() => onStartWrongReview('study')}>
                    오답 복습
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => onStartWrongReview('quiz')}
                  >
                    오답 퀴즈
                  </Button>
                </>
              )}
              <Button
                size="sm"
                variant="ghost"
                className="ml-auto text-muted-foreground"
                onClick={() => setConfirmReset(true)}
              >
                진도 초기화
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      {totalWords === 0 && emptyState}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {days.map((d) => {
          const count = d.words.length;
          const studied = d.words.filter((w) => studiedSet.has(w.id)).length;
          const wrongInDay = (wrongByDay[String(d.day)] ?? []).length;
          const pct = count > 0 ? Math.round((studied / count) * 100) : 0;

          return (
            <Card key={d.day} className={cn('gap-3 py-4', count === 0 && 'opacity-60')}>
              <CardContent className="flex flex-col gap-3 px-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold">Day {String(d.day).padStart(2, '0')}</span>
                  <div className="flex items-center gap-1.5">
                    {wrongInDay > 0 && <Badge variant="destructive">오답 {wrongInDay}</Badge>}
                  </div>
                </div>

                <div className="flex flex-col gap-1.5">
                  <Progress value={pct} />
                  <div className="flex justify-between text-xs tabular-nums text-muted-foreground">
                    <span>{count > 0 ? `${studied} / ${count} 단어` : '단어 없음'}</span>
                    <span>{count > 0 ? `${pct}%` : '-'}</span>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <Button disabled={count === 0} onClick={() => onSelectDay(d.day, 'study')}>
                    학습
                  </Button>
                  <Button
                    variant="secondary"
                    disabled={count === 0}
                    onClick={() => onSelectDay(d.day, 'quiz')}
                  >
                    퀴즈
                  </Button>
                </div>
                {wrongInDay > 0 && (
                  <Button variant="outline" onClick={() => onSelectDay(d.day, 'wrong-quiz')}>
                    오답 퀴즈 ({wrongInDay})
                  </Button>
                )}
              </CardContent>
            </Card>
          );
        })}
      </div>

      <Dialog open={confirmReset} onOpenChange={setConfirmReset}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>진도를 초기화할까요?</DialogTitle>
            <DialogDescription>
              학습 진도가 사라집니다. 오답 노트(시트의 노란색 행)는 그대로 남아요.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setConfirmReset(false)}>
              취소
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                setConfirmReset(false);
                onResetProgress();
              }}
            >
              초기화
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
