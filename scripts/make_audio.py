# /// script
# requires-python = ">=3.10"
# dependencies = ["edge-tts>=6.1", "openpyxl>=3.1"]
# ///
"""Build one listening MP3 per Day from data/Day - N.xlsx.

Each word is read as: English word, short pause, Korean meaning, longer pause.
Speech comes from Microsoft Edge TTS (only the word and meaning text are sent).
Clips are cached in audio/.cache so re-runs only synthesize new or changed words.

    uv run scripts/make_audio.py              # every Day in data/
    uv run scripts/make_audio.py --day 1 3    # only Day 1 and Day 3
    SCRIPT_URL=... uv run scripts/make_audio.py --sheet   # every Day from Google Sheets

--sheet reads the words from the Apps Script web app (SCRIPT_URL, optional SCRIPT_TOKEN;
the VITE_ names work too) instead of data/*.xlsx.

Finished files are also copied to web/public/audio/ with an index.json, so the
web app's 듣기 panel can play them after the next Vercel deploy.
"""

from __future__ import annotations

import argparse
import asyncio
import hashlib
import json
import re
import shutil
import subprocess
import urllib.parse
import urllib.request
import sys
import tempfile
from pathlib import Path

import edge_tts
import openpyxl

ROOT = Path(__file__).resolve().parent.parent
EN_VOICE = "en-US-AriaNeural"
KO_VOICE = "ko-KR-SunHiNeural"
RATE = 48000  # every clip and silence is resampled to this, mono


def clean_word(raw: str) -> str:
    """'1. resume' -> 'resume', 'opening ( 2 )' -> 'opening' (same rules as the extension)."""
    raw = re.sub(r"^\s*\d+\s*[.)]\s*", "", raw)
    return re.sub(r"\s*\(\s*\d+\s*\)\s*$", "", raw).strip()


def clean_meaning(raw: str) -> str:
    """Drop bracketed notes and turn separators into spoken pauses."""
    text = re.sub(r"\([^)]*\)|\[[^\]]*\]", "", raw)
    text = re.sub(r"\s*[;/]\s*", ", ", text)
    return re.sub(r"\s+", " ", text).strip(" ,")


def read_day(path: Path) -> list[tuple[str, str]]:
    ws = openpyxl.load_workbook(path, data_only=True, read_only=True).worksheets[0]
    rows = [["" if c is None else str(c).strip() for c in r] for r in ws.iter_rows(values_only=True)]
    if not rows:
        return []
    header = rows[0]
    w = next((i for i, h in enumerate(header) if re.search(r"영단어|단어|word", h, re.I)), -1)
    m = next((i for i, h in enumerate(header) if re.search(r"뜻|meaning", h, re.I)), -1)
    if w >= 0 and m >= 0:
        body = rows[1:]
    else:
        filled = [i for i, h in enumerate(header) if h]
        w, m = (filled + [0, 1])[:2] if len(filled) >= 2 else (0, 1)
        body = rows
    words = []
    for r in body:
        word = clean_word(r[w] if w < len(r) else "")
        meaning = clean_meaning(r[m] if m < len(r) else "")
        if word and meaning:
            words.append((word, meaning))
    return words


def day_files(days: list[int] | None) -> dict[int, Path]:
    found = {}
    for p in (ROOT / "data").glob("*.xlsx"):
        hit = re.search(r"day\s*-?\s*(\d+)", p.stem, re.I)
        if hit and not p.name.startswith("~$"):
            found[int(hit.group(1))] = p
    if days:
        missing = [d for d in days if d not in found]
        if missing:
            sys.exit(f"no data/Day - N.xlsx for day(s) {missing}")
        found = {d: found[d] for d in days}
    return dict(sorted(found.items()))


def sheet_days(days: list[int] | None) -> dict[int, list[tuple[str, str]]]:
    import os
    url = os.environ.get("SCRIPT_URL") or os.environ.get("VITE_SCRIPT_URL")
    token = os.environ.get("SCRIPT_TOKEN") or os.environ.get("VITE_SCRIPT_TOKEN") or ""
    if not url:
        sys.exit("--sheet needs SCRIPT_URL (the Apps Script web app .../exec URL)")
    query = {"api": "1", **({"token": token} if token else {})}
    sep = "&" if "?" in url else "?"
    with urllib.request.urlopen(url + sep + urllib.parse.urlencode(query), timeout=120) as res:
        data = json.load(res)
    if not data.get("ok"):
        sys.exit(f"Apps Script error: {data.get('error', 'unknown')}")
    out = {}
    for d in data["days"]:
        words = [(clean_word(w["word"]), clean_meaning(w["meaning"])) for w in d["words"]]
        words = [(w, m) for w, m in words if w and m]
        if words and (not days or d["day"] in days):
            out[int(d["day"])] = words
    return dict(sorted(out.items()))


def speakable(text: str) -> str:
    """Strip symbols the TTS voice can't read ('~', '->', emoji, ...)."""
    text = re.sub(r"[~→⇒<>=*_#|^`\\]+", " ", text)
    text = re.sub(r"[^\w\s,.'?!-]", " ", text)
    return re.sub(r"\s+", " ", text).strip(" ,.-")


