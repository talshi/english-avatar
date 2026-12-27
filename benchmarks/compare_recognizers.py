"""Compare two already-downloaded local models without changing the app.

Uses the bundled authored fixtures, with an optional broader Kokoro suite. No mic, network, child recordings, or
transcript output. Reject a candidate that adds wrong or missed decisions.
"""
import argparse
import gc
import json
import math
import statistics
import sys
import wave
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from dialogue import QUESTIONS, evaluate, verified_short_answer
from speech import DEFAULT_MODEL, load_model, transcribe, transcribe_chat


def main():
    import numpy as np
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--baseline', type=Path, default=DEFAULT_MODEL)
    parser.add_argument('--candidate', type=Path, required=True)
    parser.add_argument('--candidate-window', choices=('full', 'auto'), default='full')
    parser.add_argument('--kokoro-model', type=Path, help='Optional local Kokoro ONNX for a 38-case suite.')
    parser.add_argument('--kokoro-voices', type=Path, help='Local Kokoro voice data for the 38-case suite.')
    parser.add_argument('--speaker', choices=('af_heart', 'am_michael'), help='Run half of the optional Kokoro suite.')
    args = parser.parse_args()
    if bool(args.kokoro_model) != bool(args.kokoro_voices):
        parser.error('Provide both Kokoro inputs, or neither.')
    if args.speaker and not args.kokoro_model:
        parser.error('--speaker applies to the Kokoro suite only.')
    folder = Path(__file__).resolve().parent / 'fixtures'
    cases = json.loads((folder / 'cases.json').read_text(encoding='utf-8'))
    for case in cases:
        with wave.open(str(folder / f"{case['id']}.wav"), 'rb') as wav:
            if (wav.getnchannels(), wav.getsampwidth(), wav.getframerate()) != (1, 2, 16000):
                raise ValueError('Expected mono 16 kHz PCM16 fixture')
            case['pcm'] = np.frombuffer(wav.readframes(wav.getnframes()), dtype='<i2').astype(np.float32) / 32768

    if args.kokoro_model:
        cases = synthesize_cases(args.kokoro_model, args.kokoro_voices)
        if args.speaker:
            cases = [case for case in cases if case['id'].startswith(args.speaker + ':')]

    all_rows = []
    for label, path, fast in (('baseline', args.baseline, False), ('candidate', args.candidate, args.candidate_window == 'auto')):
        model = load_model(path)
        transcribe(model, cases[0]['pcm'])
        if fast:
            transcribe_chat(model, cases[0]['pcm'], lambda speech, trial: ('warm', None), fast=True)
        rows = []
        for case in cases:
            question = QUESTIONS[case['question']]
            judge = lambda speech, trial: verified_short_answer(question, speech) if trial else evaluate(question, speech)
            rows.append(transcribe_chat(model, case['pcm'], judge, fast=fast))
        times = sorted(row[2] for row in rows)
        matching = sum((case['result'], case['option']) == row[:2] for case, row in zip(cases, rows))
        print(f'{label}: {matching}/{len(rows)} matched; median {statistics.median(times):.0f} ms, p90 {times[math.ceil(.9*len(times))-1]} ms', flush=True)
        all_rows.append(rows)
        del model
        gc.collect()

    regressions = []
    for case, standard, candidate in zip(cases, *all_rows):
        expected = case['result'], case['option']
        if standard[:2] != candidate[:2] or candidate[:2] != expected:
            print(f"{case['id']}: expected {expected}; baseline {standard[:2]}; candidate {candidate[:2]}")
        if standard[:2] == expected and candidate[:2] != expected:
            regressions.append(case['id'])
    if regressions:
        print('Candidate regressed:', ', '.join(regressions), file=sys.stderr)
        return 2
    print('No regressions on this synthetic set. This does not validate real voices or browser playback.')
    return 0


def synthesize_cases(model_path, voices_path):
    import numpy as np
    from kokoro_onnx import Kokoro
    sys.path.insert(0, str(ROOT / 'tests'))
    from voice_matrix import CASES

    composer = Kokoro(str(model_path), str(voices_path))
    rng = np.random.default_rng(25)
    fixtures = []
    for voice, speed in (('af_heart', .91), ('am_michael', 1.08)):
        for i, (question, line, expected) in enumerate(CASES):
            if line:
                signal, rate = composer.create(line, voice=voice, speed=speed, lang='en-us')
                axis = np.arange(round(len(signal) * 16000 / rate)) * rate / 16000
                signal = np.interp(axis, np.arange(len(signal)), signal)
                signal = np.pad(signal, (2800 + 240 * (i % 5), 8200 + 100 * (i % 3)))
                signal += rng.normal(0, .004 if i % 4 == 0 else .001, len(signal))
            else:
                signal = rng.normal(0, .006, 48000)
            fixtures.append(dict(id=f'{voice}:{i + 1}', question=question,
                                 result=expected[0], option=expected[1], pcm=signal.astype(np.float32)))
    return fixtures


if __name__ == '__main__':
    sys.exit(main())
