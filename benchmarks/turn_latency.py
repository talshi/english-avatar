"""Measure how long one child turn spends in the recognizer, on this machine.

The lesson waits for the recognizer before it can answer, so this is the part of
the response delay that lives on the server. It compares the standard 30 s
encoder window with the short-window path, and reports thread scaling.

Usage:
  python benchmarks/turn_latency.py --threads 4 8 12
Nothing is uploaded and no transcript is printed.
"""
import argparse
import statistics
import sys
import time
import wave
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from speech import transcribe, transcribe_chat  # noqa: E402

FIXTURES = ROOT / 'benchmarks' / 'fixtures'


def load_wav(path):
    import numpy as np
    with wave.open(str(path)) as wav:
        if wav.getframerate() != 16000 or wav.getnchannels() != 1:
            raise SystemExit(f'{path.name} is not 16 kHz mono')
        raw = wav.readframes(wav.getnframes())
    return np.frombuffer(raw, dtype='<i2').astype('float32') / 32768.0


def median_ms(fn, reps):
    times = []
    for _ in range(reps):
        start = time.perf_counter()
        fn()
        times.append((time.perf_counter() - start) * 1000)
    return statistics.median(times)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--threads', type=int, nargs='+', default=[4])
    parser.add_argument('--reps', type=int, default=3)
    parser.add_argument('--model-dir', type=Path, default=ROOT / 'models' / 'whisper-small.en')
    args = parser.parse_args()

    clips = sorted(FIXTURES.glob('*.wav'))
    audio = {clip.stem: load_wav(clip) for clip in clips}
    accept = lambda speech, short: ('correct', None)  # noqa: E731

    for threads in args.threads:
        from speech import load_model
        start = time.perf_counter()
        model = load_model(args.model_dir, cpu_threads=threads)
        load_ms = round((time.perf_counter() - start) * 1000)
        silence = audio[sorted(audio)[0]][:16000]
        transcribe(model, silence)
        transcribe_chat(model, silence, accept, fast=True)

        print(f'\nthreads={threads} model_load={load_ms} ms  reps={args.reps}')
        print(f'{"clip":<18}{"full ms":>9}{"short ms":>10}{"saved":>8}')
        full_all, short_all = [], []
        for name, pcm in audio.items():
            full = median_ms(lambda: transcribe(model, pcm), args.reps)
            short = median_ms(lambda: transcribe_chat(model, pcm, accept, fast=True), args.reps)
            full_all.append(full)
            short_all.append(short)
            print(f'{name:<18}{full:>9.0f}{short:>10.0f}{full - short:>7.0f}ms')
        print(f'{"median":<18}{statistics.median(full_all):>9.0f}{statistics.median(short_all):>10.0f}'
              f'{statistics.median(full_all) - statistics.median(short_all):>7.0f}ms')


if __name__ == '__main__':
    main()
