#!/usr/bin/env python3
"""Generate background day audio MP3s from data/words/dayNN.csv using edge-tts.

Usage:
    uv run --with edge-tts scripts/make-day-audio.py --day 1
    uv run --with edge-tts scripts/make-day-audio.py --force
"""

from __future__ import annotations

import argparse
import asyncio
import csv
import os
import re
import shutil
import subprocess
import tempfile
from pathlib import Path

import edge_tts

EN_VOICE = "en-US-JennyNeural"
KO_VOICE = "ko-KR-SunHiNeural"

# Valid MPEG-1 Layer 3 24kbps 24kHz mono-ish / standard silent frame fallback
# Specifically: MPEG2 Layer3, 24kHz, 32kbps, mono -> 96 bytes per 24ms frame.
# Header: 0xFF 0xF3 0x44 0xC4 (sync=11bits, MPEG2=10, Layer3=01, noCRC=1, bitrate idx 4=32kbps, sample 24kHz=00, pad=0, priv=0, mono=11)
SILENT_MP3_FRAME = b"\xff\xf3\x44\xc4" + b"\x00" * 92
FRAMES_PER_SECOND = 41.6667  # 24000 / 576 samples per MPEG2 frame


def make_silent_mp3_bytes(seconds: float) -> bytes:
    count = max(1, round(seconds * FRAMES_PER_SECOND))
    return SILENT_MP3_FRAME * count


