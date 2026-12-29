"""The A07 scene: three pictures from the day.

The child puts the day in order - first, then, last - using the words from the
A07 set. Same engine as the other scenes: authored beats, local matcher.
"""
from __future__ import annotations

import re

ORDINALS = {
    'first': ('first', 'at first', 'one', 'number one'),
    'then': ('then', 'next', 'after that', 'after'),
    'last': ('last', 'at last', 'finally', 'at the end'),
}
THINGS = {
    'bottle': ('bottle', 'a bottle', 'water bottle', 'market'),
    'picnic': ('picnic', 'the picnic', 'basket', 'park'),
    'water': ('water', 'drink', 'cup', 'glass'),
}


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
    ordinal = next((name for name, forms in ORDINALS.items() if _has(words, forms)), '')
    thing = next((name for name, forms in THINGS.items() if _has(words, forms)), '')
    expected = {'first': 'bottle', 'then': 'picnic', 'last': 'water'}.get(beat, '')
    if ordinal == beat:
        result.update(intent=beat, item=thing or expected)
    elif thing == expected and thing:
        result.update(intent=beat, item=thing)
    return result