async def synth(text: str, voice: str, cache: Path, sem: asyncio.Semaphore) -> Path | None:
    """One cached clip, or None (with a warning) when the voice can't read the text."""
    key = hashlib.sha1(f"{voice}|{text}".encode()).hexdigest()[:16]
    out = cache / f"{key}.mp3"
    if out.exists() and out.stat().st_size > 0:
        return out
    tries = [text] + ([speakable(text)] if speakable(text) not in ("", text) else [])
    async with sem:
        for candidate in tries:
            for attempt in range(3):
                tmp = out.with_suffix(".part")
                try:
                    await edge_tts.Communicate(candidate, voice).save(str(tmp))
                    tmp.replace(out)
                    return out
                except edge_tts.exceptions.NoAudioReceived:
                    break  # this text can't be spoken; try the cleaned-up version
                except Exception:
                    if attempt == 2:
                        raise
                    await asyncio.sleep(2 * (attempt + 1))
    print(f"  skipped (voice can't read): {text!r}", file=sys.stderr)
    return None


def silence(seconds: float, workdir: Path) -> Path:
    out = workdir / f"sil_{seconds:.2f}.wav"
    if not out.exists():
        subprocess.run(["ffmpeg", "-loglevel", "error", "-f", "lavfi", "-i",
                        f"anullsrc=r={RATE}:cl=mono", "-t", str(seconds), str(out)], check=True)
    return out


def build_mp3(parts: list[Path], out: Path) -> None:
    with tempfile.TemporaryDirectory() as td:
        lst = Path(td) / "list.txt"
        lst.write_text("".join(f"file '{p.as_posix()}'\n" for p in parts))
        # Decode every part to the same PCM format, then encode once.
        subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-f", "concat", "-safe", "0", "-i", str(lst),
                        "-ar", str(RATE), "-ac", "1", "-c:a", "libmp3lame", "-b:a", "96k", str(out)], check=True)


async def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--day", type=int, nargs="*", help="only these Day numbers")
    ap.add_argument("--gap", type=float, default=0.7, help="pause between word and meaning (s)")
    ap.add_argument("--next", type=float, default=1.5, help="pause before the next word (s)")
    ap.add_argument("--sheet", action="store_true", help="read words from the Apps Script web app")
    args = ap.parse_args()

    if not shutil.which("ffmpeg"):
        sys.exit("ffmpeg is required")
    if args.sheet:
        all_words = sheet_days(args.day)
    else:
        all_words = {d: read_day(p) for d, p in day_files(args.day).items()}
    if not all_words:
        sys.exit("no Day words found")

    out_dir = ROOT / "audio"
    cache = out_dir / ".cache"
    cache.mkdir(parents=True, exist_ok=True)
    sem = asyncio.Semaphore(6)

    for day, words in all_words.items():
        en = await asyncio.gather(*(synth(w, EN_VOICE, cache, sem) for w, _ in words))
        ko = await asyncio.gather(*(synth(m, KO_VOICE, cache, sem) for _, m in words))
        # Clips are mp3s of differing sample rate; resample each to WAV so concat is seamless.
        with tempfile.TemporaryDirectory() as td:
            work = Path(td)
            gap, nxt = silence(args.gap, work), silence(args.next, work)
            parts = []
            pairs = [(e, k) for e, k in zip(en, ko) if e and k]
            for i, (e, k) in enumerate(pairs):
                wavs = []
                for j, clip in enumerate((e, k)):
                    wav = work / f"{i}_{j}.wav"
                    subprocess.run(["ffmpeg", "-loglevel", "error", "-i", str(clip),
                                    "-ar", str(RATE), "-ac", "1", str(wav)], check=True)
                    wavs.append(wav)
                parts += [wavs[0], gap, wavs[1], nxt]
            out = out_dir / f"Day-{day:02d}.mp3"
            build_mp3(parts, out)
        print(f"Day {day}: {len(pairs)} words -> {out.relative_to(ROOT)}")
        publish(out, day, len(pairs))


def publish(mp3: Path, day: int, words: int) -> None:
    """Copy one Day into web/public/audio and update its index.json."""
    web = ROOT / "web" / "public" / "audio"
    web.mkdir(parents=True, exist_ok=True)
    shutil.copy2(mp3, web / mp3.name)
    seconds = float(subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(mp3)],
        check=True, capture_output=True, text=True).stdout.strip() or 0)
    index_path = web / "index.json"
    index = json.loads(index_path.read_text()) if index_path.exists() else []
    index = [t for t in index if t["day"] != day and (web / t["file"]).exists()]
    index.append({"day": day, "file": mp3.name, "words": words, "seconds": round(seconds)})
    index_path.write_text(json.dumps(sorted(index, key=lambda t: t["day"]), ensure_ascii=False, indent=1))


if __name__ == "__main__":
    asyncio.run(main())
