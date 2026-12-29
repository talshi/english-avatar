"""The A05 scene: two pictures from the trip.

The child says what is different between two pictures, says where something is,
and asks the character about a detail she did not see. Same engine as the other
scenes: authored beats and a local matcher.
"""
from __future__ import annotations

import re

DIFFERENCES = {
    'sunny': ('sunny', 'sun', 'the sun'),
    'cloudy': ('cloudy', 'cloud', 'clouds', 'rainy', 'rain'),
    'windy': ('windy', 'wind'),
}
PLACES = {
    'field': ('field', 'the field'),
    'forest': ('forest', 'the forest'),
    'lake': ('lake', 'the lake'),
    'mountain': ('mountain', 'the mountain', 'mountains'),
}
ASKING = ('did you see', 'did you', 'have you seen', 'where is', 'is there', 'can you see', 'do you see')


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
    difference = next((name for name, forms in DIFFERENCES.items() if _has(words, forms)), '')
    place = next((name for name, forms in PLACES.items() if _has(words, forms)), '')
    if beat == 'notice':
        if difference or _has(words, ('different', 'here', 'but')):
            result.update(intent='different', item=difference)
        return result
    if beat == 'where':
        if place:
            result.update(intent='where', item=place)
        return result
    if beat == 'ask':
        if _has(words, ASKING) or words.startswith('did ') or words.startswith('where '):
            result.update(intent='ask', item=place)
        return result
    return result
