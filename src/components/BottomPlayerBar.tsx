import type { PlaybackSpeed } from '../types';

interface BottomPlayerBarProps {
  activeDay: number;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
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
    <aside className="bottom-player" aria-label="배경 음원 플레이어">
      <div className="bottom-player-inner">
        <div className="bottom-player-top">
          <button
            type="button"
            className="player-track-btn"
            onClick={() => onOpenDay(activeDay)}
          >
            <span className="player-track-title">Day {activeDay}</span>
            <span className="player-track-sub">노랭이 보카</span>
          </button>

          <div className="player-controls">
            <button
              type="button"
              className="btn btn-ghost player-speed-btn"
              onClick={onCycleSpeed}
              aria-label={`재생 속도 ${speed}배`}
            >
              {speed}x
            </button>
            <button
              type="button"
              className="btn btn-ghost player-icon-btn"
              disabled={!hasPrevDay}
              onClick={onPrevDay}
              aria-label="이전 Day"
            >
              ⏮
            </button>
            <button
              type="button"
              className="btn btn-primary player-play-btn"
              onClick={onTogglePlay}
              aria-label={isPlaying ? '일시정지' : '재생'}
            >
              {isPlaying ? '⏸' : '▶'}
            </button>
            <button
              type="button"
              className="btn btn-ghost player-icon-btn"
              disabled={!hasNextDay}
              onClick={onNextDay}
              aria-label="다음 Day"
            >
              ⏭
            </button>
          </div>
        </div>

        <div className="bottom-player-seek">
          <span className="time-label">{formatTime(currentTime)}</span>
          <input
            type="range"
            className="seek-bar"
            min={0}
            max={duration || 0}
            step={0.5}
            value={Math.min(currentTime, duration || 0)}
            aria-label="음원 위치 탐색"
            onChange={(e) => onSeek(Number(e.target.value))}
          />
          <span className="time-label">{formatTime(duration)}</span>
        </div>
      </div>
    </aside>
  );
}
