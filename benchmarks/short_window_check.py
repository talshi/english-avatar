"""Check the short recognizer window gives the same decisions as the full one.

Runs every benchmark fixture through both paths with the real judge for its
question and compares the outcome. Transcripts are compared, never printed.

Usage: python benchmarks/short_window_check.py
"""
import json
import sys
import wave
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

import numpy as np  # noqa: E402

from dialogue import evaluate  # noqa: E402
from speech import _short_window, load_model, transcribe  # noqa: E402
from server import QUESTIONS  # noqa: E402

FIXTURES = ROOT / 'benchmarks' / 'fixtures'


def load_wav(path):
    with wave.open(str(path)) as wav:
        raw = wav.readframes(wav.getnframes())
    return np.frombuffer(raw, dtype='<i2').astype('float32') / 32768.0


def main():
    cases = json.loads((FIXTURES / 'cases.json').read_text())
    model = load_model(cpu_threads=4)
    transcribe(model, np.zeros(16000, dtype='float32'))

    rows = []
    for case in cases:
        pcm = load_wav(FIXTURES / f"{case['id']}.wav")
        question = QUESTIONS[case['question']]

        full = transcribe(model, pcm)
        token = _short_window.set(True)
        try:
            short = transcribe(model, pcm)
        finally:
            _short_window.reset(token)

        full_outcome = evaluate(question, full)[0]
        short_outcome = evaluate(question, short)[0]
        rows.append({
            'clip': case['id'],
            'expected': case['result'],
            'full': full_outcome,
            'short': short_outcome,
            'same_text': full.text == short.text,
            'agrees': full_outcome == short_outcome,
        })

    for row in rows:
        mark = 'ok ' if row['agrees'] else 'DIFF'
        print(f"{mark} {row['clip']:<18} expected={row['expected']:<8} full={row['full']:<8} short={row['short']:<8} same_text={row['same_text']}")

    agree = sum(row['agrees'] for row in rows)
    same = sum(row['same_text'] for row in rows)
    print(f'\n{agree}/{len(rows)} decisions agree, {same}/{len(rows)} transcripts identical')
    return 0 if agree == len(rows) else 1


if __name__ == '__main__':
    raise SystemExit(main())
