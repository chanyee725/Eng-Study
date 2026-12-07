#!/usr/bin/env python3
"""Fill the empty `example` column of data/words/dayNN.csv with Gemini (agy, a light model).

One agy call per day; days whose rows all have an example are skipped, so a rerun costs nothing.
Usage: python3 scripts/add-examples.py [--model gemini-4-hydrogen-low] [--days 1-40]
"""

import argparse
import csv
import json
import re
import subprocess
from pathlib import Path

WORDS = Path(__file__).resolve().parent.parent / "data" / "words"
PROMPT = (
    "For each English word below (with its Korean meaning), write ONE short, natural TOEIC-style example "
    "sentence (8-16 words) that uses the word in that meaning, and its Korean translation. "
    "Answer with JSON only: a list of objects {\"word\", \"example\", \"example_ko\"} in the same order. "
    "No markdown, no extra text.\n\n"
)


def days(spec: str) -> list[int]:
    a, _, b = spec.partition("-")
    return list(range(int(a), int(b or a) + 1))


def ask(model: str, rows: list[dict]) -> list[dict]:
    lines = "\n".join(f"{r['word']}\t{r['meaning']}" for r in rows)
    out = subprocess.run(
        ["agy", "--model", model, "--mode", "plan", f"-p={PROMPT}{lines}"],
        capture_output=True, text=True, timeout=600, check=True,
    ).stdout
    match = re.search(r"\[.*\]", out, re.S)
    if not match:
        raise ValueError(f"no JSON list in the answer: {out[:200]}")
    return json.loads(match.group(0))


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--model", default="gemini-4-hydrogen-low")
    ap.add_argument("--days", default="1-40")
    args = ap.parse_args()
    for n in days(args.days):
        path = WORDS / f"day{n:02d}.csv"
        if not path.exists():
            continue
        with path.open(encoding="utf-8", newline="") as f:
            rows = list(csv.DictReader(f))
        todo = [r for r in rows if not (r.get("example") or "").strip()]
        if not todo:
            print(f"day{n:02d}: done, skipped")
            continue
        found = {a.get("word", "").strip().lower(): a for a in ask(args.model, todo)}
        for r in todo:
            a = found.get(r["word"].strip().lower())
            if a:
                r["example"] = a.get("example", "").strip()
                r["example_ko"] = a.get("example_ko", "").strip()
        fields = ["word", "meaning", "example", "example_ko"]
        with path.open("w", encoding="utf-8", newline="") as f:
            w = csv.DictWriter(f, fieldnames=fields, extrasaction="ignore")
            w.writeheader()
            w.writerows(rows)
        print(f"day{n:02d}: {sum(1 for r in todo if r.get('example'))}/{len(todo)} examples")


if __name__ == "__main__":
    main()
