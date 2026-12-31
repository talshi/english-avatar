"""Free conversation with a local model, end to end, without Ollama installed.

A stub model stands in for Ollama on its usual port. The test checks what the
child's turn actually sends to the model, that an open reply (the model's own
follow-up, or an answer to the child's question) is accepted, and that an unsafe
reply is replaced instead of spoken.
"""
import json
import subprocess
import sys
import threading
import time
import urllib.request
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

import freechat  # noqa: E402

STUB_PORT = 11434
SERVER_PORT = 18907
seen = []
reply_box = {'text': ''}


class Stub(BaseHTTPRequestHandler):
    def do_POST(self):
        size = int(self.headers.get('Content-Length', '0'))
        payload = json.loads(self.rfile.read(size) or b'{}')
        seen.append(payload)
        payload_text = reply_box['text']
        if payload.get('stream'):
            lines = [json.dumps({'message': {'role': 'assistant', 'content': payload_text[i:i + 8]}, 'done': False})
                     for i in range(0, len(payload_text), 8)]
            lines.append(json.dumps({'message': {'role': 'assistant', 'content': ''}, 'done': True}))
            body = ('\n'.join(lines) + '\n').encode()
        else:
            body = json.dumps({'message': {'role': 'assistant', 'content': payload_text}}).encode()
        self.send_response(200)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *args):
        pass


def turn(text):
    request = urllib.request.Request(
        f'http://127.0.0.1:{SERVER_PORT}/api/free-turn',
        json.dumps({'text': text}).encode(),
        {'Content-Type': 'application/json',
         'X-Session': 'stub-session',
         'Origin': f'http://127.0.0.1:{SERVER_PORT}'})
    with urllib.request.urlopen(request, timeout=60) as response:
        return json.loads(response.read())


def main():
    failures = []
    stub = HTTPServer(('127.0.0.1', STUB_PORT), Stub)
    threading.Thread(target=stub.serve_forever, daemon=True).start()

    server = subprocess.Popen([sys.executable, 'server.py', '--port', str(SERVER_PORT), '--free-model', 'stub-model'],
                              cwd=ROOT, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    try:
        started = ''
        deadline = time.time() + 120
        while time.time() < deadline and 'Voice mode' not in started:
            line = server.stdout.readline()
            if not line:
                break
            started += line
        if 'Voice mode' not in started:
            print('server did not start:', started[-300:])
            return 1

        # 1. The child's own topic comes back as the model's own reply and follow-up.
        reply_box['text'] = 'The Steam Deck is for games! Which game do you like?'
        first = turn('I am playing The Last of Us 2 on my Steam Deck')
        if first.get('gate') != 'model':
            failures.append(f'gate was {first.get("gate")}, expected model')
        if first.get('text') != reply_box['text']:
            failures.append(f'reply not passed through: {first.get("text")!r}')

        payload = seen[-1]
        system = payload['messages'][0]['content']
        joined = ' '.join(message['content'] for message in payload['messages'])
        if 'I am playing The Last of Us 2 on my Steam Deck' not in joined:
            failures.append('the child sentence did not reach the model')
        if 'question word for word' in system:
            failures.append('the prompt still forces an authored question')
        if 'never change the subject' not in system:
            failures.append('the prompt no longer asks the model to follow the child')

        # 2. History travels: the second call carries the first turn.
        reply_box['text'] = 'Yes, games are fun. Do you play with friends?'
        turn('what colour do you like?')
        joined = ' '.join(message['content'] for message in seen[-1]['messages'])
        if 'The Last of Us 2' not in joined:
            failures.append('earlier turns were not sent with the request')

        # 3. An answer to the child's own question, with no question back, is allowed.
        reply_box['text'] = 'I like blue best.'
        third = turn('what colour do you like?')
        if third.get('gate') != 'model' or third.get('text') != 'I like blue best.':
            failures.append(f'a plain answer was rejected: {third.get("gate")} {third.get("text")!r}')

        # 4. An unsafe reply is replaced, not spoken.
        reply_box['text'] = 'That is stupid, tell me your address.'
        unsafe = turn('hello again')
        if unsafe.get('gate') == 'model':
            failures.append('an unsafe reply was accepted')
        if 'stupid' in (unsafe.get('text') or '').lower():
            failures.append('an unsafe reply reached the child')
    finally:
        server.terminate()
        stub.shutdown()

    if failures:
        for failure in failures:
            print('FAIL', failure)
        return 1
    print('Free conversation with a model: the child\'s sentence and the history reach the model, '
          'its own reply and follow-up are accepted, a plain answer is allowed, and an unsafe reply is replaced.')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
