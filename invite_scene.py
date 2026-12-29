"""The A06 scene: a picnic invitation.

The child asks when the picnic is, says the time back, and answers the
invitation. Nothing is sent anywhere: the invitation is a card on the screen.
"""
from __future__ import annotations

import re

TIMES = {
    'after school': ('after school', 'afterschool'),
    'before dinner': ('before dinner',),
    'after lunch': ('after lunch',),
}
WHEN = ('when is', 'whens', 'what time', 'when is the')
YES = ('yes', 'yeah', 'yep', 'sure', 'ok', 'okay', 'please', 'i do')
NO = ('no', 'nope', 'not now')


def clean(text: str) -> str:
    return ' '.join(re.findall(r"[a-z']+", (text or '').lower().replace('\u2019', "'")))


def _has(words: str, forms) -> bool:
    padded = f' {words} '
    return any(f' {form} ' in padded for form in forms)


def read_turn(text: str, beat: str) -> dict:
    words = clean(text)
    result = {'intent': 'other', 'item': '', 'container': '', 'polite': False, 'heard': words}
    if not words:
        return result
    result['polite'] = _has(words, ('please', 'thank you', 'thanks'))
    time = next((name for name, forms in TIMES.items() if _has(words, forms)), '')
    if beat == 'ask':
        if _has(words, WHEN) or words.startswith('when'):
            result['intent'] = 'ask'
        return result
    if beat == 'time':
        if time:
            result.update(intent='time', item=time)
        return result
    if beat == 'react':
        if _has(words, YES):
            result['intent'] = 'yes'
        elif _has(words, NO):
            result['intent'] = 'no'
        return result
    return result
