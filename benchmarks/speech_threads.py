"""Compare local CPU thread counts with the stock recognizer and synthetic clips.

No microphone, server, uploads, saved transcripts or per-child data. Timings
cover warm inference, not the browser, reply playback, or perceived latency.
"""
import argparse
import gc
import json
import math
import platform
import statistics
import sys
import wave
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from dialogue import QUESTIONS, evaluate
from speech import DEFAULT_MODEL, DEFAULT_THREADS, MAX_THREADS, load_model, transcribe


def main():
    import numpy as np
    from importlib.metadata import version

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--model-dir', type=Path, default=DEFAULT_MODEL)
    parser.add_argument('--threads', nargs='+', type=int, default=[DEFAULT_THREADS, 6, 8])
    parser.add_argument('--repeat', type=int, default=2)
    args = parser.parse_args()
    if not 1 <= args.repeat <= 6 or not all(1 <= n <= MAX_THREADS for n in args.threads):
        parser.error(f'Threads: 1–{MAX_THREADS}; repeat: 1–6.')
    # Always include the default and remove duplicate settings.
    counts = list(dict.fromkeys([DEFAULT_THREADS, *args.threads]))
    folder = Path(__file__).resolve().parent / 'fixtures'
    manifest = json.loads((folder / 'cases.json').read_text(encoding='utf-8'))
    fixtures = []
    for case in manifest:
        with wave.open(str(folder / (case['id'] + '.wav')), 'rb') as f:
            if (f.getframerate(), f.getnchannels(), f.getsampwidth()) != (16000, 1, 2):
                raise ValueError(f"Invalid fixture format: {case['id']}")
            samples = np.frombuffer(f.readframes(f.getnframes()), dtype='<i2').astype(np.float32) / 32768
        fixtures.append((case['id'], QUESTIONS[case['question']], (case['result'], case['option']), samples))
    print(f"{platform.system()} {platform.machine()} | faster-whisper {version('faster-whisper')} | ctranslate2 {version('ctranslate2')} | same model and decoder for all rows", flush=True)
    print('Warm local speech inference only. No actual child or mic recordings.', flush=True)
    results = {n: {} for n in counts}
    # Alternate settings order across passes to limit bias from temperature and frequency shifts.
    for rep in range(args.repeat):
        for n in (counts if rep % 2 == 0 else counts[::-1]):
            model = load_model(args.model_dir, cpu_threads=n)
            transcribe(model, fixtures[0][3])  # warm on the actual decoder path, not silence
            for id_, question, expected, pcm in fixtures:
                recognition = transcribe(model, pcm)
                result = evaluate(question, recognition)
                results[n][(rep,id_)] = (recognition.ms, result, expected)
            del model
            gc.collect()
            print(f'Threads {n}, pass {rep+1}/{args.repeat} done', flush=True)
    baseline = results[DEFAULT_THREADS]
    print('\nthreads | turns | match expected | differs from 4-thread result | median ms | p90 ms')
    for n, rows in results.items():
        times = sorted(row[0] for row in rows.values())
        correct = sum(decision == expected for _, decision, expected in rows.values())
        differences = sorted({id_ for (rep,id_), (_,decision,_) in rows.items() if decision != baseline[(rep,id_)][1]})
        print(f'{n:>7} | {len(rows):>5} | {correct:>14} | {len(differences):>28} | {statistics.median(times):>9.0f} | {times[math.ceil(.9 * len(times))-1]:>6}')
        unexpected = sorted({id_ for (_,id_), (_,decision,expected) in rows.items() if decision != expected})
        if unexpected:
            print(f'  Fixture decisions unlike intended: {", ".join(unexpected)}')
        if differences:
            print(f'  Different from default: {", ".join(differences)}')
    print('No setting has been changed. If testing a faster candidate, also compare real replies on the device before relying on it.')


if __name__ == '__main__':
    main()
