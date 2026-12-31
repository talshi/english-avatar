"""Pocket English: same-origin local server; no accounts or child data logs."""
import argparse
import ipaddress
import json
import math
import re
import ssl
import time
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit
from urllib.request import ProxyHandler, Request, build_opener

import freechat
import voice
import scenes
import ache_scene
import day_scene
import invite_scene
import map_scene
import trip_scene
import weather_scene
from dialogue import CHAT_CASES, QUESTIONS, evaluate, next_pick, verified_short_answer
from speech import (DEFAULT_MODEL, DEFAULT_THREADS, MAX_THREADS, backend_name, load_model, phrase_flags,
                    set_name_prompt, transcribe, transcribe_chat)

WEB = Path(__file__).resolve().parent / 'web'
MAX_SAMPLES = 15 * 16000  # matches the 15 second recording cap in web/mic.js
ITEMS = ('carrot', 'water')
MOCK_CASES = ('match', 'item_only', 'miss', 'no_speech', 'unavailable')
FILE_TYPES = {'.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
              '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.wav': 'audio/wav',
              '.json': 'application/json; charset=utf-8', '.woff2': 'font/woff2',
              '.glb': 'model/gltf-binary'}
OLLAMA = build_opener(ProxyHandler({}))  # Never consult ambient proxy settings.


def heard(text, expected):
    item, please = phrase_flags(text, expected)
    if not item:
        return 'miss' if text else 'no_speech'
    # Do not accept explicit negation, or guessing both lesson items.
    words = set(re.findall('[a-z]+', text.lower()))
    negatives = {'no', 'not', 'dont', 'don', 'without', 'never'}
    if words & negatives or words.intersection(ITEMS) != {expected}:
        return 'miss'
    return 'match' if please else 'item_only'


def model_retry(model, expected, had_words):
    """Optional tone selector. Output is one of two authored retry clips; no free text."""
    if not model:
        return 'retry'
    schema = {'type': 'object', 'properties': {'clip': {'enum': ['retry', 'retryGentle']}},
              'required': ['clip'], 'additionalProperties': False}
    # Child audio and transcripts are never submitted to Ollama. Give it state only.
    payload = {'model': model, 'format': schema, 'stream': False, 'think': False, 'keep_alive': '10m',
               'options': {'temperature': 0, 'num_predict': 24}, 'messages': [{'role': 'system', 'content':
                   'Choose one retry clip for a young child. retry means try together; retryGentle means say it slowly. Return only the JSON object.'},
                   {'role': 'user', 'content': f"Practice item: {expected}. Was any speech recognized: {'yes' if had_words else 'no'}."}]}
    try:
        req = Request('http://127.0.0.1:11434/api/chat', json.dumps(payload).encode(), {'Content-Type': 'application/json'})
        with OLLAMA.open(req, timeout=0.45) as answer:
            chosen = json.loads(json.loads(answer.read(16384))['message']['content'])['clip']
        return chosen if chosen in ('retry', 'retryGentle') else 'retry'
    except (ValueError, OSError, KeyError, TypeError):
        return 'retry'


# The five animals of the guessing lesson, in the words a child may say.
ANIMALS = [
    {'id': 'cat', 'he': 'חתול'},
    {'id': 'dog', 'he': 'כלב'},
    {'id': 'fish', 'he': 'דג'},
    {'id': 'rabbit', 'he': 'ארנב'},
    {'id': 'bird', 'he': 'ציפור'},
]


def encode_wav(samples, rate) -> str:
    import base64
    import io
    import wave
    buffer = io.BytesIO()
    with wave.open(buffer, 'wb') as out:
        out.setparams((1, 2, rate, 0, 'NONE', 'not compressed'))
        out.writeframes((samples.clip(-1.0, 1.0) * 32767).astype('<i2').tobytes())
    return base64.b64encode(buffer.getvalue()).decode()


