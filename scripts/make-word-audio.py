#!/usr/bin/env python3
"""Generate one pronunciation MP3 per word (same voice as the day audio) with edge-tts.

Writes public/audio/dayNN/<slug>.mp3, where <slug> is the word lowercased with every run of
other characters turned into "-". vite-plugin-study-data.ts maps each word to its file.

Usage:
    uv run --with edge-tts scripts/make-word-audio.py            # every day, skip existing
    uv run --with edge-tts scripts/make-word-audio.py --day 1
    uv run --with edge-tts scripts/make-word-audio.py --force
"""

from __future__ import annotations

import argparse
import asyncio
import csv
import re
from pathlib import Path

import edge_tts

EN_VOICE = "en-US-JennyNeural"
ROOT = Path(__file__).resolve().parent.parent
WORDS_DIR = ROOT / "data" / "words"
OUT_DIR = ROOT / "public" / "audio"


def word_slug(word: str) -> str:
    """Keep in sync with wordSlug() in vite-plugin-study-data.ts."""
    return re.sub(r"[^a-z0-9]+", "-", word.strip().lower()).strip("-")


def read_words(csv_path: Path) -> list[str]:
    with csv_path.open("r", encoding="utf-8-sig", newline="") as f:
        return [w for row in csv.DictReader(f) if (w := (row.get("word") or "").strip())]


async def synth(sem: asyncio.Semaphore, text: str, out_path: Path) -> bool:
    async with sem:
        tmp = out_path.with_suffix(".part")
        for attempt in range(3):
            try:
                await edge_tts.Communicate(text, EN_VOICE).save(str(tmp))
                if tmp.exists() and tmp.stat().st_size > 0:
                    tmp.replace(out_path)
                    return True
            except Exception:
                if attempt == 2:
                    tmp.unlink(missing_ok=True)
                    print(f"  failed: {text}")
                    return False
                await asyncio.sleep(0.5 * (attempt + 1))
        return False


async def make_day(day: int, force: bool, sem: asyncio.Semaphore) -> tuple[int, int]:
    csv_path = WORDS_DIR / f"day{day:02d}.csv"
    if not csv_path.exists():
        return 0, 0
    out_dir = OUT_DIR / f"day{day:02d}"
    out_dir.mkdir(parents=True, exist_ok=True)
    jobs = []
    for word in read_words(csv_path):
        slug = word_slug(word)
        out_path = out_dir / f"{slug}.mp3"
        if slug and (force or not out_path.exists()):
            jobs.append(synth(sem, word, out_path))
    results = await asyncio.gather(*jobs)
    return sum(results), len(results) - sum(results)


async def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--day", type=int, help="Only this day (1-40)")
    parser.add_argument("--force", action="store_true", help="Regenerate existing files")
    parser.add_argument("--concurrency", type=int, default=6)
    args = parser.parse_args()
    sem = asyncio.Semaphore(args.concurrency)
    days = [args.day] if args.day else range(1, 41)
    for day in days:
        made, failed = await make_day(day, args.force, sem)
        print(f"day{day:02d}: {made} written, {failed} failed")


if __name__ == "__main__":
    asyncio.run(main())
