import { useEffect, useRef, useState } from 'react';
import { ChevronUp, Pause, Play, Repeat, SkipBack, SkipForward } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { cn } from '@/lib/utils';

/** One entry of /audio/index.json, written by scripts/make_audio.py */
interface Track {
  day: number;
  file: string;
  words: number;
  seconds: number;
}

const ALL = 0;

function fmt(sec: number): string {
  if (!Number.isFinite(sec)) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

const dayLabel = (day: number) => `Day ${String(day).padStart(2, '0')}`;

/**
 * Plays the per-Day listening MP3s. "전체" plays every Day in order and starts over;
 * a single Day repeats itself. Always mounted so the <audio> survives route changes:
 * full controls live in a bottom sheet, and once playback starts a compact mini-player
 * stays fixed to the bottom of the screen (closing the sheet keeps playing).
 */
export function ListenPanel({
  open,
  onOpenChange,
  onBarChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Tells the layout whether the bottom mini-player is showing, so it can pad the content. */
  onBarChange?: (visible: boolean) => void;
}) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [tracks, setTracks] = useState<Track[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [choice, setChoice] = useState<number>(ALL); // ALL or a day number
  const [index, setIndex] = useState(0); // position in the playlist
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [rate, setRate] = useState(1);
  const [started, setStarted] = useState(false); // playback has begun at least once

  useEffect(() => {
    fetch('/audio/index.json', { cache: 'no-cache' })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((list: Track[]) => setTracks([...list].sort((a, b) => a.day - b.day)))
      .catch(() => setFailed(true));
  }, []);

  const playlist = tracks ? (choice === ALL ? tracks : tracks.filter((t) => t.day === choice)) : [];
  const track = playlist[index] ?? playlist[0];

  // Load the current track; keep playing if we were playing.
  useEffect(() => {
    const a = audioRef.current;
    if (!a || !track) return;
    const src = `/audio/${track.file}`;
    if (!a.src.endsWith(src)) {
      a.src = src;
      a.playbackRate = rate;
      if (playing) void a.play().catch(() => setPlaying(false));
    }
    if ('mediaSession' in navigator) {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: dayLabel(track.day),
        artist: '노랭이 보카 듣기',
        artwork: [{ src: '/icon-512.png', sizes: '512x512', type: 'image/png' }],
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [track?.file]);

  const barVisible = started && !!track;
  useEffect(() => {
    onBarChange?.(barVisible);
  }, [barVisible, onBarChange]);

  useEffect(() => {
    if (audioRef.current) audioRef.current.playbackRate = rate;
  }, [rate]);

  const step = (delta: number) => {
    if (playlist.length === 0) return;
    setIndex((i) => (i + delta + playlist.length) % playlist.length);
  };

  useEffect(() => {
    if (!('mediaSession' in navigator)) return;
    navigator.mediaSession.setActionHandler('nexttrack', () => step(1));
    navigator.mediaSession.setActionHandler('previoustrack', () => step(-1));
  });

  const toggle = () => {
    const a = audioRef.current;
    if (!a || !track) return;
    if (a.paused) void a.play().catch(() => setPlaying(false));
    else a.pause();
  };

  const pick = (value: number) => {
    setChoice(value);
    setIndex(0);
  };

  return (
    <>
      <audio
        ref={audioRef}
        preload="metadata"
        onPlay={() => {
          setPlaying(true);
          setStarted(true);
        }}
        onPause={() => setPlaying(false)}
        onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => setDuration(e.currentTarget.duration)}
        onEnded={() => {
          const a = audioRef.current;
          if (playlist.length <= 1 && a) {
            a.currentTime = 0;
            void a.play();
          } else {
            step(1);
          }
        }}
      />
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent
          side="bottom"
          className="mx-auto max-w-xl gap-3 rounded-t-xl pb-[calc(1rem+env(safe-area-inset-bottom))]"
        >
          <SheetHeader className="pb-0">
            <SheetTitle>듣기</SheetTitle>
            <SheetDescription className="flex items-center gap-1 text-xs">
              <Repeat className="size-3.5" />
              {choice === ALL ? '전체 반복' : '이 Day 반복'}
            </SheetDescription>
          </SheetHeader>
          <div className="flex flex-col gap-3 px-4">

            {failed || (tracks && tracks.length === 0) ? (
              <p className="text-sm text-muted-foreground break-keep">
                아직 올라간 음원이 없어요. PC에서 <code>uv run scripts/make_audio.py</code>로 만든 뒤 배포하면
                여기에 나타나요.
              </p>
            ) : !tracks ? (
              <p className="text-sm text-muted-foreground">불러오는 중…</p>
            ) : (
              <>
                <div className="flex flex-wrap gap-1.5">
                  {[ALL, ...tracks.map((t) => t.day)].map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => pick(d)}
                      className={cn(
                        'rounded-full border px-3 py-1 text-sm tabular-nums transition-colors',
                        choice === d
                          ? 'border-primary bg-primary text-primary-foreground'
                          : 'hover:bg-muted',
                      )}
                    >
                      {d === ALL ? '전체' : dayLabel(d)}
                    </button>
                  ))}
                </div>

                <div className="flex flex-col gap-1">
                  <div className="flex justify-between text-sm">
                    <span className="font-medium">
                      {dayLabel(track.day)}
                      <span className="ml-1.5 text-xs text-muted-foreground">{track.words}단어</span>
                    </span>
                    <span className="text-xs tabular-nums text-muted-foreground">
                      {fmt(time)} / {fmt(duration || track.seconds)}
                    </span>
                  </div>
                  <input
                    type="range"
                    aria-label="재생 위치"
                    min={0}
                    max={duration || track.seconds}
                    step={1}
                    value={time}
                    onChange={(e) => {
                      if (audioRef.current) audioRef.current.currentTime = Number(e.target.value);
                    }}
                    className="w-full accent-primary"
                  />
                </div>

                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1">
                    <Button variant="ghost" size="icon" aria-label="이전" onClick={() => step(-1)}>
                      <SkipBack />
                    </Button>
                    <Button size="icon" aria-label={playing ? '일시정지' : '재생'} onClick={toggle}>
                      {playing ? <Pause /> : <Play />}
                    </Button>
                    <Button variant="ghost" size="icon" aria-label="다음" onClick={() => step(1)}>
                      <SkipForward />
                    </Button>
                  </div>
                  <div className="flex items-center gap-1">
                    {[0.8, 1, 1.25].map((r) => (
                      <button
                        key={r}
                        type="button"
                        onClick={() => setRate(r)}
                        className={cn(
                          'rounded-md px-2 py-1 text-xs tabular-nums',
                          rate === r ? 'bg-muted font-semibold' : 'text-muted-foreground',
                        )}
                      >
                        {r}×
                      </button>
                    ))}
                  </div>
                </div>
              </>
            )}
          </div>
        </SheetContent>
      </Sheet>

      {barVisible && (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur">
          <div className="mx-auto flex max-w-xl items-center gap-1 px-2 py-1.5">
            <button
              type="button"
              onClick={() => onOpenChange(true)}
              aria-label="듣기 컨트롤 열기"
              className="flex min-w-0 flex-1 flex-col items-start rounded-md px-2 py-0.5 text-left hover:bg-muted"
            >
              <span className="truncate text-sm font-medium">{dayLabel(track.day)}</span>
              <span className="text-xs tabular-nums text-muted-foreground">
                {fmt(time)} / {fmt(duration || track.seconds)}
              </span>
            </button>
            <Button variant="ghost" size="icon" aria-label="이전" onClick={() => step(-1)}>
              <SkipBack />
            </Button>
            <Button size="icon" aria-label={playing ? '일시정지' : '재생'} onClick={toggle}>
              {playing ? <Pause /> : <Play />}
            </Button>
            <Button variant="ghost" size="icon" aria-label="다음" onClick={() => step(1)}>
              <SkipForward />
            </Button>
            <Button variant="ghost" size="icon" aria-label="듣기 컨트롤 열기" onClick={() => onOpenChange(true)}>
              <ChevronUp />
            </Button>
          </div>
        </div>
      )}
    </>
  );
}