def create_silence_file(path: Path, seconds: float, ffmpeg_bin: str | None) -> None:
    if ffmpeg_bin:
        subprocess.run(
            [
                ffmpeg_bin,
                "-y",
                "-f",
                "lavfi",
                "-i",
                "anullsrc=r=24000:cl=mono",
                "-t",
                f"{seconds:.2f}",
                "-c:a",
                "libmp3lame",
                "-b:a",
                "48k",
                str(path),
            ],
            check=True,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
    else:
        path.write_bytes(make_silent_mp3_bytes(seconds))


async def synth_segment(
    sem: asyncio.Semaphore,
    text: str,
    voice: str,
    out_path: Path,
) -> None:
    async with sem:
        for attempt in range(3):
            try:
                communicate = edge_tts.Communicate(text, voice)
                await communicate.save(str(out_path))
                if out_path.exists() and out_path.stat().st_size > 0:
                    return
            except Exception:
                if attempt == 2:
                    raise
                await asyncio.sleep(0.5 * (attempt + 1))


def concat_mp3s(segment_paths: list[Path], out_path: Path, ffmpeg_bin: str | None) -> None:
    out_path.parent.mkdir(parents=True, exist_ok=True)
    if ffmpeg_bin:
        list_file = segment_paths[0].parent / "concat.txt"
        lines = [f"file '{p.resolve().as_posix()}'" for p in segment_paths]
        list_file.write_text("\n".join(lines), encoding="utf-8")
        try:
            subprocess.run(
                [
                    ffmpeg_bin,
                    "-y",
                    "-f",
                    "concat",
                    "-safe",
                    "0",
                    "-i",
                    str(list_file),
                    "-c",
                    "copy",
                    str(out_path),
                ],
                check=True,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
            return
        except subprocess.CalledProcessError:
            # Fallback to re-encode if stream parameters differ
            subprocess.run(
                [
                    ffmpeg_bin,
                    "-y",
                    "-f",
                    "concat",
                    "-safe",
                    "0",
                    "-i",
                    str(list_file),
                    "-c:a",
                    "libmp3lame",
                    "-b:a",
                    "48k",
                    str(out_path),
                ],
                check=True,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
            return

    # Pure-Python fallback: append MP3 bytes directly
    with out_path.open("wb") as out_f:
        for p in segment_paths:
            out_f.write(p.read_bytes())


def read_words(csv_path: Path) -> list[dict[str, str]]:
    with csv_path.open("r", encoding="utf-8-sig", newline="") as f:
        reader = csv.DictReader(f)
        rows: list[dict[str, str]] = []
        for row in reader:
            word = (row.get("word") or "").strip()
            if word:
                rows.append(
                    {
                        "word": word,
                        "meaning": (row.get("meaning") or "").strip(),
                        "example": (row.get("example") or "").strip(),
                    }
                )
        return rows


async def build_day_audio(
    day_num: int,
    csv_path: Path,
    out_path: Path,
    force: bool,
    ffmpeg_bin: str | None,
) -> None:
    if out_path.exists() and not force:
        print(f"Day {day_num:02d}: skipping ({out_path} already exists)")
        return

    rows = read_words(csv_path)
    if not rows:
        print(f"Day {day_num:02d}: no words in {csv_path}, skipping")
        return

    print(f"Day {day_num:02d}: synthesizing {len(rows)} words -> {out_path}")
    sem = asyncio.Semaphore(6)

    with tempfile.TemporaryDirectory() as tmp:
        tmp_dir = Path(tmp)
        short_pause = tmp_dir / "pause_short.mp3"
        long_pause = tmp_dir / "pause_long.mp3"
        create_silence_file(short_pause, 0.5, ffmpeg_bin)
        create_silence_file(long_pause, 1.0, ffmpeg_bin)

        tasks: list[asyncio.Task[None]] = []
        ordered_segments: list[Path] = []

        for idx, row in enumerate(rows):
            word_file = tmp_dir / f"{idx:04d}_word.mp3"
            tasks.append(asyncio.create_task(synth_segment(sem, row["word"], EN_VOICE, word_file)))
            ordered_segments.append(word_file)
            ordered_segments.append(short_pause)

            if row["meaning"]:
                meaning_file = tmp_dir / f"{idx:04d}_meaning.mp3"
                tasks.append(
                    asyncio.create_task(synth_segment(sem, row["meaning"], KO_VOICE, meaning_file))
                )
                ordered_segments.append(meaning_file)
                ordered_segments.append(short_pause)

            if row["example"]:
                example_file = tmp_dir / f"{idx:04d}_example.mp3"
                tasks.append(
                    asyncio.create_task(synth_segment(sem, row["example"], EN_VOICE, example_file))
                )
                ordered_segments.append(example_file)

            ordered_segments.append(long_pause)

        await asyncio.gather(*tasks)
        concat_mp3s(ordered_segments, out_path, ffmpeg_bin)
        size_kb = out_path.stat().st_size / 1024
        print(f"Day {day_num:02d}: wrote {out_path} ({size_kb:.1f} KB)")


def find_day_csvs(words_dir: Path, target_day: int | None) -> list[tuple[int, Path]]:
    if target_day is not None:
        candidates = [
            words_dir / f"day{target_day:02d}.csv",
            words_dir / f"day{target_day}.csv",
        ]
        for c in candidates:
            if c.exists():
                return [(target_day, c)]
        raise FileNotFoundError(f"No CSV found for day {target_day} in {words_dir}")

    found: list[tuple[int, Path]] = []
    for p in sorted(words_dir.glob("day*.csv")):
        m = re.fullmatch(r"day(\d+)", p.stem)
        if m:
            found.append((int(m.group(1)), p))
    return found


async def main_async(args: argparse.Namespace) -> None:
    root = Path(__file__).resolve().parent.parent
    words_dir = root / "data" / "words"
    audio_dir = root / "public" / "audio"
    ffmpeg_bin = shutil.which("ffmpeg")
    print(f"Using ffmpeg: {ffmpeg_bin or 'not found (MP3 byte-append fallback)'}")

    days = find_day_csvs(words_dir, args.day)
    for day_num, csv_path in days:
        out_path = audio_dir / f"day{day_num:02d}.mp3"
        await build_day_audio(day_num, csv_path, out_path, args.force, ffmpeg_bin)


def main() -> None:
    parser = argparse.ArgumentParser(description="Generate dayNN.mp3 audio from CSVs")
    parser.add_argument("--day", type=int, default=None, help="Generate only for day N (1-30)")
    parser.add_argument("--force", action="store_true", help="Overwrite existing MP3 files")
    args = parser.parse_args()
    asyncio.run(main_async(args))


if __name__ == "__main__":
    main()
