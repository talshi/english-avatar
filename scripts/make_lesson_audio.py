"""Pre-generate the lesson audio: English with Kokoro, Hebrew with Hila.

Only the fixed lesson lines are ever sent to a cloud service, never a child's voice.
Run once; the wav files are then part of the app.

  python scripts/make_lesson_audio.py --kokoro-model models/kokoro.onnx \
      --kokoro-voices models/voices.bin --hila
"""
import argparse
import asyncio
import json
import wave
from pathlib import Path

import sys

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import voice

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'web' / 'audio' / 'lesson'
VOICE = 'he-IL-HilaNeural'


def write_wav(path, samples, rate):
    with wave.open(str(path), 'wb') as out:
        out.setparams((1, 2, rate, 0, 'NONE', 'not compressed'))
        out.writeframes((np.clip(samples, -1.0, 1.0) * 32767).astype('<i2').tobytes())


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--kokoro-model', type=Path, required=True)
    parser.add_argument('--kokoro-voices', type=Path, required=True)
    parser.add_argument('--hila', action='store_true', help='Also make the Hebrew lines with the Hila voice.')
    parser.add_argument('--pitch', type=float, default=3.0, metavar='SEMITONES',
                        help='Raise both voices by this many semitones, so they sound like small characters (default 3).')
    parser.add_argument('--speed', type=float, default=0.94, metavar='RATE',
                        help='Kokoro speaking rate; lower is slower (default 0.94).')
    args = parser.parse_args()
    lines = json.loads((ROOT / 'web' / 'lesson.json').read_text(encoding='utf-8'))
    OUT.mkdir(parents=True, exist_ok=True)
    manifest = {}

    from kokoro_onnx import Kokoro
    kokoro = Kokoro(str(args.kokoro_model), str(args.kokoro_voices))
    kokoro.create('Hello!', voice='af_heart', speed=voice.engine_speed(args.speed, args.pitch), lang='en-us')

    english = {'intro': lines['intro_en'], 'wrong': lines['wrong_en'], 'outro': lines['outro_en']}
    for animal in lines['animals']:
        english[f"{animal['id']}_clue"] = animal['clue_en']
        english[f"{animal['id']}_hint"] = animal['hint_en']
        english[f"{animal['id']}_recast"] = animal['recast_en']
    for key, text in english.items():
        speed = voice.engine_speed(args.speed, args.pitch)
        samples, rate = kokoro.create(text, voice='af_heart', speed=speed, lang='en-us')
        samples, rate = voice.pitch_resample(samples, rate, args.pitch)
        write_wav(OUT / f'en_{key}.wav', samples, rate)
        manifest[f'en_{key}'] = round(len(samples) / rate, 3)

    if args.hila:
        import edge_tts

        async def hebrew():
            pairs = {'intro': lines['intro_he']}
            for animal in lines['animals']:
                pairs[animal['id']] = animal['clue_he']
            for key, text in pairs.items():
                mp3 = OUT / f'he_{key}.mp3'
                # Hila does its own pace and pitch, so nothing is processed afterwards.
                rate_percent = round((args.speed - 1) * 100)
                pitch_hz = round(55 * (voice.factor_for(args.pitch) - 1))
                await edge_tts.Communicate(text, VOICE, rate=f'{rate_percent:+d}%',
                                           pitch=f'{pitch_hz:+d}Hz').save(str(mp3))
                import subprocess
                wav = OUT / f'he_{key}.wav'
                subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', str(mp3), '-ar', '24000', '-ac', '1', str(wav)], check=True)
                mp3.unlink()
                with wave.open(str(wav)) as opened:
                    manifest[f'he_{key}'] = round(opened.getnframes() / opened.getframerate(), 3)

        asyncio.run(hebrew())

    (OUT / 'manifest.json').write_text(json.dumps(manifest, indent=2, ensure_ascii=False), encoding='utf-8')
    print(f'{len(manifest)} lines written to {OUT}')


if __name__ == '__main__':
    main()
