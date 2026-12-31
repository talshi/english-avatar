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

import numpy as np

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
    args = parser.parse_args()
    lines = json.loads((ROOT / 'web' / 'lesson.json').read_text(encoding='utf-8'))
    OUT.mkdir(parents=True, exist_ok=True)
    manifest = {}

    from kokoro_onnx import Kokoro
    kokoro = Kokoro(str(args.kokoro_model), str(args.kokoro_voices))
    kokoro.create('Hello!', voice='af_heart', speed=0.94, lang='en-us')

    english = {'intro': lines['intro_en'], 'wrong': lines['wrong_en'], 'outro': lines['outro_en']}
    for animal in lines['animals']:
        english[f"{animal['id']}_clue"] = animal['clue_en']
        english[f"{animal['id']}_hint"] = animal['hint_en']
        english[f"{animal['id']}_recast"] = animal['recast_en']
    for key, text in english.items():
        samples, rate = kokoro.create(text, voice='af_heart', speed=0.94, lang='en-us')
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
                await edge_tts.Communicate(text, VOICE).save(str(mp3))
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
