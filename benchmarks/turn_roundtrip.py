"""Send a fixture clip through the real chat-turn endpoint and report the timing.

Starts the app without --mock so the actual recognizer runs, posts one authored
clip for a known question, and prints the decision, the recognizer time and which
encoder window answered. Nothing is uploaded and no transcript is printed.

Usage: python benchmarks/turn_roundtrip.py
"""
import json
import os
import subprocess
import sys
import time
import urllib.request
import wave
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
FIXTURES = ROOT / 'benchmarks' / 'fixtures'
PORT = '18895'
ADDRESS = f'http://127.0.0.1:{PORT}'


def wait_for_server():
    for _ in range(120):
        try:
            with urllib.request.urlopen(f'{ADDRESS}/api/config', timeout=1) as response:
                return json.loads(response.read())
        except Exception:
            time.sleep(0.25)
    raise SystemExit('server did not start')


def post_turn(clip, question):
    with wave.open(str(FIXTURES / f'{clip}.wav')) as wav:
        pcm = wav.readframes(wav.getnframes())
    request = urllib.request.Request(
        f'{ADDRESS}/api/chat-turn',
        data=pcm,
        headers={
            'Content-Type': 'application/octet-stream',
            'Origin': ADDRESS,
            'X-Question': question,
        },
        method='POST',
    )
    started = time.perf_counter()
    with urllib.request.urlopen(request, timeout=120) as response:
        body = json.loads(response.read())
    body['roundTripMs'] = round((time.perf_counter() - started) * 1000)
    return body


def main():
    extra = ['--stt-window', os.environ['STT_WINDOW']] if os.environ.get('STT_WINDOW') else []
    server = subprocess.Popen(
        [sys.executable, 'server.py', '--port', PORT, '--model-dir', os.environ.get('MODEL_DIR', 'models/whisper-small.en'), *extra],
        cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
    )
    try:
        config = wait_for_server()
        print('mode', config.get('mode'))
        for clip, question in (('pet-dog', 'pet-pick'), ('picnic-word', 'picnic-water'), ('background', 'pet-pick')):
            result = post_turn(clip, question)
            print(f"{clip:<14} result={result.get('result'):<8} option={str(result.get('option')):<6} "
                  f"sttMs={result.get('sttMs'):<5} window={result.get('sttWindow')} roundTrip={result['roundTripMs']}ms")
    finally:
        server.terminate()
        server.wait(timeout=10)


if __name__ == '__main__':
    main()
