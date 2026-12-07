import { Pause, Play, SkipBack, SkipForward } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { PlaybackSpeed } from '../types';

interface BottomPlayerBarProps {
  activeDay: number;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  /** Audio failed to load or has no finite duration */
  unavailable?: boolean;
  speed: PlaybackSpeed;
  hasPrevDay: boolean;
  hasNextDay: boolean;
  onTogglePlay: () => void;
  onPrevDay: () => void;
  onNextDay: () => void;
  onSeek: (time: number) => void;
  onCycleSpeed: () => void;
  onOpenDay: (day: number) => void;
}

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function BottomPlayerBar({
  activeDay,
  isPlaying,
  currentTime,
  duration,
  unavailable = false,
  speed,
  hasPrevDay,
  hasNextDay,
  onTogglePlay,
  onPrevDay,
  onNextDay,
  onSeek,
  onCycleSpeed,
  onOpenDay,
}: BottomPlayerBarProps) {
  return (
    <aside
      className="fixed inset-x-0 bottom-0 z-40 border-t bg-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur"
      aria-label="배경 음원 플레이어"
    >
      <div className="mx-auto flex max-w-xl flex-col gap-1 px-3 py-2">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            className="flex min-w-0 flex-col text-left"
            onClick={() => onOpenDay(activeDay)}
          >
            <span className="truncate text-sm font-semibold">Day {activeDay}</span>
            <span className="truncate text-xs text-muted-foreground">노랭이 보카</span>
          </button>

          <div className="flex items-center gap-1">
            <Button
              variant="ghost"
              size="sm"
              className="w-12 tabular-nums"
              onClick={onCycleSpeed}
              aria-label={`재생 속도 ${speed}배`}
            >
              {speed}x
            </Button>
            <Button
              variant="ghost"
              size="icon"
              disabled={!hasPrevDay}
              onClick={onPrevDay}
              aria-label="이전 Day"
            >
              <SkipBack />
            </Button>
            <Button
              size="icon"
              className="rounded-full"
              disabled={unavailable}
              onClick={onTogglePlay}
              aria-label={isPlaying ? '일시정지' : '재생'}
            >
              {isPlaying ? <Pause /> : <Play />}
            </Button>
            <Button
              variant="ghost"
              size="icon"
              disabled={!hasNextDay}
              onClick={onNextDay}
              aria-label="다음 Day"
            >
              <SkipForward />
            </Button>
          </div>
        </div>

        {unavailable ? (
          <p className="text-xs text-muted-foreground">음원을 불러올 수 없어요</p>
        ) : (
          <div className="flex items-center gap-2 text-xs tabular-nums text-muted-foreground">
            <span className="w-9">{formatTime(currentTime)}</span>
            <input
              type="range"
              className="h-1 flex-1 accent-primary"
              min={0}
              max={duration || 0}
              step={0.5}
              value={Math.min(currentTime, duration || 0)}
              aria-label="음원 위치 탐색"
              onChange={(e) => onSeek(Number(e.target.value))}
            />
            <span className="w-9 text-right">{formatTime(duration)}</span>
          </div>
        )}
      </div>
    </aside>
  );
}
