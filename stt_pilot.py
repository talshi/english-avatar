"""Record a short English phrase, print diagnostics, optionally save scores locally."""
import argparse
import csv
import os
import sys
from pathlib import Path

from speech import DEFAULT_MODEL, load_model, phrase_flags, transcribe

# Interleave expected and off-target trials. Test meaningful recognition, not guessing.
TRIALS = (('A carrot, please.', 'carrot', True), ('Water, please.', 'water', True),
          ('A carrot, please.', 'carrot', True), ('A ball, please.', 'carrot', False),
          ('Water, please.', 'water', True), ('A carrot, please.', 'carrot', True),
          ('Water, please.', 'water', True), ('Milk, please.', 'water', False))


def report(model, audio, expected):
    result = transcribe(model, audio)
    item, please = phrase_flags(result.text, expected)
    print(f"Heard: {result.text!r}\nWhisper mean log probability: {result.logprob}; no-speech score: {result.no_speech}; STT: {result.ms} ms")
    print(f"Expected word ({expected}): {'yes' if item else 'no'}; 'please': {'yes' if please else 'no'}\n")
    return result, item, please


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--model-dir', type=Path, default=DEFAULT_MODEL)
    parser.add_argument('--label', choices=['child-a', 'child-b', 'adult'], default='adult')
    parser.add_argument('--log', type=Path, help='Optional local CSV of scores; do not use a synchronized directory.')
    parser.add_argument('--save-transcripts', action='store_true', help='Explicitly include transcripts in the CSV.')
    parser.add_argument('--wav', type=Path, help='Analyze a local sample instead of asking for microphone access.')
    parser.add_argument('--expected', choices=['carrot', 'water'], default='carrot')
    args = parser.parse_args()
    if args.save_transcripts and not args.log:
        parser.error('--save-transcripts requires --log')
    if args.wav and args.log:
        parser.error('--log is only supported for interactive trials')
    print('Loading the local model...')
    model = load_model(args.model_dir)
    if args.wav:
        report(model, str(args.wav), args.expected)
        return
    import queue
    import numpy as np
    import sounddevice as sd

    rows = []
    print('Adult: read each phrase to the speaker first. Only the speaker talks during the recording.')
    print('One warm-up turn, then eight scored turns. No audio is saved.')
    try:
        for index, (line, expected, intended) in enumerate((TRIALS[0], *TRIALS)):
            label = 'Warm-up' if index == 0 else f'Trial {index}/{len(TRIALS)}'
            print(f'{label}: {line}')
            if input('Press Return to start recording, or q to stop: ').strip().lower() == 'q':
                break
            chunks = queue.Queue(maxsize=200)

            def capture(data, _count, _time, _status):
                try:
                    chunks.put_nowait(data[:, 0].copy())
                except queue.Full:
                    raise sd.CallbackStop

            with sd.InputStream(samplerate=16000, channels=1, blocksize=640, dtype='float32', callback=capture):
                print('Recording. Speak now. Press Return immediately after the phrase (max ~8 seconds).')
                input()
            data = []
            while not chunks.empty():
                data.append(chunks.get_nowait())
            if not data or sum(len(x) for x in data) < 3200:
                print('No usable recording; this trial will not be counted.')
                continue
            result, item, please = report(model, np.concatenate(data)[:128000], expected)
            if index:
                actual = input('Adult: what did the speaker say? [t]arget item / [o]ther item / [s]ilence / Return if unsure: ').strip().lower()
                assisted = input('Adult: did you need to repeat or coach beyond the initial prompt? [y]es / [n]o / Return if unsure: ').strip().lower()
                row = {'participant': args.label, 'trial': index, 'target': expected, 'expected_match': intended,
                       'recognized_match': item, 'recognized_please': please,
                       'adult_heard': {'t': 'target', 'o': 'other', 's': 'silence'}.get(actual, 'unsure'),
                       'extra_coaching': {'y': 'yes', 'n': 'no'}.get(assisted, 'unsure'),
                       'logprob': result.logprob, 'no_speech': result.no_speech, 'stt_ms': result.ms}
                if args.save_transcripts:
                    # JSON string is escaped and never interpreted as a CSV formula.
                    import json
                    row['transcript_json'] = 'text ' + json.dumps(result.text, ensure_ascii=False)
                rows.append(row)
    except (KeyboardInterrupt, EOFError):
        pass
    except sd.PortAudioError:
        print('Could not open the microphone. Check macOS Privacy & Security > Microphone for Terminal, and select a working input device.', file=sys.stderr)
        sys.exit(1)
    if rows:
        positive = [row for row in rows if row['expected_match']]
        negative = [row for row in rows if not row['expected_match']]
        print(f"Prompt matches: {sum(row['recognized_match'] for row in positive)}/{len(positive)}; off-target prompt passes: {sum(row['recognized_match'] for row in negative)}/{len(negative)}")
        target = [row for row in rows if row['adult_heard'] == 'target']
        other = [row for row in rows if row['adult_heard'] in ('other', 'silence')]
        print(f"Against adult observation: heard target {sum(row['recognized_match'] for row in target)}/{len(target)}; falsely heard target {sum(row['recognized_match'] for row in other)}/{len(other)}")
        if args.log:
            # Exclusive create avoids overwriting or mixing prior runs.
            with open(args.log, 'x', newline='', encoding='utf-8',
                      opener=lambda path, flags: os.open(path, flags, 0o600)) as output:
                writer = csv.DictWriter(output, fieldnames=list(rows[0]))
                writer.writeheader()
                writer.writerows(rows)
            print(f'Local scores saved to {args.log}')


if __name__ == '__main__':
    main()
