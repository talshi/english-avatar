"""The A02 scene: finding a place on a small map.

The child asks where the bus stop is, hears a location answer, and shows the
market on the map. Same engine as the cafe and the weather: authored beats and
a local matcher that decides what the child meant.
"""
from __future__ import annotations

import re

PLACES = {
    'bus stop': ('bus stop', 'busstop', 'the bus stop'),
    'market': ('market', 'the market'),
    'station': ('station', 'the station'),
    'town': ('town', 'the town'),
    'road': ('road', 'the road'),
}
ASKING = ('where', "where's", 'where is', 'where is the', 'wheres')
EXPECTED = {'place': 'market', 'second': 'station'}


def clean(text: str) -> str:
    return ' '.join(re.findall(r"[a-z']+", (text or '').lower().replace('\u2019', "'")))


def _has(words: str, forms) -> bool:
    padded = f' {words} '
    return any(f' {form} ' in padded for form in forms)


def _place(words: str) -> str:
    return next((name for name, forms in PLACES.items() if _has(words, forms)), '')


def read_turn(text: str, beat: str) -> dict:
    words = clean(text)
    result = {'intent': 'other', 'item': '', 'container': '', 'polite': False, 'heard': words}
    if not words:
        return result
    result['polite'] = _has(words, ('please', 'can you', 'could you'))
    place = _place(words)
    asking = _has(words, ASKING) or any(word in words.split() for word in ('where', "where's"))
    if beat == 'ask':
        if asking:
            result.update(intent='ask', item=place)
        return result
    expected = EXPECTED.get(beat, '')
    if place == expected:
        result.update(intent=beat, item=place)
    return result
