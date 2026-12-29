"""Regenerate authored narration locally. Never processes microphone data."""
import argparse
import json
import shutil
import subprocess
import wave
from pathlib import Path

ROOT = Path(__file__).resolve().parent
AUDIO = ROOT / 'web' / 'audio'


def english_dialogue():
    data = json.loads((ROOT / 'web' / 'dialogue.json').read_text(encoding='utf-8'))
    lines = dict(data['clips'])
    for q in data['questions']:
        for index, prompt in enumerate(q['prompts']):
            lines[f"{q['id']}-{index}"] = prompt
        for key in ('example', 'ack', 'repair'):
            if q.get(key):
                lines[f"{q['id']}-{key}"] = q[key]
        for option, branch in q.get('branches', {}).items():
            lines[f"{q['id']}-{option}-ack"] = branch['ack']
    return lines


def save_english(tts, text, voice, target):
    samples, rate = tts.create(text, voice=voice, speed=0.94, lang='en-us')
    with wave.open(str(target), 'wb') as out:
        out.setparams((1, 2, rate, 0, 'NONE', 'not compressed'))
        out.writeframes((samples.clip(-1.0, 1.0) * 32767).astype('<i2').tobytes())
# Manually checked modern Hebrew IPA for the two authored hint lines.
HEBREW_IPA = {
    'hint0': 'ɡˈezeʁ. ʔefʃˈaʁ lilχˈots ʔal hatmunˈa ʃel haɡˈezeʁ.',
    'hint1': 'mˈajim. ʔefʃˈaʁ lilχˈots ʔal hatmunˈa ʃel hamˈajim.',
}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--kokoro-model', type=Path)
    parser.add_argument('--kokoro-voices', type=Path)
    parser.add_argument('--voice', default='af_heart')
    parser.add_argument('--conversation-only', action='store_true')
    parser.add_argument('--practice-only', action='store_true', help='Generate the listening activity clips only.')
    voices = parser.add_mutually_exclusive_group()
    voices.add_argument('--hebrew-voice', help='Optional macOS voice name, e.g. Carmit')
    voices.add_argument('--hebrew-piper', type=Path, help='Path to the Piper Noa ONNX model (JSON beside it)')
    args = parser.parse_args()
    if args.practice_only and (not args.kokoro_model or args.conversation_only or args.hebrew_piper or args.hebrew_voice):
        parser.error('--practice-only needs Kokoro paths and no other output mode.')
    if bool(args.kokoro_model) != bool(args.kokoro_voices):
        parser.error('Provide both Kokoro paths, or neither for Hebrew cards only.')
    lines = json.loads((ROOT / 'web' / 'lines.json').read_text(encoding='utf-8'))
    if args.kokoro_model:
        from kokoro_onnx import Kokoro
        tts = Kokoro(str(args.kokoro_model), str(args.kokoro_voices))
        if not args.conversation_only:
            for lesson in ('practice', 'colors', 'revisit', 'toyshop', 'putaway', 'birthday', 'zoo', 'park', 'cafe', 'weather', 'map', 'ache', 'trip', 'invite', 'day'):
                practice = json.loads((ROOT / 'web' / f'{lesson}.json').read_text(encoding='utf-8'))
                practice_path = AUDIO / lesson
                practice_path.mkdir(exist_ok=True)
                for name, text in practice.items():
                    save_english(tts, text, args.voice, practice_path / f'{name}.wav')
        if args.practice_only:
            return
        if not args.conversation_only:
            for name, text in lines.items():
                if not name.startswith('hint'):
                    save_english(tts, text, args.voice, AUDIO / f'{name}.wav')
        talk_path = AUDIO / 'talk'
        talk_path.mkdir(exist_ok=True)
        for name, text in english_dialogue().items():
            save_english(tts, text, args.voice, talk_path / f'{name}.wav')
    if args.hebrew_piper:
        from piper_tts import PiperVoice, SynthesisConfig
        tts_he = PiperVoice.load(args.hebrew_piper)
        settings = SynthesisConfig(speaker_id=0, length_scale=1.04)
        for name, ipa in HEBREW_IPA.items():
            tts_he.phonemize = lambda _text, phones=ipa: [list(phones)]
            with wave.open(str(AUDIO / f'{name}.wav'), 'wb') as out:
                tts_he.synthesize_wav(lines[name], out, settings)
    elif args.hebrew_voice:
        if not shutil.which('say') or not shutil.which('afconvert'):
            parser.error('--hebrew-voice requires macOS say and afconvert')
        for name in ('hint0', 'hint1'):
            tmp = AUDIO / f'{name}.aiff'
            subprocess.run(['say', '-v', args.hebrew_voice, '-r', '145', '-o', str(tmp), lines[name]], check=True)
            subprocess.run(['afconvert', '-f', 'WAVE', '-d', 'LEI16@24000', str(tmp), str(AUDIO / f'{name}.wav')], check=True)
            tmp.unlink()


if __name__ == '__main__':
    main()
