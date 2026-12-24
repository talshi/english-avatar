"""Compare two local STT windows on authored synthetic English, not children.

Install kokoro-onnx in a separate dev environment alongside the application
requirements. Use local Kokoro ONNX and voices files. No microphone, uploads,
transcript logs or fixture writes. Report canonical outcomes and wall times only.
"""
import argparse
import random
import statistics
import sys
from pathlib import Path
from time import perf_counter

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from dialogue import QUESTIONS, evaluate, verified_short_answer
from speech import DEFAULT_MODEL, load_model, transcribe, transcribe_chat

# Mix accepted words/phrases, negatives, semantic collisions and uncertainties.
CASES = (
    ('pet-pick', 'I like dogs.', ('correct', 'dog')),
    ('pet-pick', 'Cat.', ('correct', 'cat')),
    ('pet-pick', 'I love cats.', ('correct', 'cat')),
    ('pet-pick', 'Puppy.', ('correct', 'dog')),
    ('pet-pick', 'I do not like dogs.', ('unclear', None)),
    ('pet-pick', 'Both cats and dogs.', ('unclear', None)),
    ('pet-pick', 'Banana.', ('unclear', None)),
    ('pet-pick', 'I like giraffes.', ('unclear', None)),
    ('dog-run', 'Yes.', ('correct', 'yes')),
    ('dog-run', 'No.', ('other', None)),
    ('cat-jump', 'Yes, it can.', ('correct', 'yes')),
    ('cat-jump', 'Yes. No.', ('unclear', None)),
    ('cat-jump', 'Maybe.', ('unclear', None)),
    ('dog-word', 'A dog.', ('correct', 'dog')),
    ('dog-word', 'A cat.', ('other', None)),
    ('dog-phrase', 'Dog.', ('short', 'dog')),
    ('red-ball-phrase', 'A red ball.', ('correct', 'red')),
    ('water-word', 'Water.', ('correct', 'water')),
    ('pet-pick', '', ('unclear', None)),
)


def main():
    import numpy as np
    from kokoro_onnx import Kokoro
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--model-dir', type=Path, default=DEFAULT_MODEL)
    parser.add_argument('--kokoro-model', required=True)
    parser.add_argument('--voices', required=True)
    parser.add_argument('--speakers', nargs='+', default=['af_heart', 'am_michael'])
    args = parser.parse_args()
    composer = Kokoro(args.kokoro_model, args.voices)
    fixtures = []
    rng = np.random.default_rng(20)
    for vi, voice in enumerate(args.speakers):
        for i, (qid, text, expected) in enumerate(CASES):
            if text:
                waveform, rate = composer.create(text, voice=voice, lang='en-us', speed=[.91,1.08][vi%2])
                axis = np.arange(round(len(waveform) * 16000 / rate)) * rate / 16000
                waveform = np.interp(axis, np.arange(len(waveform)), waveform).astype(np.float32)
                waveform = np.pad(waveform, (2400 + 300 * (i % 5), 7500 + 100 * (i % 3)))
                if i in {2, 6, 10, 17}:
                    waveform = (waveform * 0.55 + rng.normal(0, .002, len(waveform))).astype(np.float32)
                if i == 1 and vi:
                    waveform = np.pad(waveform, (128000 - len(waveform), 0)) # latest legal speech boundary
            else:
                waveform = rng.normal(0, .006, 48000).astype(np.float32) # above quiet shortcut, no speech
            fixtures.append((f'{voice}:{i+1}',qid,waveform,expected))
    del composer
    model = load_model(args.model_dir)
    transcribe(model, np.zeros(6400,dtype=np.float32))
    transcribe_chat(model,np.zeros(6400,dtype=np.float32),lambda s,f: ('warm',None))
    rows=[]
    for index,(case,qid,pcm,expected) in enumerate(fixtures):
        q=QUESTIONS[qid]
        judge=lambda speech,short: verified_short_answer(q,speech) if short else evaluate(q,speech)
        by_mode={mode:transcribe_chat(model,pcm,judge,fast=mode=='auto') for mode in (('auto','full') if index%2 else ('full','auto'))}
        a,f=by_mode['auto'],by_mode['full']; rows.append((expected,a,f))
        print(case,qid,a,f,'expected',expected,flush=True)
    for idx,name in ((1,'auto'),(2,'full')):
        ordered=sorted(row[idx][2] for row in rows); p90=ordered[max(0,(len(ordered)*9-1)//10)]
        print(name,'n',len(rows),'matched_expected',sum(row[idx][:2]==row[0] for row in rows),'median_ms',statistics.median(ordered),'p90_ms',p90)
    short=[row[1][2] for row in rows if row[1][3]=='short-window']
    if short: print('short-window n',len(short),'median_ms',statistics.median(short))
    print('auto differs from full',sum(a[:2]!=f[:2] for _,a,f in rows))
    regressions=[(expected,a,f) for expected,a,f in rows if f[:2]==expected and a[:2]!=expected]
    false_short=[(expected,a,f) for expected,a,f in rows if a[3]=='short-window' and a[:2]!=expected]
    if regressions or false_short: raise SystemExit(f'Regression or wrong shortcut: {regressions}, {false_short}')


if __name__=='__main__': main()
