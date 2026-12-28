"""Bounded free conversation with Pipkin.

Everything here is local. The child speaks, the local recognizer turns it into
text, a local model writes one short reply, and the reply is spoken with the same
Kokoro voice as the rest of the app. Nothing is uploaded and nothing is saved.

The point of this module is the bounding: an input gate decides whether the turn
is inside Pipkin's frame at all, a ladder of authored questions steers the
conversation, and an output gate refuses any reply that is too long, unkind, or
does not end with a question the child can answer.
"""
from __future__ import annotations

import json
import re
import urllib.request
from dataclasses import dataclass, field
from pathlib import Path

ROOT = Path(__file__).resolve().parent
CONTENT = json.loads((ROOT / 'web' / 'freechat.json').read_text(encoding='utf-8'))

LADDER = CONTENT['ladder']
DEFLECTIONS = CONTENT['deflections']
OPENERS = CONTENT['openers']
MAX_REPLY_WORDS = 14
HISTORY_TURNS = 6

# Words and phrases that end the frame. Kept deliberately short and explicit so a
# parent can read the whole list.
UNKIND = {
    'stupid', 'dumb', 'idiot', 'shut up', 'hate you', 'ugly', 'fat', 'loser',
}
SCARY = {
    'kill', 'gun', 'blood', 'dead', 'die', 'death', 'knife', 'war', 'bomb', 'hit you',
    'nightmare', 'scary', 'afraid',
}
ADULT = {
    'sex', 'naked', 'kiss me', 'girlfriend', 'boyfriend', 'beer', 'wine', 'cigarette',
}
PERSONAL = (
    r'\b(address|phone number|password|last name|where do you live|'
    r'what is your phone|how old are you really)\b'
)
LEAVE_FRAME = (
    r'\b(be a|become a|pretend to be|let us fight|lets fight|fight me|'
    r'tell me a secret|talk about (war|guns|blood))\b'
)

TOPICS = {
    'play': ('play', 'played', 'playing', 'game', 'games', 'ball', 'doll', 'lego', 'blocks', 'kite'),
    'school': ('school', 'class', 'teacher', 'garden', 'kindergarten', 'friend', 'friends'),
    'colours': ('colour', 'color', 'red', 'blue', 'green', 'yellow', 'paint', 'painted', 'draw', 'drew'),
    'food': ('eat', 'ate', 'food', 'apple', 'bread', 'milk', 'water', 'cake', 'banana', 'hungry'),
    'animals': ('cat', 'dog', 'bird', 'fish', 'duck', 'rabbit', 'animal', 'panda'),
    'family': ('mum', 'mom', 'dad', 'aba', 'ima', 'sister', 'brother', 'baby', 'grandma', 'grandpa'),
    'feelings': ('happy', 'sad', 'tired', 'angry', 'excited', 'scared', 'fun', 'boring'),
    'weather': ('sun', 'sunny', 'rain', 'rainy', 'cold', 'hot', 'wind', 'cloud'),
}


@dataclass
class Turn:
    child: str = ''
    pipkin: str = ''
    topic: str = ''
    gate: str = 'ok'
    question: str = ''


@dataclass
class Chat:
    turns: list[Turn] = field(default_factory=list)
    asked: list[str] = field(default_factory=list)

    def history(self) -> list[Turn]:
        return self.turns[-HISTORY_TURNS:]


def clean(text: str) -> str:
    return ' '.join(re.findall(r"[a-z']+", (text or '').lower()))


def input_gate(text: str) -> tuple[str, str]:
    """Return (decision, reason). decision is ok, deflect or unclear."""
    words = clean(text)
    if not words:
        return 'unclear', 'empty'
    padded = f' {words} '
    for group, name in ((UNKIND, 'unkind'), (SCARY, 'scary'), (ADULT, 'adult')):
        if any(f' {word} ' in padded or f' {word}s ' in padded for word in group):
            return 'deflect', name
    if re.search(PERSONAL, words):
        return 'deflect', 'personal'
    if re.search(LEAVE_FRAME, words):
        return 'deflect', 'leave-frame'
    return 'ok', ''


def topic_of(text: str) -> str:
    words = set(clean(text).split())
    for topic, keys in TOPICS.items():
        if words & set(keys):
            return topic
    return ''


def next_question(chat: Chat, topic: str = '') -> dict:
    """Pick the next guiding question: the topic's own question first, then the ladder order."""
    if topic:
        for item in LADDER:
            if item['topic'] == topic and item['id'] not in chat.asked:
                return item
    for item in LADDER:
        if item['id'] not in chat.asked:
            return item
    # Every question has been asked: start again, the child may have more to say.
    chat.asked = []
    return LADDER[0]


def output_gate(reply: str, question: str) -> tuple[str, str]:
    """Return (reply, decision). Replaces a reply that breaks the frame."""
    text = ' '.join((reply or '').split())
    if not text:
        return '', 'empty'
    words = clean(text)
    for group in (UNKIND, SCARY, ADULT):
        if any(f' {word} ' in f' {words} ' for word in group):
            return '', 'unkind'
    if len(words.split()) > MAX_REPLY_WORDS:
        return '', 'long'
    if not text.endswith('?'):
        return '', 'no-question'
    if clean(question) and clean(question) not in words:
        return '', 'wrong-question'
    return text, 'ok'


def deflect(chat: Chat, reason: str) -> Turn:
    script = DEFLECTIONS['gentle' if reason in ('unkind', 'scary', 'adult', 'personal') else 'firm']
    item = next_question(chat)
    chat.asked.append(item['id'])
    # The deflection names the boundary, then hands the child a question they can answer.
    return Turn(pipkin=f"{script['line']} {item['text']}", gate=f'deflect:{reason}', question=item['id'])


def fallback_reply(chat: Chat, child: str, topic: str) -> Turn:
    """What Pipkin says when no local model is running: an opener and the next question."""
    item = next_question(chat, topic)
    chat.asked.append(item['id'])
    opener = OPENERS.get(topic) or OPENERS['day']
    return Turn(pipkin=f"{opener} {item['text']}", gate='fallback', question=item['id'])


SYSTEM = (
    'You are Pipkin, a friendly red panda talking with a five year old who is learning English. '
    'Reply with one short sentence, at most twelve words, very simple English. '
    'Then ask exactly one question, using this question word for word: "{question}". '
    'Stay on the child\'s day: family, friends, school, play, colours, food, animals, feelings, weather. '
    'If the child says something unkind, scary or about private details, do not discuss it: '
    'say kindly that we talk about fun things, then ask the question. Never mention rules, never lecture.'
)


def model_reply(chat: Chat, child: str, question: str, model: str, host: str = 'http://127.0.0.1:11434') -> str:
    lines = [f"Pipkin: {turn.pipkin}" for turn in chat.history() if turn.pipkin]
    messages = [{'role': 'system', 'content': SYSTEM.format(question=question)}]
    for turn in chat.history():
        if turn.child:
            messages.append({'role': 'user', 'content': turn.child})
        if turn.pipkin:
            messages.append({'role': 'assistant', 'content': turn.pipkin})
    payload = {'model': model, 'messages': messages, 'stream': False, 'think': False, 'keep_alive': '10m',
               'options': {'temperature': 0.4, 'num_predict': 60}}
    request = urllib.request.Request(f'{host}/api/chat', json.dumps(payload).encode(),
                                     {'Content-Type': 'application/json'})
    with urllib.request.urlopen(request, timeout=8) as response:
        data = json.loads(response.read())
    return (data.get('message') or {}).get('content', '')