class Handler(BaseHTTPRequestHandler):
    server_version = 'PocketPetShop'
    sys_version = ''

    def log_message(self, *_):
        pass  # Never log session requests, payloads, transcripts or IPs.

    def setup(self):
        super().setup()
        self.connection.settimeout(10)

    def send_bytes(self, status, data, mime):
        self.send_response(status)
        self.send_header('Content-Type', mime)
        self.send_header('Content-Length', str(len(data)))
        self.send_header('Cache-Control', 'no-store')
        self.send_header('Referrer-Policy', 'no-referrer')
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header('Permissions-Policy', 'microphone=(self), camera=(), geolocation=()')
        self.send_header('Content-Security-Policy', "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self'; connect-src 'self'; media-src 'self' blob:; worker-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'")
        try:
            self.end_headers()
            self.wfile.write(data)
        except (BrokenPipeError, ConnectionResetError):
            pass  # The browser closed the tab or abandoned a speculative download.

    def send_json(self, status, obj):
        self.send_bytes(status, json.dumps(obj).encode(), FILE_TYPES['.json'])

    def private_host(self):
        return self.headers.get('Host') in self.server.hosts

    def do_GET(self):
        if not self.private_host():
            return self.send_json(403, {'error': 'unlisted host'})
        url = urlsplit(self.path)
        if url.path == '/api/config':
            return self.send_json(200, {'mode': 'mock' if self.server.mock else 'voice'})
        page = {'/': 'index.html', '/shop': 'shop.html', '/practice': 'practice.html', '/colors': 'practice.html', '/revisit': 'practice.html', '/toyshop': 'practice.html', '/putaway': 'practice.html', '/birthday': 'practice.html', '/zoo': 'practice.html', '/park': 'practice.html', '/cafe': 'scene.html', '/weather': 'scene.html', '/map': 'scene.html', '/ache': 'scene.html', '/trip': 'scene.html', '/invite': 'scene.html', '/day': 'scene.html', '/freechat': 'freechat.html', '/lesson': 'lesson.html', '/picnic': 'index.html'}.get(url.path, url.path.lstrip('/'))
        path = (WEB / page).resolve()
        if not path.is_relative_to(WEB) or path.suffix not in FILE_TYPES or not path.is_file():
            return self.send_json(404, {'error': 'not found'})
        self.send_bytes(200, path.read_bytes(), FILE_TYPES[path.suffix])

    def do_POST(self):
        origin = f"{'https' if self.server.tls else 'http'}://{self.headers.get('Host')}"
        if not self.private_host() or self.headers.get('Origin') != origin:
            return self.send_json(403, {'error': 'same-origin requests only'})
        if self.path == '/api/next-question':
            return self.choose_question()
        if self.path == '/api/lesson-answer':
            return self.lesson_answer()
        if self.path == '/api/free-turn':
            return self.free_turn()
        if self.path == '/api/scene-turn':
            return self.scene_turn()
        if self.path not in ('/api/turn', '/api/chat-turn'):
            return self.send_json(404, {'error': 'not found'})
        conversation = self.path == '/api/chat-turn'
        expected = self.headers.get('X-Lesson-Item')
        question = QUESTIONS.get(self.headers.get('X-Question')) if conversation else None
        if (conversation and question is None) or (not conversation and expected not in ITEMS):
            return self.send_json(400, {'error': 'unknown activity target'})
        if self.server.mock:
            case = self.headers.get('X-Mock-Case')
            if self.headers.get('Content-Length', '0') != '0' or case not in (CHAT_CASES if conversation else MOCK_CASES):
                return self.send_json(400, {'error': 'invalid mock case'})
            if conversation and case == 'short' and not question.get('shortForms'):
                case = 'unclear'
            option = None
            if conversation and case in ('correct', 'short'):
                if question.get('kind') == 'preference':
                    option = self.headers.get('X-Mock-Option')
                    if option not in question['branches']:
                        option = question['options'][0]
                else:
                    option = question['answer']
            return self.send_json(200, {'result': case, 'option': option, 'clip': 'retry', 'sttMs': 0, 'route': 'mock'})
        if self.headers.get('Content-Type') != 'application/octet-stream' or self.headers.get('Transfer-Encoding'):
            return self.send_json(415, {'error': 'expected raw PCM'})
        size = self.headers.get('Content-Length', '')
        if not size.isascii() or not size.isdecimal() or len(size) > 6 or not 6400 <= int(size) <= MAX_SAMPLES * 2 or int(size) % 2:
            return self.send_json(400, {'error': 'invalid clip length'})
        if not self.server.slot.acquire(blocking=False):
            return self.send_json(503, {'error': 'speech busy'})
        try:
            import numpy as np
            data = self.rfile.read(int(size))
            if len(data) != int(size):
                return self.send_json(400, {'error': 'incomplete audio'})
            pcm = np.frombuffer(data, dtype='<i2').astype(np.float32) / 32768.0
            if math.sqrt(float(np.mean(pcm * pcm))) < 0.001:
                return self.send_json(200, {'result': 'unclear' if conversation else 'no_speech', 'clip': 'retry', 'sttMs': 0, 'route': 'voice'})
            if conversation:
                result, option, elapsed, window = transcribe_chat(
                    self.server.whisper, pcm,
                    lambda speech, short: verified_short_answer(question, speech) if short else evaluate(question, speech),
                    fast=self.server.short_turns)
                self.send_json(200, {'result': result, 'option': option, 'clip': None, 'sttMs': elapsed, 'route': 'voice', 'sttWindow': window})
                return
            speech = transcribe(self.server.whisper, pcm)
            outcome = heard(speech.text, expected)
            clip = model_retry(self.server.ollama_model, expected, bool(speech.text)) if outcome in ('miss', 'no_speech') else None
            # Do not return or store transcripts in the lesson. The pilot shows them separately.
            self.send_json(200, {'result': outcome, 'option': None, 'clip': clip, 'sttMs': speech.ms, 'route': 'voice'})
        except (ConnectionError, TimeoutError):
            return
        except Exception:
            self.send_json(503, {'error': 'voice service unavailable'})
        finally:
            self.server.slot.release()

    def free_turn(self):
        """One bounded free-conversation turn: hear, gate, answer, speak."""
        size = self.headers.get('Content-Length', '0')
        if not size.isascii() or not size.isdecimal() or int(size) > 6 * 1024 * 1024:
            return self.send_json(400, {'error': 'bad body'})
        data = self.rfile.read(int(size))
        session = self.headers.get('X-Session') or 'one'
        chat = self.server.free_chats.setdefault(session, freechat.Chat())
        typed = self.headers.get('Content-Type') == 'application/json'
        if self.server.mock or typed:
            # The opening turn and typed answers work in voice mode too.
            try:
                child = json.loads(data).get('text', '')
            except ValueError:
                return self.send_json(400, {'error': 'typed turns send JSON text'})
            if not isinstance(child, str) or len(child) > 300:
                return self.send_json(400, {'error': 'bad text'})
        else:
            if self.headers.get('Content-Type') != 'application/octet-stream':
                return self.send_json(415, {'error': 'expected raw PCM'})
            if not 6400 <= len(data) <= MAX_SAMPLES * 2 or len(data) % 2:
                return self.send_json(400, {'error': 'invalid clip length'})
            if not self.server.slot.acquire(blocking=False):
                return self.send_json(503, {'error': 'speech busy'})
            try:
                import numpy as np
                pcm = np.frombuffer(data, dtype='<i2').astype('float32') / 32768.0
                if math.sqrt(float(np.mean(pcm * pcm))) < 0.001:
                    return self.send_json(200, {'text': '', 'gate': 'unclear', 'audio': None,
                                                'question': '', 'spoken': freechat.OPENERS['day']})
                outcome = transcribe(self.server.whisper, pcm)
                child = outcome.text
                self.last_stt_ms = outcome.ms
            except Exception:
                return self.send_json(503, {'error': 'voice service unavailable'})
            finally:
                self.server.slot.release()

        started = time.perf_counter()
        stt_ms = getattr(self, 'last_stt_ms', 0)
        model_ms = first_ms = 0
        gate_ms = 0
        try:
            gate_ms = int(self.headers.get('X-Gate-Ms') or 0)
        except ValueError:
            gate_ms = 0
        decision, reason = freechat.input_gate(child)
        if decision == 'deflect':
            turn = freechat.deflect(chat, reason)
        elif decision == 'unclear':
            turn = freechat.Turn(pipkin=freechat.OPENERS['day'], gate='unclear', question='')
        else:
            topic = freechat.topic_of(child)
            turn = None
            if self.server.free_model and (self.server.kokoro or self.server.piper):
                # Speak while the model writes: the first sentence is spoken as soon as
                # it is finished, instead of after the whole reply.
                return self.pipelined_turn(chat, child, topic, started, stt_ms, gate_ms)
            if self.server.free_model:
                # Open conversation: the model answers what the child said and follows them.
                try:
                    model_started = time.perf_counter()
                    reply, first_ms = freechat.model_reply_timed(chat, child, self.server.free_model)
                    model_ms = round((time.perf_counter() - model_started) * 1000)
                    text, verdict = freechat.output_gate(reply)
                    if verdict == 'ok':
                        turn = freechat.Turn(pipkin=text, gate='model', question='')
                except Exception:
                    turn = None
            if turn is None:
                # No model, or the model failed: the authored ladder keeps the chat going.
                turn = freechat.fallback_reply(chat, child, topic)
        turn.child = child
        chat.turns.append(turn)

        if self.server.turn_log:
            print(f"[turn {len(chat.turns)}] child: {child!r} | gate: {turn.gate} | "
                  f"question: {turn.question or '-'} | pipkin: {turn.pipkin!r}", flush=True)

        total_ms = round((time.perf_counter() - started) * 1000) + stt_ms
        timing = {'gateMs': gate_ms, 'sttMs': stt_ms, 'modelFirstMs': first_ms,
                  'modelMs': model_ms, 'ttsMs': 0, 'serverMs': total_ms, 'firstAudioMs': 0}
        if self.server.kokoro or self.server.piper:
            # Speak the reply sentence by sentence: the first sound arrives with the
            # first sentence instead of waiting for the whole reply.
            return self.stream_turn(turn, timing, started, stt_ms)
        if self.server.turn_log:
            print(f"[timing] end-of-turn {gate_ms}ms | stt {stt_ms}ms | model first {first_ms}ms, "
                  f"full {model_ms}ms | tts 0ms (no voice) | server total {total_ms}ms", flush=True)
        self.send_json(200, {'text': turn.pipkin, 'gate': turn.gate, 'question': turn.question,
                             'heard': child, 'audio': None, 'timing': timing})

    @staticmethod
    def sentences(text: str) -> list:
        parts = re.split(r'(?<=[.!?])\s+', (text or '').strip())
        return [part.strip() for part in parts if part.strip()]

    def speak_clip(self, text: str):
        if self.server.piper is not None:
            import numpy as np
            from piper import SynthesisConfig
            length_scale = voice.engine_length_scale(self.server.speech_speed, self.server.speech_pitch)
            chunks = list(self.server.piper.synthesize(text, syn_config=SynthesisConfig(length_scale=length_scale)))
            audio = np.concatenate([np.frombuffer(chunk.audio_int16_bytes, dtype='<i2').astype('float32') / 32768.0
                                    for chunk in chunks])
            audio, rate = voice.pitch_resample(audio, chunks[0].sample_rate, self.server.speech_pitch)
            return encode_wav(audio, rate)
        # The engine does the pace, the resampling does the pitch: no audio is stretched.
        speed = voice.engine_speed(self.server.speech_speed, self.server.speech_pitch)
        samples, rate = self.server.kokoro.create(text, voice='af_heart', speed=speed, lang='en-us')
        samples, rate = voice.pitch_resample(samples, rate, self.server.speech_pitch)
        return encode_wav(samples, rate)

    def pipelined_turn(self, chat, child, topic, started, stt_ms, gate_ms):
        """Answer and speak at the same time: each sentence goes out as the model writes it."""
        self.send_response(200)
        self.send_header('Content-Type', 'application/x-ndjson')
        self.send_header('Cache-Control', 'no-store')
        self.send_header('Connection', 'close')
        self.end_headers()
        self.close_connection = True
        spoken = []
        first_audio = 0
        tts_total = 0
        first_ms = 0
        model_ms = 0

        def speak(sentence):
            nonlocal first_audio, tts_total
            checked, verdict = freechat.output_gate(sentence)
            if verdict != 'ok':
                return
            if len(' '.join(spoken + [checked]).split()) > freechat.MAX_REPLY_WORDS:
                return
            tts_started = time.perf_counter()
            try:
                audio = self.speak_clip(checked)
            except Exception:
                audio = None
            tts_total += round((time.perf_counter() - tts_started) * 1000)
            if not first_audio:
                first_audio = round((time.perf_counter() - started) * 1000) + stt_ms
            spoken.append(checked)
            self.wfile.write((json.dumps({'sentence': checked, 'audio': audio}) + '\n').encode())
            self.wfile.flush()

        gate = 'model'
        try:
            reply, first_ms, model_ms = freechat.model_reply_streamed(
                chat, child, self.server.free_model, speak)
        except Exception:
            reply = ''
        if not spoken:
            # Nothing usable came back: the authored ladder keeps the chat going.
            turn = freechat.fallback_reply(chat, child, topic)
            gate = 'fallback'
            for sentence in self.sentences(turn.pipkin):
                speak(sentence)
        text = ' '.join(spoken)
        turn = freechat.Turn(pipkin=text, gate=gate, question='')
        turn.child = child
        chat.turns.append(turn)
        if self.server.turn_log:
            print(f"[turn {len(chat.turns)}] child: {child!r} | gate: {gate} | "
                  f"question: - | pipkin: {text!r}", flush=True)
        total = round((time.perf_counter() - started) * 1000) + stt_ms
        timing = {'gateMs': gate_ms, 'sttMs': stt_ms, 'modelFirstMs': first_ms, 'modelMs': model_ms,
                  'ttsMs': tts_total, 'serverMs': total, 'firstAudioMs': first_audio}
        if self.server.turn_log:
            print(f"[timing] end-of-turn {gate_ms}ms | stt {stt_ms}ms | model first {first_ms}ms, "
                  f"full {model_ms}ms | tts {tts_total}ms | first audio {first_audio}ms | "
                  f"server total {total}ms", flush=True)
        self.wfile.write((json.dumps({'done': True, 'text': text, 'gate': gate,
                                      'question': '', 'timing': timing}) + '\n').encode())
        self.wfile.flush()

    def stream_turn(self, turn, timing, started, stt_ms):
        """One JSON line per sentence, then a final line with the whole turn."""
        self.send_response(200)
        self.send_header('Content-Type', 'application/x-ndjson')
        self.send_header('Cache-Control', 'no-store')
        self.send_header('Connection', 'close')
        self.end_headers()
        self.close_connection = True
        tts_total = 0
        first_audio = 0
        # The first sentence is spoken on its own so the child hears something sooner.
        # Everything after it is spoken in one piece: each synthesis call has a fixed
        # cost of its own, so one call for the rest is quicker than one per sentence.
        parts = self.sentences(turn.pipkin)
        if len(parts) > 1:
            parts = [parts[0], ' '.join(parts[1:])]
        for part in parts:
            # Each part is checked on its own before it is spoken.
            checked, verdict = freechat.output_gate(part)
            if verdict != 'ok':
                break
            audio = None
            tts_started = time.perf_counter()
            try:
                audio = self.speak_clip(checked)
            except Exception:
                audio = None
            tts_total += round((time.perf_counter() - tts_started) * 1000)
            if not first_audio:
                first_audio = round((time.perf_counter() - started) * 1000) + stt_ms
            self.wfile.write((json.dumps({'sentence': checked, 'audio': audio}) + '\n').encode())
            self.wfile.flush()
        timing['ttsMs'] = tts_total
        timing['firstAudioMs'] = first_audio
        total = round((time.perf_counter() - started) * 1000) + stt_ms
        timing['serverMs'] = total
        if self.server.turn_log:
            print(f"[timing] end-of-turn {timing['gateMs']}ms | stt {stt_ms}ms | "
                  f"model first {timing['modelFirstMs']}ms, full {timing['modelMs']}ms | "
                  f"tts {tts_total}ms | first audio {first_audio}ms | server total {total}ms", flush=True)
        self.wfile.write((json.dumps({'done': True, 'text': turn.pipkin, 'gate': turn.gate,
                                      'question': turn.question, 'timing': timing}) + '\n').encode())
        self.wfile.flush()

    def lesson_answer(self):
        """Hear a spoken answer and say which animal it was. No transcript leaves here."""
        if self.headers.get('Content-Type') != 'application/octet-stream':
            return self.send_json(415, {'error': 'expected raw PCM'})
        size = self.headers.get('Content-Length', '')
        if not size.isascii() or not size.isdecimal() or len(size) > 6:
            return self.send_json(400, {'error': 'invalid clip length'})
        data = self.rfile.read(int(size))
        if not 6400 <= len(data) <= MAX_SAMPLES * 2 or len(data) % 2:
            return self.send_json(400, {'error': 'invalid clip length'})
        if not self.server.slot.acquire(blocking=False):
            return self.send_json(503, {'error': 'speech busy'})
        try:
            import numpy as np
            pcm = np.frombuffer(data, dtype='<i2').astype('float32') / 32768.0
            if math.sqrt(float(np.mean(pcm * pcm))) < 0.001:
                return self.send_json(200, {'animal': None, 'quiet': True})
            heard = transcribe(self.server.whisper, pcm).text
        except Exception:
            return self.send_json(503, {'error': 'voice service unavailable'})
        finally:
            self.server.slot.release()
        words = {word.strip('.,!?').lower() for word in heard.split()}
        animal = next((item['id'] for item in ANIMALS if item['id'] in words or item['he'] in heard), None)
        if self.server.turn_log:
            print(f"[lesson] spoken answer matched: {animal or 'nothing'}", flush=True)
        return self.send_json(200, {'animal': animal})

    def scene_turn(self):
        """One turn inside an authored scene: hear the child, decide what they meant."""
        beat = self.headers.get('X-Beat', '')
        scene = self.headers.get('X-Scene', 'cafe')
        matcher, beats = {'cafe': (scenes.read_turn, ('request', 'clarify', 'extra')),
                          'weather': (weather_scene.read_turn, ('ask', 'garment', 'choose')),
                          'map': (map_scene.read_turn, ('ask', 'place', 'second')),
                          'ache': (ache_scene.read_turn, ('ask', 'symptom', 'advice')),
                          'trip': (trip_scene.read_turn, ('notice', 'where', 'ask')),
                          'invite': (invite_scene.read_turn, ('ask', 'time', 'react')),
                          'day': (day_scene.read_turn, ('first', 'then', 'last'))}.get(scene, (None, ()))
        if matcher is None or beat not in beats:
            return self.send_json(400, {'error': 'unknown beat'})
        size = self.headers.get('Content-Length', '0')
        if not size.isascii() or not size.isdecimal() or int(size) > 6 * 1024 * 1024:
            return self.send_json(400, {'error': 'bad body'})
        data = self.rfile.read(int(size))
        typed = self.headers.get('Content-Type') == 'application/json'
        if self.server.mock or typed:
            # Typed turns work in both modes: a device with no microphone still plays.
            try:
                child = json.loads(data).get('text', '')
            except ValueError:
                return self.send_json(400, {'error': 'typed turns send JSON text'})
            if not isinstance(child, str) or len(child) > 200:
                return self.send_json(400, {'error': 'bad text'})
        else:
            if self.headers.get('Content-Type') != 'application/octet-stream':
                return self.send_json(415, {'error': 'expected raw PCM'})
            if not 6400 <= len(data) <= MAX_SAMPLES * 2 or len(data) % 2:
                return self.send_json(400, {'error': 'invalid clip length'})
            if not self.server.slot.acquire(blocking=False):
                return self.send_json(503, {'error': 'speech busy'})
            try:
                import numpy as np
                pcm = np.frombuffer(data, dtype='<i2').astype('float32') / 32768.0
                if math.sqrt(float(np.mean(pcm * pcm))) < 0.001:
                    return self.send_json(200, matcher('', beat))
                child = transcribe(self.server.whisper, pcm).text
            except Exception:
                return self.send_json(503, {'error': 'voice service unavailable'})
            finally:
                self.server.slot.release()
        result = matcher(child, beat)
        if self.server.turn_log:
            print(f"[scene {scene}:{beat}] child: {child!r} | intent: {result.get('intent')} "
                  f"| item: {result.get('item') or '-'} | container: {result.get('container') or '-'} "
                  f"| polite: {result.get('polite')}", flush=True)
        return self.send_json(200, result)

    def choose_question(self):
        if self.headers.get('Content-Type') != 'application/json' or self.headers.get('Transfer-Encoding'):
            return self.send_json(415, {'error': 'expected JSON'})
        size = self.headers.get('Content-Length', '')
        if not size.isascii() or not size.isdecimal() or len(size) > 4 or not 1 <= int(size) <= 1024:
            return self.send_json(400, {'error': 'invalid selection size'})
        try:
            data = json.loads(self.rfile.read(int(size)))
            if type(data) is not dict or set(data) != {'ids', 'reason'}:
                raise ValueError('Use the selection shape without adding any user data')
            ids, reason = data['ids'], data['reason']
            if (type(ids) is not list or not 1 <= len(ids) <= 3
                    or any(type(q) is not str or q not in QUESTIONS for q in ids)
                    or len(set(ids)) != len(ids)
                    or len({QUESTIONS[q]['band'] for q in ids}) != 1
                    or reason not in ('first', 'same', 'more', 'support')):
                raise ValueError('invalid selection')
            model = None if self.server.mock else self.server.ollama_model
            result = next_pick(model, OLLAMA, ids, reason)
            self.send_json(200, result)
        except (ValueError, TypeError, TimeoutError, ConnectionError):
            return self.send_json(400, {'error': 'invalid selection'})


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--mock', action='store_true')
    parser.add_argument('--model-dir', type=Path, default=DEFAULT_MODEL)
    parser.add_argument('--stt-window', choices=('full', 'auto'), default='auto', help='auto tries a shorter encoder window first and falls back to the standard one; full always uses the standard window.')
    parser.add_argument('--stt-threads', type=int, default=DEFAULT_THREADS, metavar='N', help=f'CPU threads for both local voice activities (1–{MAX_THREADS}; default {DEFAULT_THREADS}).')
    parser.add_argument('--child-name', help="The child's name. It is handed to the recognizer and to the local model, so a name like Tal is heard and used instead of guessed at.")
    parser.add_argument('--stt-mlx', action='store_true', help='Apple Silicon: transcribe with mlx-whisper on the GPU instead of the CPU (needs pip install mlx-whisper).')
    parser.add_argument('--ollama-model', help='Installed LOCAL model tag, exact name from ollama list. Skip for deterministic retry clips.')
    parser.add_argument('--free-model', help='Installed LOCAL Ollama tag used for free conversation. Without it Pipkin answers from the authored ladder.')
    parser.add_argument('--turn-log', action='store_true', help='Print each free-conversation turn in this terminal. Nothing is written to disk.')
    parser.add_argument('--kokoro-model', type=Path, help='Kokoro ONNX model for speaking free-conversation replies.')
    parser.add_argument('--kokoro-voices', type=Path, help='Kokoro voices file.')
    parser.add_argument('--speech-pitch', type=float, default=3.0, metavar='SEMITONES',
                        help='Raise the spoken reply by this many semitones so the character sounds small (default 3).')
    parser.add_argument('--speech-speed', type=float, default=0.8, metavar='RATE',
                        help='Speaking rate for the reply; lower is slower (default 0.8, the pace he picked).')
    parser.add_argument('--tts-piper-model', type=Path, help='Speak with a local Piper voice (.onnx with its .json beside it) instead of Kokoro.')
    parser.add_argument('--host', default='127.0.0.1')
    parser.add_argument('--port', type=int, default=8765)
    parser.add_argument('--cert', type=Path)
    parser.add_argument('--key', type=Path)
    args = parser.parse_args()
    if not 1 <= args.stt_threads <= MAX_THREADS:
        parser.error(f'--stt-threads must be between 1 and {MAX_THREADS}')
    try:
        address = ipaddress.IPv4Address(args.host)
    except ipaddress.AddressValueError:
        parser.error('--host must be an explicit local IPv4 address')
    if not (address.is_loopback or any(address in ipaddress.IPv4Network(n) for n in ('10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16'))):
        parser.error('Bind only to loopback or an explicit private IPv4 address, never all interfaces')
    if bool(args.cert) != bool(args.key) or (not address.is_loopback and not args.cert):
        parser.error('Provide both --cert and --key; private LAN access requires device-trusted TLS.')
    if bool(args.kokoro_model) != bool(args.kokoro_voices):
        parser.error('Provide both --kokoro-model and --kokoro-voices, or neither.')
    if args.free_model and ('cloud' in args.free_model.lower() or '/' in args.free_model):
        parser.error('Use the exact tag of an installed local Ollama model for free conversation.')
    if args.ollama_model and ('cloud' in args.ollama_model.lower() or '/' in args.ollama_model):
        parser.error('Use the exact tag of an installed local Ollama model, not a cloud tag.')
    server = ThreadingHTTPServer((args.host, args.port), Handler)
    server.slot = threading.Lock()
    server.short_turns = args.stt_window == 'auto'
    server.mock, server.tls, server.ollama_model = args.mock, bool(args.cert), args.ollama_model
    server.free_chats, server.turn_log, server.free_model = {}, args.turn_log, args.free_model
    server.kokoro = None
    server.piper = None
    server.speech_pitch = 0.0
    server.speech_speed = 0.94
    port = server.server_port
    server.hosts = {f'{args.host}:{port}'}
    if address.is_loopback:
        server.hosts.add(f'localhost:{port}')
    if args.cert:
        tls = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        tls.load_cert_chain(args.cert, args.key)
        server.socket = tls.wrap_socket(server.socket, server_side=True)
    if not args.mock:
        print('Loading local speech recognizer...', flush=True)
        server.whisper = load_model(args.model_dir, cpu_threads=args.stt_threads, prefer_mlx=args.stt_mlx)
        if args.turn_log or args.stt_mlx:
            print(f'[stt] {backend_name(server.whisper)}', flush=True)
        # Warm model once so the first child turn avoids session setup costs.
        import numpy as np
        silence = np.zeros(6400, dtype=np.float32)
        transcribe(server.whisper, silence)
        if server.short_turns:
            transcribe_chat(server.whisper, silence, lambda result, short: ('warm', None), fast=True)
    if args.child_name:
        set_name_prompt(args.child_name)
        freechat.set_child_name(args.child_name)
        print(f'[name] the child is called {args.child_name}; the recognizer and the model get it', flush=True)
    server.speech_pitch = args.speech_pitch
    server.speech_speed = args.speech_speed
    if args.tts_piper_model:
        from piper import PiperVoice
        server.piper = PiperVoice.load(str(args.tts_piper_model))
        warm_started = time.perf_counter()
        try:
            list(server.piper.synthesize('Hello!'))
        except Exception:
            pass
        print(f'[tts] Piper voice warmed in {round((time.perf_counter() - warm_started) * 1000)}ms '
              f'({args.tts_piper_model.name})', flush=True)
    if args.kokoro_model:
        from kokoro_onnx import Kokoro
        server.kokoro = Kokoro(str(args.kokoro_model), str(args.kokoro_voices))
        # Speak once now, so the first real turn is not paying for the cold start.
        warm_started = time.perf_counter()
        try:
            server.kokoro.create('Hello!', voice='af_heart', speed=args.speech_speed, lang='en-us')
        except Exception:
            pass
        import onnxruntime as rt
        session = getattr(server.kokoro, 'sess', None)
        in_use = ', '.join(session.get_providers()) if session is not None else 'unknown'
        print(f'[tts] voice warmed in {round((time.perf_counter() - warm_started) * 1000)}ms | '
              f'onnxruntime {rt.__version__} | running on {in_use} | '
              f'available {", ".join(rt.get_available_providers())}', flush=True)
    if args.free_model and not args.mock:
        # Load the model now as well: the first turn after a start was paying for it.
        warm_started = time.perf_counter()
        try:
            freechat.model_reply_timed(freechat.Chat(), 'hi', args.free_model)
            print(f'[model] {args.free_model} warmed in {round((time.perf_counter() - warm_started) * 1000)}ms', flush=True)
        except Exception as error:
            print(f'[model] warm-up failed ({type(error).__name__}); the first turn will load it instead', flush=True)
    print(f"{'Mock' if args.mock else 'Voice'} mode: {'https' if args.cert else 'http'}://{args.host}:{port}", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == '__main__':
    main()
