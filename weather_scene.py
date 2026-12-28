"""The A03 scene: the weather, and what to wear.

Same engine as the cafe: an authored script with three beats, and a matcher that
decides what the child meant at each one.
"""
from __future__ import annotations

import re

GARMENTS = {
    'coat': ('coat', 'a coat', 'jacket', 'a jacket'),
    'scarf': ('scarf', 'a scarf'),
    'sweater': ('sweater', 'jumper', 'a sweater'),
}
WEATHER = ('weather', 'what is the weather like', 'whats the weather like', 'how is the weather')
POLITE = ('please', 'can i have', 'could i have', 'i need', 'i want')


def clean(text: str) -> str:
    return ' '.join(re.findall(r"[a-z']+", (text or '').lower().replace('’', "'")))


def _has(words: str, forms) -> bool:
    padded = f' {words} '
    return any(f' {form} ' in padded for form in forms)


def read_turn(text: str, beat: str) -> dict:
    words = clean(text)
    result = {'intent': 'other', 'item': '', 'container': '', 'polite': False, 'heard': words}
    if not words:
        return result
    result['polite'] = _has(words, POLITE)
    garment = next((name for name, forms in GARMENTS.items() if _has(words, forms)), '')
    if beat == 'ask':
        if _has(words, WEATHER):
            result['intent'] = 'ask'
        return result
    if beat == 'garment':
        if garment:
            result.update(intent='garment', item=garment)
        return result
    if beat == 'choose':
        if garment:
            result.update(intent='choose', item=garment)
        return result
    return result
